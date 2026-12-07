// Tests of the MR physics lab engine, BL.mr (src/mods/mrphys_bloch.js), against analytic results.
//   node tools/t_mrphys_engine.mjs
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/mrphys.js', 'mods/mrphys_bloch.js'], quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const mr = app.BL.mr;
let pass = 0, fail = 0;
const check = (ok, what, detail) => { if (ok) pass++; else fail++; console.log((ok ? 'ok    ' : 'FAIL  ') + what + (detail ? '  [' + detail + ']' : '')); };
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const rel = (a, b) => Math.abs(a - b) / Math.abs(b);
const e = (x, d = 3) => Number(x).toExponential(d);

// ---------------------------------------------------------------- constants
check(near(mr.GAMMA / (2 * Math.PI * 1e6), mr.GAMMA_BAR, 1e-12), 'GAMMA = 2 pi GAMMA_BAR x 1e6 rad/s/T', 'GAMMA ' + e(mr.GAMMA, 9));
check(near(mr.larmor(1.5), 63.866, 0.001), 'Larmor frequency at 1.5 T is 63.866 MHz', mr.larmor(1.5).toFixed(4) + ' MHz');
check(near(mr.flipFromB1(11.74, 0.5), 90, 0.1), 'flip = gamma B1 tau: 11.74 uT for 0.5 ms gives 90 degrees', mr.flipFromB1(11.74, 0.5).toFixed(3) + ' deg');
check(near(mr.flipFromB1(mr.b1ForFlip(37, 1.3), 1.3), 37, 1e-9), 'b1ForFlip inverts flipFromB1');
check(near(mr.fatWaterHz(1.5), 3.5 * mr.GAMMA_BAR * 1.5, 1e-9) && mr.FAT_WATER_PPM === 3.5 && mr.SOURCES.FAT_WATER_PPM.indexOf('typical') === 0, 'fat-water shift in Hz from ppm, labelled typical', mr.fatWaterHz(1.5).toFixed(1) + ' Hz at 1.5 T');
check(near(mr.t2starFromSpread(100, mr.spreadForT2star(100, 40)), 40, 1e-9), 'spread for a T2* and back');
const g = mr.rng(5), g2 = mr.rng(5), u1 = [g.next(), g.next(), g.gauss()], u2 = [g2.next(), g2.next(), g2.gauss()];
check(u1.every((v, i) => v === u2[i]) && u1[0] >= 0 && u1[0] < 1, 'seeded generator repeats exactly with the same seed');

// ---------------------------------------------------------------- tissues
for (const B0 of [1.5, 3]) {
  const T = mr.tissues(B0);
  const okRows = T.length === 6 && T.every(t => t.pd > 0 && t.t1 > 0 && t.t2 > 0 && t.t2s > 0 && t.t2s <= t.t2 && t.adc > 0 && t.adc < 4e-3 && typeof t.source === 'string' && t.source.length > 10);
  check(okRows, 'tissues(' + B0 + '): six rows with PD, T1, T2, T2* <= T2, ADC and a source', T.map(t => t.key + ' ' + t.t1 + '/' + t.t2).join(', '));
  check(T.filter(t => t.sources.t1 === 'baselice2014').map(t => t.key).join() === 'muscle' && ['wm', 'gm', 'csf'].every(k => T.find(t => t.key === k).sources.t1 === 'typical'), 'tissues(' + B0 + '): muscle T1/T2 cited; white and grey matter and the others typical');
  check(['wm', 'gm'].every(k => /living human brain/.test(T.find(t => t.key === k).source) && /884 ms and 1,124 ms/.test(T.find(t => t.key === k).source)), 'tissues(' + B0 + '): white and grey matter say they are typical in vivo values and name the published in-vitro example');
  // a T1-weighted spin echo shows white matter clearly brighter than grey; a T2-weighted one shows fluid brightest, then grey, then white
  const S = (k, TR, TE) => mr.se(T.find(t => t.key === k), TR, TE), r1 = S('wm', 450, 12) / S('gm', 450, 12), r2 = S('wm', 4000, 100) / S('gm', 4000, 100);
  check(r1 >= 1.2, 'at ' + B0 + ' T a T1-weighted spin echo (TR 450, TE 12) makes white matter at least 20 % brighter than grey', 'white/grey ' + r1.toFixed(3));
  const t2w = T.map(t => [t.key, S(t.key, 4000, 100)]).sort((a, b) => b[1] - a[1]);
  check(t2w[0][0] === 'csf' && r2 < 1, 'at ' + B0 + ' T a T2-weighted spin echo (TR 4000, TE 100) makes fluid brightest and grey brighter than white', 'white/grey ' + r2.toFixed(3) + '; order ' + t2w.map(x => x[0] + ' ' + x[1].toFixed(3)).join(', '));
}
check(mr.tissue('wm', 1.5).t1 === 650 && mr.tissue('gm', 1.5).t1 === 1100 && mr.tissue('wm', 3).t1 === 850 && mr.tissue('gm', 3).t1 === 1450 && mr.tissue('wm', 1.5).t2 === 75 && mr.tissue('gm', 3).t2 === 90, 'white and grey matter carry the typical in vivo T1 and T2 at 1.5 T and 3 T');
check(mr.tissue('muscle', 1.5).t1 === 1008 && mr.tissue('muscle', 3).t2 === 50 && mr.tissue('wm', 1.5).pd === 0.70 && mr.tissue('gm', 1.5).t2s === 70, 'muscle keeps its cited values; proton densities and T2* are unchanged');
check(mr.tissue('gm', 2.9).B0 === 3 && /3 T/.test(mr.tissue('gm', 2.9).note), 'a field without a table uses the nearer one and says so');

// ---------------------------------------------------------------- signal equations
const wm = mr.tissue('wm', 1.5), csf = mr.tissue('csf', 1.5);
check(near(mr.se(wm, 1e7, 1e-6), wm.pd, 1e-6), 'spin echo signal tends to proton density for long TR and short TE', mr.se(wm, 1e7, 1e-6).toFixed(8));
check(near(mr.se(wm, 500, 15, { simple: true }), wm.pd * (1 - Math.exp(-500 / wm.t1)) * Math.exp(-15 / wm.t2), 1e-12), 'simple spin echo form');
const tin = mr.tiNull(csf.t1, 9000);
check(near(mr.ir(csf, 9000, tin, 0), 0, 1e-12) && near(mr.irMag(csf, 9000, tin, 0), 0, 1e-12), 'the inversion null time zeroes the IR signal', 'CSF TI ' + tin.toFixed(1) + ' ms at TR 9000');
check(near(mr.tiNull(1000, Infinity), 1000 * Math.LN2, 1e-9), 'TR -> infinity gives TI = T1 ln 2');
check(mr.ir(wm, 2000, 100, 0) < 0 && mr.irMag(wm, 2000, 100, 0) > 0, 'IR real signal is negative before the null; the magnitude is not');
const TRg = 10, T1g = 900, tg = { pd: 1, t1: T1g, t2: 50, t2s: 30 }, aE = mr.ernst(TRg, T1g);
let best = 0, bestA = 0; for (let a = 0.1; a <= 90; a += 0.01) { const s = mr.gre(tg, TRg, 0, a); if (s > best) { best = s; bestA = a; } }
check(near(bestA, aE, 0.02), 'the Ernst angle maximises the spoiled gradient echo signal', 'Ernst ' + aE.toFixed(3) + ' deg, scan maximum at ' + bestA.toFixed(2) + ' deg');
check(near(Math.cos(aE * Math.PI / 180), Math.exp(-TRg / T1g), 1e-12), 'cos(Ernst angle) = exp(-TR/T1)');
check(near(mr.signal(wm, { kind: 'gre', TR: 20, TE: 4, flip: 15 }), mr.gre(wm, 20, 4, 15), 1e-15) && near(mr.signal(wm, { kind: 'se', TR: 500, TE: 15 }), mr.se(wm, 500, 15), 1e-15), 'signal() dispatches to the closed forms');

// ---------------------------------------------------------------- Bloch: relaxation after a 90 degree pulse
{
  const T1 = 800, T2 = 80, ens = mr.ensemble({ t1: T1, t2: T2 });
  const r = mr.run(ens, [{ type: 'rf', flip: 90 }, { type: 'wait', dur: 400 }], { dt: 5 });
  let eZ = 0, eXY = 0;
  for (let s = 1; s < r.S; s++) { const t = r.t[s]; eZ = Math.max(eZ, Math.abs(r.mz[s] - (1 - Math.exp(-t / T1)))); eXY = Math.max(eXY, Math.abs(r.mxy[s] - Math.exp(-t / T2))); }
  check(eZ < 1e-6, 'after a 90 degree pulse Mz recovers as 1 - exp(-t/T1)', 'max error ' + e(eZ));
  check(eXY < 1e-6, 'after a 90 degree pulse |Mxy| decays as exp(-t/T2)', 'max error ' + e(eXY));
  check(near(r.my[1], 1, 1e-12) && near(r.mx[1], 0, 1e-12) && r.t[1] === 0, 'a pulse along +x tips +z to +y (the stated sign convention), recorded as a step at one time');
}
// a finite rectangular pulse of the right B1 and duration matches the hard pulse
{
  const ens = mr.ensemble({ t1: Infinity, t2: Infinity }), b1 = mr.b1ForFlip(90, 0.5);
  const r = mr.run(ens, [{ type: 'rf', b1: b1, dur: 0.5 }], { dt: 0.01 });
  check(near(r.my[r.S - 1], 1, 1e-9) && near(r.mz[r.S - 1], 0, 1e-9), 'a 0.5 ms rectangular pulse of ' + b1.toFixed(3) + ' uT nutates through 90 degrees', 'My ' + r.my[r.S - 1].toFixed(10));
  const mid = r.sampleAt(0.25);
  check(near(r.mz[mid], Math.cos(Math.PI / 4), 1e-9), 'half way through that pulse the flip is 45 degrees', 'Mz ' + r.mz[mid].toFixed(6));
}
// ---------------------------------------------------------------- Bloch: T2* dephasing and the spin echo
{
  const T2 = 100, T2s = 40, TE = 40, n = 400;
  const a = mr.ensemble({ n: n, t2star: T2s, t1: 1000, t2: T2 }), b = mr.copyEnsemble(a);
  const ra = mr.run(a, mr.seq.spinEcho({ TE: TE }), { dt: 0.5 }), echo = ra.mxy[ra.mark('echo')];
  check(rel(echo, Math.exp(-TE / T2)) < 1e-6, 'a 180 degree pulse at TE/2 refocuses the dephased ensemble at TE to the T2 decay', 'echo ' + echo.toFixed(6) + ', exp(-TE/T2) ' + Math.exp(-TE / T2).toFixed(6));
  const half = ra.mxy[ra.sampleAt(TE / 2 - 1e-9)];
  check(rel(half, Math.exp(-TE / 2 / T2s)) < 0.03 && half < 0.8 * Math.exp(-TE / 2 / T2), 'just before the 180 degree pulse the ensemble has dephased to the T2* envelope (within 3 %)', '|Mxy| at TE/2 ' + half.toFixed(4) + ', exp(-TE/2T2*) ' + Math.exp(-TE / 2 / T2s).toFixed(4) + ', exp(-TE/2T2) ' + Math.exp(-TE / 2 / T2).toFixed(4));
  const rb = mr.run(b, [{ type: 'rf', flip: 90 }, { type: 'wait', dur: TE }, { type: 'mark', label: 'echo' }], { dt: 0.5 }), fid = rb.mxy[rb.mark('echo')];
  check(rel(fid, Math.exp(-TE / T2s)) < 0.02, 'without it only the T2* envelope remains at TE', 'FID ' + fid.toFixed(4) + ', exp(-TE/T2*) ' + Math.exp(-TE / T2s).toFixed(4) + ', ' + (100 * rel(fid, Math.exp(-TE / T2s))).toFixed(2) + ' %');
  let worst = 0; for (let s = 1; s < rb.S; s += 4) worst = Math.max(worst, Math.abs(rb.mxy[s] - Math.exp(-rb.t[s] / T2s)));
  check(worst < 0.01, 'the free induction decay follows exp(-t/T2*) from the Lorentzian spread', 'max deviation ' + e(worst, 2));
}
// ---------------------------------------------------------------- Bloch: the gradient echo
{
  const T2 = 80, T2s = 30, TE = 12, ens = mr.ensemble({ n: 200, t2star: T2s, nx: 32, width: 2, t2: T2, t1: 900 });
  const r = mr.run(ens, mr.seq.gradientEcho({ TE: TE, G: 20 }), { dt: 0.1 }), echo = r.mxy[r.mark('echo')], mid = r.mxy[r.sampleAt(TE / 2)];
  check(rel(echo, Math.exp(-TE / T2s)) < 0.02, 'the gradient echo recovers the T2* envelope at TE (the gradient is reversed, not the spread)', 'echo ' + echo.toFixed(4) + ', exp(-TE/T2*) ' + Math.exp(-TE / T2s).toFixed(4));
  check(mid < 0.05, 'the dephasing lobe of the read gradient destroys the net signal before the echo', '|Mxy| at TE/2 ' + mid.toFixed(4));
}
// ---------------------------------------------------------------- Bloch: spin-echo steady state against the full closed form
{
  const t = { pd: 1, t1: 900, t2: 90 }, TR = 600, TE = 30, ens = mr.ensemble({ t1: t.t1, t2: t.t2 }), ev = [];
  for (let k = 0; k < 4; k++) ev.push(...mr.seq.spinEcho({ TE: TE }), { type: 'wait', dur: TR - TE }, { type: 'spoil' });
  const r = mr.run(ens, ev, { dt: 5 }), last = r.marks.filter(m => m.label === 'echo').pop();
  check(rel(r.mxy[last.i], mr.se(t, TR, TE)) < 1e-9, 'simulated spin-echo steady state equals the closed form with the refocusing pulse', r.mxy[last.i].toFixed(6) + ' vs ' + mr.se(t, TR, TE).toFixed(6));
}
// ---------------------------------------------------------------- Bloch: spoiled gradient echo steady state
{
  const t = { pd: 1, t1: 900, t2: 60, t2s: 60 }, TR = 10;
  for (const flip of [5, mr.ernst(TR, t.t1), 30, 60]) {
    const ens = mr.ensemble({ t1: t.t1, t2: t.t2 }), r = mr.run(ens, mr.seq.train({ flip: flip, TR: TR, n: 600, spoil: 'ideal' }), { dt: TR });
    const ss = r.mxy[r.marks[r.marks.length - 1].i], cf = mr.gre(t, TR, 0, flip);
    check(rel(ss, cf) < 0.01, 'spoiled steady state after 600 pulses of ' + flip.toFixed(2) + ' degrees matches the closed form within 1 %', (100 * rel(ss, cf)).toExponential(2) + ' %');
  }
  const sims = [-5, 0, 5].map(d => { const a = mr.ernst(TR, t.t1) + d, ens = mr.ensemble({ t1: t.t1, t2: t.t2 }), r = mr.run(ens, mr.seq.train({ flip: a, TR: TR, n: 600 }), { dt: TR }); return r.mxy[r.marks[r.marks.length - 1].i]; });
  check(sims[1] > sims[0] && sims[1] > sims[2], 'in the simulation too the Ernst angle beats 5 degrees either side', sims.map(x => x.toFixed(5)).join(' < > '));
  // RF spoiling (117 degree quadratic phase) with a crusher across a voxel: close to, not exactly, the ideal
  const ens = mr.ensemble({ nx: 64, width: 1, t1: t.t1, t2: t.t2 }), flip = mr.ernst(TR, t.t1);
  const r = mr.run(ens, mr.seq.train({ flip: flip, TR: TR, n: 400, spoil: 'rf', crusher: { G: 30, dur: 4 } }), { dt: TR });
  const ss = r.mxy[r.marks[r.marks.length - 1].i], cf = mr.gre(t, TR, 0, flip);
  check(rel(ss, cf) < 0.05, 'RF spoiling with a crusher comes within 5 % of ideal spoiling at the Ernst angle', (100 * rel(ss, cf)).toFixed(2) + ' %');
}
// ---------------------------------------------------------------- Bloch: the inversion null time
{
  const T1 = 700, TR = 2500, mzAt = TI => { const ens = mr.ensemble({ t1: T1, t2: 70 }), ev = []; for (let k = 0; k < 3; k++) ev.push({ type: 'spoil' }, ...mr.seq.inversion({ TI: TI }), { type: 'spoil' }, { type: 'wait', dur: TR - TI }); const r = mr.run(ens, ev, { dt: 50 }); return r.mz[r.marks.filter(m => m.label === 'read').pop().i]; };
  let lo = 1, hi = 2 * T1; for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2; if (mzAt(m) < 0) lo = m; else hi = m; }
  const sim = (lo + hi) / 2, cf = mr.tiNull(T1, TR);
  check(rel(sim, cf) < 1e-6, 'the simulated inversion null time matches T1 ln(2 / (1 + exp(-TR/T1)))', 'simulated ' + sim.toFixed(4) + ' ms, formula ' + cf.toFixed(4) + ' ms');
}
// ---------------------------------------------------------------- the steppable runner
{
  const ens = mr.ensemble({ n: 16, t2star: 20, t2: 60, t1: 500 }), R = mr.runner(ens, mr.seq.spinEcho({ TE: 30 }), { dt: 1, keep: true });
  R.advance(10); const t10 = R.t;
  R.toEnd(); const end = R.net().mxy;
  const full = mr.run(mr.ensemble({ n: 16, t2star: 20, t2: 60, t1: 500 }), mr.seq.spinEcho({ TE: 30 }), { dt: 1, keep: true });
  check(near(t10, 10, 1e-9) && near(end, full.mxy[full.S - 1], 1e-12), 'runner.advance moves by the time asked and ends where run() ends', 't ' + t10 + ' ms, end ' + end.toFixed(6));
  R.reset();
  check(R.t === 0 && near(R.net().mz, 1, 1e-12) && R.history.t.length === 1, 'runner.reset returns to the starting state');
  const s = full.mark('echo'), N = full.N; let mx = 0; for (let k = 0; k < N; k++) mx += full.iso.mx[s * N + k];
  check(full.iso && full.iso.mx.length === full.S * N && near(mx / N, full.mx[s], 1e-6), 'run(..., { keep: true }) stores every isochromat, and their mean is the net magnetisation', N + ' isochromats x ' + full.S + ' samples');
  check(full.timeline.length === 5 && full.timeline[2].flip === 180 && near(full.timeline[3].t1, 30, 1e-12), 'the timeline lists each event with its start and end times');
}
// ---------------------------------------------------------------- FFT
{
  const N = 16, g = mr.rng(3), xr = new Float64Array(N), xi = new Float64Array(N);
  for (let i = 0; i < N; i++) { xr[i] = g.gauss(); xi[i] = g.gauss(); }
  const re = Float64Array.from(xr), im = Float64Array.from(xi); mr.fft1(re, im);
  let err = 0; for (let k = 0; k < N; k++) { let sr = 0, si = 0; for (let n = 0; n < N; n++) { const a = -2 * Math.PI * k * n / N; sr += xr[n] * Math.cos(a) - xi[n] * Math.sin(a); si += xr[n] * Math.sin(a) + xi[n] * Math.cos(a); } err = Math.max(err, Math.hypot(re[k] - sr, im[k] - si)); }
  check(err < 1e-12, 'fft1 agrees with a direct DFT (N = 16)', 'max error ' + e(err));
  let p0 = 0, p1 = 0; for (let i = 0; i < N; i++) { p0 += xr[i] * xr[i] + xi[i] * xi[i]; p1 += re[i] * re[i] + im[i] * im[i]; }
  check(rel(p1 / N, p0) < 1e-12, 'Parseval: sum |x|^2 = (1/N) sum |X|^2', p0.toFixed(6) + ' vs ' + (p1 / N).toFixed(6));
  mr.ifft1(re, im); let rt = 0; for (let i = 0; i < N; i++) rt = Math.max(rt, Math.abs(re[i] - xr[i]), Math.abs(im[i] - xi[i]));
  check(rt < 1e-12, 'fft1 then ifft1 returns the input', 'max error ' + e(rt));
  const nx = 32, ny = 16, a = new Float32Array(nx * ny), b = new Float32Array(nx * ny); for (let i = 0; i < a.length; i++) { a[i] = g.gauss(); b[i] = g.gauss(); }
  const A = Float32Array.from(a), B = Float32Array.from(b); mr.fft2(A, B, nx, ny);
  let q0 = 0, q1 = 0; for (let i = 0; i < a.length; i++) { q0 += a[i] * a[i] + b[i] * b[i]; q1 += A[i] * A[i] + B[i] * B[i]; }
  mr.ifft2(A, B, nx, ny); let r2 = 0; for (let i = 0; i < a.length; i++) r2 = Math.max(r2, Math.abs(A[i] - a[i]), Math.abs(B[i] - b[i]));
  check(r2 < 1e-5 && rel(q1 / a.length, q0) < 1e-5, 'fft2 / ifft2 round trip on a 32 x 16 Float32Array pair, with Parseval', 'round trip ' + e(r2) + ', Parseval ' + e(rel(q1 / a.length, q0)));
  let threw = false; try { mr.fft1(new Float64Array(12), new Float64Array(12)); } catch (er) { threw = true; }
  check(threw, 'a size that is not a power of two is refused');
  const s1 = mr.fftshift(Float64Array.from([0, 1, 2, 3, 4, 5, 6, 7]), 8);
  check(Array.from(s1).join() === '4,5,6,7,0,1,2,3' && Array.from(mr.ifftshift(s1, 8)).join() === '0,1,2,3,4,5,6,7', 'fftshift and ifftshift');
}
// ---------------------------------------------------------------- phantoms and the renderer
{
  const ph = mr.phantom('head', 128);
  check(['air', 'fat', 'muscle', 'bone', 'csf', 'gm', 'wm', 'lesion'].every(k => ph.keys.indexOf(k) >= 0 && (k === 'air' || ph.count(k) > 0)), 'head phantom has air, fat, muscle, bone, CSF, GM, WM and a lesion', ph.keys.map(k => k + ' ' + ph.count(k)).join(', '));
  check(ph.count('wm') > ph.count('lesion') && ph.dx === 240 / 128, 'head phantom proportions and pixel size', 'dx ' + ph.dx + ' mm');
  const img = mr.render(ph, { wm: 1, gm: 2 }), ss = mr.render(ph, { wm: 1, gm: 2 }, { ss: 3 });
  let okMap = true; for (let i = 0; i < img.length; i++) { const k = ph.keys[ph.labels[i]]; if (img[i] !== (k === 'wm' ? 1 : k === 'gm' ? 2 : 0)) okMap = false; }
  let frac = 0; for (let i = 0; i < ss.length; i++) if (ss[i] > 0 && ss[i] !== 1 && ss[i] !== 2) frac++;
  check(okMap && frac > 50, 'render maps labels to signals; super-sampling gives partial volumes at edges', frac + ' edge pixels');
  const d = mr.phantom('disc', 256), area = d.count('fill') * d.dx * d.dx, want = Math.PI * 95 * 95;
  check(rel(area, want) < 0.01, 'uniform disc of 190 mm diameter has the right area', area.toFixed(0) + ' vs ' + want.toFixed(0) + ' mm2');
  const gr = mr.phantom('grid', 128), rs = mr.phantom('resolution', 256), no = mr.phantom('head', 64, { lesion: false });
  check(gr.count('feature') > 0 && rs.count('feature') > 0 && no.keys.indexOf('lesion') < 0, 'grid and resolution phantoms have inserts; the lesion can be left out');
}
// ---------------------------------------------------------------- k-space helpers
{
  const n = 64, ph = mr.phantom('head', n), img = mr.render(ph, { wm: 0.7, gm: 0.8, csf: 1, fat: 0.9, muscle: 0.6, lesion: 0.85 });
  const k = mr.toKspace(img, n, n), back = mr.toImage(k, n, n);
  let err = 0, sum = 0; for (let i = 0; i < img.length; i++) { err = Math.max(err, Math.abs(back.re[i] - img[i]), Math.abs(back.im[i])); sum += img[i]; }
  check(err < 1e-12, 'image to k-space and back', 'max error ' + e(err));
  check(rel(k.re[(n / 2) * n + n / 2], sum) < 1e-12 && Math.abs(k.im[(n / 2) * n + n / 2]) < 1e-9, 'the zero frequency sits at (nx/2, ny/2) and equals the sum of the image');
  const full = mr.psf(mr.lineMask(n)), cen = mr.psf(mr.lineMask(n, { keep: 0.25 }));
  let side = 0; for (let i = 0; i < n; i++) if (i !== n / 2) side = Math.max(side, full.mag[i]);
  check(near(full.peak, 1, 1e-12) && side < 1e-12, 'the point-spread function of full sampling is a single pixel');
  check(cen.fwhm > 3.5 && cen.fwhm < 6, 'keeping the central quarter of the lines widens the point-spread function about four times', 'FWHM ' + cen.fwhm.toFixed(2) + ' pixels');
  // the width reported is the central lobe's, for every mask the engine makes; replicas are listed separately
  {
    const N = 256, pad = 1024, full2 = mr.psf(mr.lineMask(N), { pad });
    check(full2.replicas.length === 0 && full.replicas.length === 0, 'full sampling has no replicas', 'padded FWHM ' + full2.fwhm.toFixed(4) + ' lines');
    for (const R of [2, 3, 4]) {
      const p = mr.psf(mr.lineMask(N, { R: R }), { pad: pad }), near = p.replicas.filter(x => Math.abs(Math.abs(x.offset) - N / R) < 2);
      check(rel(p.fwhm, full2.fwhm) < 0.02 && near.length >= 1 && p.replicas.length === R - 1,'regular undersampling R = ' + R + ': fwhm is the central lobe, equal to full sampling within 2 %, with replicas n/R away', p.fwhm.toFixed(4) + ' vs ' + full2.fwhm.toFixed(4) + '; replicas at ' + p.replicas.map(x => x.offset.toFixed(1) + ' (' + x.height.toFixed(2) + ')').join(', '));
    }
    const r2 = mr.psf(mr.lineMask(64, { R: 2 })), r2p = mr.psf(mr.lineMask(64, { R: 2 }), { pad: 256 });
    check(Math.abs(r2.fwhm - 1) < 1e-9 && r2.replicas.length === 1 && r2.replicas[0].offset === -32 && Math.abs(r2.replicas[0].height - 1) < 1e-9, 'R = 2 at 64 lines: the width is the central lobe (1 line), not the cut lobe at the edge of the array; the replica is listed at -32 lines', 'fwhm ' + r2.fwhm + ', fwhm() of the whole profile ' + mr.fwhm(r2.mag).toFixed(3));
    check(r2p.fwhm > 1.1 && Math.abs(mr.fwhmAt(r2p.mag, 128) * 64 / 256 - r2p.fwhm) < 1e-12, 'R = 2 at 64 lines, padded: the central width is ' + r2p.fwhm.toFixed(3) + ' lines and fwhmAt gives the same at the centre');
    const pfp = mr.psf(mr.lineMask(N, { partial: 0.625 }), { pad: pad }), cfp = mr.psf(mr.lineMask(N, { keep: 0.25 }), { pad: pad });
    check(pfp.fwhm / full2.fwhm > 1.3 && pfp.fwhm / full2.fwhm < 1.9 && pfp.replicas.length === 0, 'partial Fourier 5/8 (no conjugate filling) widens the central lobe by about 1/0.625', (pfp.fwhm / full2.fwhm).toFixed(3) + ' times');
    check(Math.abs(cfp.fwhm / full2.fwhm - 4) < 0.1 && cfp.replicas.length === 0, 'keeping the central quarter widens the central lobe four times', (cfp.fwhm / full2.fwhm).toFixed(3) + ' times');
  }
  const pf = mr.lineMask(256, { partial: 0.625 }), und =mr.lineMask(256, { R: 2 }), acs = mr.lineMask(256, { R: 4, acs: 0.125 }), edg = mr.lineMask(256, { keep: 0.25, edges: true });
  const cnt = m => m.reduce((a, b) => a + b, 0);
  check(cnt(pf) === 160 && pf[128] === 1 && pf[200] === 0, 'partial Fourier 5/8 keeps 160 of 256 lines, including the centre');
  check(cnt(und) === 128 && und[128] === 1 && cnt(acs) === 64 + 24 && cnt(edg) === 192 && edg[128] === 0, 'regular undersampling, a fully sampled centre, and edges only', 'R 2: ' + cnt(und) + '; R 4 with 1/8 centre: ' + cnt(acs) + '; edges: ' + cnt(edg));
  // R = 2 folds the image by half the field of view: masked image = (image + image shifted by n/2) / 2
  const off = new Float64Array(n * n); for (let j = 4; j < 20; j++) for (let i = 10; i < 30; i++) off[j * n + i] = 1;
  const ko = mr.toKspace(off, n, n), fold = mr.toImage(mr.applyMask(ko, n, n, mr.lineMask(n, { R: 2 })), n, n);
  let fe = 0; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const want = 0.5 * (off[j * n + i] + off[((j + n / 2) % n) * n + i]); fe = Math.max(fe, Math.abs(fold.re[j * n + i] - want)); }
  check(fe < 1e-12, 'undersampling by 2 gives a copy shifted by half the field of view at half intensity', 'max error ' + e(fe));
  const zf = mr.zeroFill(k, n, n, 2 * n, 2 * n), up = mr.toImage(zf, 2 * n, 2 * n);
  let ze = 0; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) ze = Math.max(ze, Math.abs(up.re[(2 * j) * 2 * n + 2 * i] - img[j * n + i]));
  check(zf.nx === 128 && ze < 1e-9, 'zero filling to twice the matrix keeps the original pixels at even indices', 'max error ' + e(ze));
  const kg = mr.kgrid(256, 250);
  check(near(kg.dk, 0.004, 1e-15) && near(kg.dx, 0.9765625, 1e-12) && near(kg.kmax, 0.512, 1e-12), 'k-space grid for 256 points over 250 mm: spacing 0.004 per mm, pixel 0.9765625 mm, reaching 0.512 per mm from the centre', 'dk ' + kg.dk + ', dx ' + kg.dx + ', kmax ' + kg.kmax);
}
// ---------------------------------------------------------------- noise: Rician statistics of a noise-only region
{
  const n = 200000, sigma = 1, re = new Float64Array(n), im = new Float64Array(n);
  mr.noise(re, im, sigma, mr.rng(7));
  const m = mr.magnitude(re, im), st = mr.stats(m), ri = mr.rician(sigma), seM = 0.6551 / Math.sqrt(n), seS = 0.6551 * Math.sqrt((3.245 - 1) / (4 * n));
  check(near(ri.mean, 1.2533, 1e-4) && near(ri.sd, 0.6551, 1e-4), 'Rician factors: mean 1.2533 sigma, sd 0.6551 sigma', ri.mean.toFixed(5) + ', ' + ri.sd.toFixed(5));
  check(Math.abs(st.mean - 1.2533) < 4 * seM, 'noise-only magnitude mean is 1.2533 sigma within sampling error', st.mean.toFixed(5) + ' (4 SE = ' + (4 * seM).toFixed(5) + ')');
  check(Math.abs(st.sd - 0.6551) < 4 * seS, 'noise-only magnitude SD is 0.6551 sigma within sampling error', st.sd.toFixed(5) + ' (4 SE = ' + (4 * seS).toFixed(5) + ')');
}
console.log((fail ? 'ENGINE TESTS FAILED: ' : 'engine tests ok: ') + pass + ' passed, ' + fail + ' failed.');
process.exit(fail ? 1 : 0);
