// Study of discrepancy D-03 (benchmark BM-KNIST-001): collision kerma from interactions reads 1.0 to 1.6 % above
// fluence x NIST mu_en/rho in water. Run from lab/:
//   node tools/kerma_study.mjs                      deterministic checks, then the Monte Carlo set (base and nocoh,
//                                                   1.25, 6 and 15 MeV, 60000 histories each)
//   node tools/kerma_study.mjs det                  deterministic checks only
//   node tools/kerma_study.mjs mc <E0> <n> <variant> [seed]   one Monte Carlo run; variant base | nocoh
// Output goes to stdout and to validation/runs/2026-12-14/kerma/<name>.txt.
//
// The engine is not edited. src/engine.js is read as text, patched in memory and evaluated into a private object:
//   tally patches (do not change the random-number stream): kerma split by branch, W.kC (Compton), W.kP (pair),
//     W.kA (absorption branch) with W.kAs (absorption-branch kerma by photon energy bin), W.kCut (photons below PCUT);
//   variant nocoh (opt-in, W.cohP set): in the absorption branch, with probability coh/mu_A (XCOM coherent over the
//     engine's absorption share) the photon is not absorbed and flies on unchanged (Rayleigh treated as forward).
// The geometry and the reference sum copy the test in test_lab.mjs ("collision kerma against fluence times the
// NIST absorption coefficient").
//
// XCOM: NIST XCOM, compound H2O (weight fractions H 0.111898, O 0.888102), read from physics.nist.gov/cgi-bin/Xcom/xcom3_2
// on 14 Dec 2026. Columns: E (MeV), coherent, incoherent, photoelectric, pair (nuclear field), pair (electron field),
// total with coherent, total without coherent; all cm2/g.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const XCOM = `
1.000E-03 1.372E+00 1.319E-02 4.076E+03 0.000E+00 0.000E+00 4.077E+03 4.076E+03
1.500E-03 1.269E+00 2.673E-02 1.374E+03 0.000E+00 0.000E+00 1.376E+03 1.374E+03
2.000E-03 1.150E+00 4.184E-02 6.162E+02 0.000E+00 0.000E+00 6.173E+02 6.162E+02
3.000E-03 9.087E-01 7.075E-02 1.919E+02 0.000E+00 0.000E+00 1.928E+02 1.919E+02
4.000E-03 7.082E-01 9.430E-02 8.197E+01 0.000E+00 0.000E+00 8.277E+01 8.207E+01
5.000E-03 5.579E-01 1.123E-01 4.192E+01 0.000E+00 0.000E+00 4.259E+01 4.203E+01
6.000E-03 4.489E-01 1.259E-01 2.407E+01 0.000E+00 0.000E+00 2.464E+01 2.419E+01
8.000E-03 3.102E-01 1.440E-01 9.919E+00 0.000E+00 0.000E+00 1.037E+01 1.006E+01
1.000E-02 2.305E-01 1.550E-01 4.944E+00 0.000E+00 0.000E+00 5.330E+00 5.099E+00
1.500E-02 1.333E-01 1.699E-01 1.369E+00 0.000E+00 0.000E+00 1.672E+00 1.539E+00
2.000E-02 8.856E-02 1.774E-01 5.439E-01 0.000E+00 0.000E+00 8.098E-01 7.213E-01
3.000E-02 4.694E-02 1.829E-01 1.458E-01 0.000E+00 0.000E+00 3.756E-01 3.286E-01
4.000E-02 2.874E-02 1.827E-01 5.680E-02 0.000E+00 0.000E+00 2.683E-01 2.395E-01
5.000E-02 1.936E-02 1.803E-01 2.725E-02 0.000E+00 0.000E+00 2.269E-01 2.076E-01
6.000E-02 1.392E-02 1.770E-01 1.493E-02 0.000E+00 0.000E+00 2.059E-01 1.920E-01
8.000E-02 8.165E-03 1.697E-01 5.770E-03 0.000E+00 0.000E+00 1.837E-01 1.755E-01
1.000E-01 5.349E-03 1.626E-01 2.763E-03 0.000E+00 0.000E+00 1.707E-01 1.654E-01
1.500E-01 2.442E-03 1.474E-01 7.308E-04 0.000E+00 0.000E+00 1.505E-01 1.481E-01
2.000E-01 1.388E-03 1.353E-01 2.887E-04 0.000E+00 0.000E+00 1.370E-01 1.356E-01
3.000E-01 6.215E-04 1.179E-01 8.160E-05 0.000E+00 0.000E+00 1.186E-01 1.180E-01
4.000E-01 3.506E-04 1.058E-01 3.493E-05 0.000E+00 0.000E+00 1.061E-01 1.058E-01
5.000E-01 2.247E-04 9.663E-02 1.883E-05 0.000E+00 0.000E+00 9.687E-02 9.665E-02
6.000E-01 1.561E-04 8.939E-02 1.173E-05 0.000E+00 0.000E+00 8.956E-02 8.940E-02
8.000E-01 8.790E-05 7.856E-02 5.920E-06 0.000E+00 0.000E+00 7.866E-02 7.857E-02
1.000E+00 5.627E-05 7.066E-02 3.681E-06 0.000E+00 0.000E+00 7.072E-02 7.066E-02
1.022E+00 5.388E-05 6.991E-02 3.430E-06 0.000E+00 0.000E+00 6.997E-02 6.991E-02
1.250E+00 3.603E-05 6.318E-02 2.329E-06 1.777E-05 0.000E+00 6.323E-02 6.320E-02
1.500E+00 2.501E-05 5.742E-02 1.690E-06 9.820E-05 0.000E+00 5.754E-02 5.752E-02
2.000E+00 1.407E-05 4.901E-02 1.063E-06 3.908E-04 0.000E+00 4.942E-02 4.940E-02
2.044E+00 1.347E-05 4.839E-02 1.028E-06 4.212E-04 0.000E+00 4.883E-02 4.881E-02
3.000E+00 6.255E-06 3.855E-02 5.937E-07 1.117E-03 1.349E-05 3.969E-02 3.968E-02
4.000E+00 3.519E-06 3.216E-02 4.075E-07 1.812E-03 5.507E-05 3.403E-02 3.402E-02
5.000E+00 2.252E-06 2.777E-02 3.090E-07 2.431E-03 1.097E-04 3.031E-02 3.031E-02
6.000E+00 1.564E-06 2.454E-02 2.484E-07 2.987E-03 1.685E-04 2.770E-02 2.770E-02
7.000E+00 1.149E-06 2.206E-02 2.075E-07 3.482E-03 2.272E-04 2.577E-02 2.577E-02
8.000E+00 8.796E-07 2.008E-02 1.780E-07 3.927E-03 2.843E-04 2.429E-02 2.429E-02
9.000E+00 6.951E-07 1.846E-02 1.559E-07 4.334E-03 3.389E-04 2.313E-02 2.313E-02
1.000E+01 5.630E-07 1.710E-02 1.386E-07 4.699E-03 3.910E-04 2.219E-02 2.219E-02
1.100E+01 4.652E-07 1.595E-02 1.248E-07 5.034E-03 4.404E-04 2.142E-02 2.142E-02
1.200E+01 3.909E-07 1.496E-02 1.134E-07 5.341E-03 4.872E-04 2.079E-02 2.079E-02
1.300E+01 3.331E-07 1.409E-02 1.039E-07 5.627E-03 5.315E-04 2.025E-02 2.025E-02
1.400E+01 2.872E-07 1.333E-02 9.591E-08 5.893E-03 5.737E-04 1.980E-02 1.980E-02
1.500E+01 2.502E-07 1.266E-02 8.906E-08 6.141E-03 6.135E-04 1.941E-02 1.941E-02
1.600E+01 2.199E-07 1.205E-02 8.311E-08 6.376E-03 6.519E-04 1.908E-02 1.908E-02
1.800E+01 1.737E-07 1.102E-02 7.331E-08 6.803E-03 7.230E-04 1.854E-02 1.854E-02
2.000E+01 1.407E-07 1.016E-02 6.555E-08 7.186E-03 7.878E-04 1.813E-02 1.813E-02
2.200E+01 1.163E-07 9.435E-03 5.930E-08 7.535E-03 8.480E-04 1.782E-02 1.782E-02
2.400E+01 9.775E-08 8.817E-03 5.412E-08 7.853E-03 9.033E-04 1.757E-02 1.757E-02
2.600E+01 8.329E-08 8.278E-03 4.978E-08 8.143E-03 9.548E-04 1.738E-02 1.738E-02
2.800E+01 7.180E-08 7.809E-03 4.607E-08 8.412E-03 1.003E-03 1.722E-02 1.722E-02
3.000E+01 6.255E-08 7.396E-03 4.289E-08 8.661E-03 1.048E-03 1.710E-02 1.710E-02
`.trim().split('\n').map(l => l.trim().split(/\s+/).map(Number)).filter(r => r[0] <= 30);

// ---------- load a patched engine ----------
const PATCHES = [
  ['if (m0) { deposit(W, c0, m0, p.E, 0); if (kerma) kerma[c0] += p.E * wgt; }',
   'if (m0) { deposit(W, c0, m0, p.E, 0); if (kerma) kerma[c0] += p.E * wgt; if (W.kCut) W.kCut[c0] += p.E * wgt; }'],
  ['        if (kerma) kerma[cell] += T * wgt;\n',
   '        if (kerma) kerma[cell] += T * wgt;\n        if (W.kC) W.kC[cell] += T * wgt;\n'],
  ['        if (kerma) kerma[cell] += Tsum * wgt;\n',
   '        if (kerma) kerma[cell] += Tsum * wgt;\n        if (W.kP) W.kP[cell] += Tsum * wgt;\n'],
  ['        // absorption: all the energy goes to one electron\n        if (kerma) kerma[cell] += E * wgt;\n',
   '        // absorption: all the energy goes to one electron\n        if (W.cohP && rand() < W.cohP(E)) continue;\n' +
   '        if (W.kA) { W.kA[cell] += E * wgt; W.kAs[gi(E) | 0] += E * wgt; }\n        if (kerma) kerma[cell] += E * wgt;\n'],
];
let src = readFileSync(new URL('../src/engine.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
for (const [a, b] of PATCHES) {
  const n = src.split(a).length - 1;
  if (n !== 1) throw new Error('patch target found ' + n + ' times: ' + a.slice(0, 60));
  src = src.replace(a, b);
}
const ctx = {};
new Function('globalThis', src)(ctx);
const B = ctx.BeamEngine;
const M = Object.fromEntries(B.MATS.map(m => [m.key, m]));
const W0 = M.water, ME = B.ME, NE = 6.02214076e23 * W0.zOverA;

// ---------- helpers ----------
const lines = [];
const out = s => { lines.push(s); console.log(s); };
const f = (x, n = 4) => Number(x).toPrecision(n);
const binCentre = E => { const i = B.gi(E) | 0; return Math.sqrt(B.EGRID[i] * B.EGRID[i + 1]); };
function xcom(col, E) {                       // log-log in E, linear where a value is zero
  let j = 0; while (j < XCOM.length - 2 && XCOM[j + 1][0] <= E) j++;
  const a = XCOM[j], b = XCOM[j + 1], t = Math.log(E / a[0]) / Math.log(b[0] / a[0]);
  if (a[col] > 0 && b[col] > 0) return a[col] * Math.pow(b[col] / a[col], t);
  return a[col] + (b[col] - a[col]) * t;
}
const coh = E => xcom(1, E), inc = E => xcom(2, E), pe = E => xcom(3, E), pair = E => xcom(4, E) + xcom(5, E);
// Klein-Nishina by quadrature over eps = E'/E: total (checked against the engine) and energy-transfer cross-sections
function kn(E) {
  const k = E / ME, e0 = 1 / (1 + 2 * k), N = 4000; let s = 0, st = 0;
  for (let i = 0; i < N; i++) {
    const eps = e0 + (1 - e0) * (i + 0.5) / N, ct = 1 - (1 - eps) / (k * eps), s2 = 1 - ct * ct;
    const d = Math.PI * 2.8179403262e-13 ** 2 / k * (1 / eps + eps) * (1 - eps * s2 / (1 + eps * eps)) * (1 - e0) / N;
    s += d; st += d * (1 - eps);
  }
  return { s, str: st };
}
// what the engine samples (grid tables, linear between grid points, as in flyPhoton and photonHistory)
function engine(E) {
  const tot = B.tab(W0.mu, E) / W0.rho, pC = B.tab(W0.pC, E), pP = B.tab(W0.pP, E);
  // a: the absorption (photoelectric) share; once the engine carries coherent (W0.pR) it is not part of a
  const c = tot * pC, p = tot * pP, a = tot - c - p - (W0.pR ? tot * B.tab(W0.pR, E) : 0), K = kn(E);
  const tr = c * K.str / K.s + p * (1 - 2 * ME / E) + a;             // mean energy given to charged particles / E
  return { tot, c, p, a, tr, knRatio: K.str / K.s };
}
// true for the engine before 14 Dec 2026 (no coherent share pR): only then do the rows 'coherent booked as absorption' and 'predicted' mean anything
const OLD_ENGINE = !W0.pR;
const llInterp = (pts, E) => B.muAt(pts, E);
function linInterp(pts, E) { let j = 0; while (j < pts.length - 2 && pts[j + 1][0] <= E) j++; const a = pts[j], b = pts[j + 1]; return a[1] + (b[1] - a[1]) * (E - a[0]) / (b[0] - a[0]); }
const enPts = W0.enSrc.split(';').map(p => p.split(' ').map(Number));
const muEn = E => W0.muEn(Math.min(E, 20));
const header = (cmd, extra) => { lines.length = 0; out(`command: ${cmd}`); out(`date: ${new Date().toISOString()}`); out(`node: ${process.version}`); out(extra); };
// KERMA_OUT (optional): output folder relative to lab/, e.g. validation/runs/2026-12-14/kerma_after
const DIR = process.env.KERMA_OUT ? new URL(process.env.KERMA_OUT.replace(/\/?$/, '/'), new URL('../', import.meta.url)) : new URL('../validation/runs/2026-12-14/kerma/', import.meta.url);
const save = name => { mkdirSync(DIR, { recursive: true }); writeFileSync(new URL(name, DIR), lines.join('\n') + '\n'); };

// ---------- deterministic checks ----------
function det() {
  header('node tools/kerma_study.mjs det', 'seed: none (deterministic)  histories: none');
  const kc = kn(1.25).s / B.kleinNishina(1.25);
  out(`Klein-Nishina quadrature / engine kleinNishina at 1.25 MeV: ${f(kc, 7)}`);
  out('\n1. mu_en interpolation: engine log-log (muAt) against linear-linear between the same NIST nodes');
  for (const E0 of [1.25, 6, 15]) { const E = binCentre(E0); out(`   E ${f(E, 5)} MeV  log-log ${f(llInterp(enPts, E), 6)}  linear ${f(linInterp(enPts, E), 6)}  lin/log - 1 = ${f(100 * (linInterp(enPts, E) / llInterp(enPts, E) - 1), 3)} %`); }
  out('\n2. bin-centre evaluation: E*mu_en(E) averaged over one fluence bin (uniform in ln E) against its value at the bin centre');
  let worst = 0, worstE = 0;
  for (let i = 0; i < B.NG - 1; i++) {
    const lo = B.EGRID[i], hi = B.EGRID[i + 1], Em = Math.sqrt(lo * hi); if (Em < 0.01 || Em > 20) continue;
    let s = 0; const N = 200; for (let j = 0; j < N; j++) { const E = lo * Math.pow(hi / lo, (j + 0.5) / N); s += E * muEn(E); }
    const r = s / N / (Em * muEn(Em)) - 1; if (Math.abs(r) > Math.abs(worst)) { worst = r; worstE = Em; }
  }
  out(`   bin width ${f(100 * (B.EGRID[1] / B.EGRID[0] - 1), 3)} % in E; worst |bin average / centre - 1| above 10 keV: ${f(100 * worst, 3)} % at ${f(worstE, 3)} MeV; primaries sit exactly at the centre (source E = binCentre)`);
  out('\n3. engine photon branches against XCOM (cm2/g), and the engine energy-transfer coefficient against NIST mu_en');
  out('   E MeV   mu_eng  mu_XCOM | KN(eng)  incoh   | absorb(eng) = mu-KN-pair  coh     photo   | pair(eng) pair(XCOM) | mu_tr,eng/mu_en  coh/mu_en  mu_tr,NIST*  g*');
  for (const E of [0.015, 0.02, 0.03, 0.04, 0.05, 0.06, 0.08, 0.1, 0.15, 0.2, 0.3, 0.5, 0.8, 1, binCentre(1.25), 2, 3, binCentre(6), 10, binCentre(15)]) {
    const e = engine(E), en = muEn(E), trN = inc(E) * e.knRatio + pe(E) + pair(E) * (1 - 2 * ME / E);
    out(`   ${f(E, 4).padEnd(7)} ${f(e.tot, 4)} ${f(xcom(6, E), 4)} | ${f(e.c, 4)} ${f(inc(E), 4)} | ${f(e.a, 4).padEnd(25)} ${f(coh(E), 4)} ${f(pe(E), 4)} | ${f(e.p, 4)}  ${f(pair(E), 4)}   | ${f(e.tr / en, 4).padEnd(16)} ${f(coh(E) / en, 3).padEnd(10)} ${f(trN, 4)}  ${f(1 - en / trN, 3)}`);
  }
  out('   * mu_tr,NIST is derived here, not tabulated: incoh x (KN energy-transfer fraction) + photo + pair x (1 - 2mc2/E);');
  out('     g* = 1 - mu_en/mu_tr,NIST. Binding and fluorescence (below 1 keV in water) are ignored in this derivation.');
  save('det.txt');
}

// ---------- Monte Carlo: the test geometry ----------
function mc(E0, n, variant, seed = 24, quiet = false) {
  const E = binCentre(E0), W = B.createWorld(120, 40, 0.25, { kerma: true });
  const cmd = `node tools/kerma_study.mjs mc ${E0} ${n} ${variant} ${seed}`;
  if (!quiet) header(cmd, `seed: ${seed}  histories: ${n}  variant: ${variant}  source E ${f(E, 5)} MeV (bin centre), geometry as test_lab.mjs`);
  W.mat.fill(W0.index); W.mirrorY = true;
  for (let iy = 0; iy < W.ny; iy++) for (let ix = 0; ix < W.nx; ix++) { const x = (ix + 0.5) * W.h; if (x >= 10 && x < 12) W.reg[iy * W.nx + ix] = 1; }
  W.fluReg = 1;
  const N = W.reg.length; W.kC = new Float64Array(N); W.kP = new Float64Array(N); W.kA = new Float64Array(N); W.kCut = new Float64Array(N); W.kAs = new Float64Array(B.NG);
  if (variant === 'nocoh' && !OLD_ENGINE) { console.error('variant nocoh describes the engine before 14 Dec 2026; this engine samples coherent scattering'); process.exit(1); }
  if (variant === 'nocoh') W.cohP = e => { const a = engine(e).a; return a > 0 ? Math.min(1, coh(e) / a) : 0; };
  const t0 = Date.now();
  B.seed(seed); B.run(W, { q: 0, E, x: 0.001, y: 5, width: 10 }, n);
  const sec = (Date.now() - t0) / 1000;
  let K = 0, R = 0, D = 0, kC = 0, kP = 0, kA = 0, kCut = 0;
  for (let i = 0; i < N; i++) if (W.reg[i] === 1) { K += W.kerma[i]; R += W.krad[i]; D += W.edep[i]; kC += W.kC[i]; kP += W.kP[i]; kA += W.kA[i]; kCut += W.kCut[i]; }
  // the test's reference, and variants of it, from the same fluence spectrum
  let ref = 0, refAvg = 0, refTr = 0, refTrN = 0, cohT = 0, below = 0, prim = 0, cohLow = 0, cohPrim = 0, aRest = 0, cDiff = 0, pDiff = 0; const iP = B.gi(E) | 0;
  for (let i = 0; i < B.NG - 1; i++) {
    const lo = B.EGRID[i], hi = B.EGRID[i + 1], Em = Math.sqrt(lo * hi), F = W.fluP[i]; if (!(F > 0)) continue;
    if (Em < 0.01) { below += F * Em * muEn(Math.max(Em, 0.01)); continue; }
    const en = muEn(Em), e = engine(Em);
    ref += F * Em * en;
    let s = 0; for (let j = 0; j < 20; j++) { const x = lo * Math.pow(hi / lo, (j + 0.5) / 20); s += x * muEn(x); } refAvg += F * s / 20;
    refTr += F * Em * e.tr;
    refTrN += F * Em * (inc(Em) * e.knRatio + pe(Em) + pair(Em) * (1 - 2 * ME / Em));
    cohT += F * Em * Math.min(coh(Em), e.a);
    if (Em < 0.2) cohLow += F * Em * Math.min(coh(Em), e.a);
    if (i === iP) cohPrim += F * Em * Math.min(coh(Em), e.a);
    aRest += F * Em * (e.a - Math.min(coh(Em), e.a) - pe(Em)); cDiff += F * Em * (e.c - inc(Em)) * e.knRatio; pDiff += F * Em * (e.p - pair(Em)) * (1 - 2 * ME / Em);
    if (i === iP) prim = F * Em * en;
  }
  let aLow = 0, aAll = 0; for (let i = 0; i < B.NG; i++) { aAll += W.kAs[i]; if (B.EGRID[i] < 0.2) aLow += W.kAs[i]; }
  const col = K - R;
  const res = { ratio: col / ref, estim: K / refTr, trEn: refTr / ref, g: R / K, gStar: 1 - ref / refTrN, coh: cohT / ref, cohLow: cohLow / ref, cohPrim: cohPrim / ref, aRest: aRest / ref, cDiff: cDiff / ref, pDiff: pDiff / ref, pred: refTr / ref * (1 - R / K), kAfrac: kA / K, kCut: kCut / ref, below: below / ref, binAvg: refAvg / ref - 1, sec };
  if (quiet) return res;
  out(`time ${f(sec, 3)} s`);
  out(`K ${f(K, 6)}  R (radiated) ${f(R, 5)}  g_eng = R/K ${f(R / K, 4)}  D ${f(D, 6)}  K-R ${f(col, 6)}`);
  out(`kerma by branch / K: Compton ${f(kC / K, 4)}  pair ${f(kP / K, 4)}  absorption ${f(kA / K, 4)} (of which photons < 0.2 MeV ${f(aLow / Math.max(aAll, 1e-30), 3)})  photons below PCUT ${f(kCut / K, 3)}  (sum ${f((kC + kP + kA + kCut) / K, 7)})`);
  out(`reference as in the test, sum F*Em*mu_en(Em), Em >= 10 keV: ${f(ref, 6)}   ratio (K-R)/ref ${f(col / ref, 5)}`);
  out(`  primary bin share of ref ${f(prim / ref, 4)}`);
  out(`candidate: bin average of E*mu_en instead of centre      ref changes by ${f(100 * (refAvg / ref - 1), 3)} %  ratio would be ${f(col / refAvg, 5)}`);
  out(`candidate: 10 keV floor: bins below 10 keV excluded       their F*E*mu_en(10 keV) bound ${f(100 * below / ref, 3)} % of ref; kerma of photons cut at PCUT ${f(100 * kCut / ref, 3)} % of ref`);
  out(`candidate: interpolation (see det.txt)`);
  out(`engine-consistent sum F*Em*mu_tr,eng(Em) / K             ${f(refTr / K, 5)} (track length against collision estimate; 1 if the fluence and kerma tallies agree)`);
  out(`spectrum-averaged mu_tr,eng / mu_en                       ${f(refTr / ref, 5)}`);
  if (OLD_ENGINE) out(`  of which coherent booked as absorption, sum F*Em*coh/ref  ${f(100 * cohT / ref, 3)} %`);
  out(`spectrum-averaged mu_tr,NIST* / mu_en (derived g*)       ${f(refTrN / ref, 5)}  -> g* ${f(1 - ref / refTrN, 4)} against g_eng ${f(R / K, 4)}`);
  if (OLD_ENGINE) out(`predicted ratio = (refTr/ref) x (1 - g_eng) x (K/refTr)  ${f(refTr / ref * (1 - R / K) * (K / refTr), 5)}`);
  if (OLD_ENGINE) out(`predicted ratio with coherent removed from the absorbing branch, from tallies: (K - R - cohT*(K/refTr)) / ref = ${f((col - cohT * K / refTr) / ref, 5)}`);
  save(`mc_${variant}_${E0}MeV_${n}.txt`);
  return res;
}

// several seeds: mean and standard error of each quantity, and the decomposition of (ratio - 1)
function set(E0, n, variant, k) {
  const cmd = `node tools/kerma_study.mjs set ${E0} ${n} ${variant} ${k}`;
  header(cmd, `seeds: 24 to ${23 + k}  histories: ${n} per seed (${k * n} in all)  variant: ${variant}  source E ${f(binCentre(E0), 5)} MeV (bin centre), geometry as test_lab.mjs`);
  const rs = []; for (let s = 24; s < 24 + k; s++) rs.push(mc(E0, n, variant, s, true));
  const ms = key => { const v = rs.map(r => r[key]), m = v.reduce((a, b) => a + b, 0) / k, sd = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (k - 1)); return [m, sd / Math.sqrt(k)]; };
  const pr = (label, key, pct) => { const [m, e] = ms(key); out(label.padEnd(64) + (pct ? `${f(100 * m, 3)} % +- ${f(100 * e, 2)}` : `${f(m, 5)} +- ${f(e, 2)}`)); };
  out(`time ${f(rs.reduce((a, r) => a + r.sec, 0), 3)} s;  per-seed ratios: ${rs.map(r => f(r.ratio, 4)).join(' ')}`);
  pr('ratio (K-R)/ref, as the test', 'ratio');
  pr('K / sum F*Em*mu_tr,eng (estimator agreement, expect 1)', 'estim');
  if (OLD_ENGINE) pr('predicted = <mu_tr,eng/mu_en> x (1 - g_eng)', 'pred');
  out(OLD_ENGINE ? 'decomposition of the predicted excess, as a share of ref:' : 'decomposition (the coherent and predicted rows describe the engine before 14 Dec 2026 and are not printed for this engine):');
  if (OLD_ENGINE) pr('  coherent booked as absorption (all energies)', 'coh', 1);
  if (OLD_ENGINE) pr('    of which photons below 0.2 MeV', 'cohLow', 1);
  if (OLD_ENGINE) pr('    of which the primary bin', 'cohPrim', 1);
  pr('  absorption share beyond coh+photo (mu - KN - pair - coh - pe)', 'aRest', 1);
  pr('  Compton transfer, KN against XCOM incoherent', 'cDiff', 1);
  pr('  pair, engine against XCOM', 'pDiff', 1);
  pr('  g* derived from XCOM and NIST mu_en (spectrum mean)', 'gStar', 1);
  pr('  g_eng = R/K booked by the engine', 'g', 1);
  pr('absorption-branch share of K', 'kAfrac', 1);
  pr('other candidates: bin average instead of bin centre (ref change)', 'binAvg', 1);
  pr('                  10 keV floor: F*E*mu_en in bins below 10 keV', 'below', 1);
  pr('                  kerma of photons cut at PCUT (10 keV)', 'kCut', 1);
  save(`set_${variant}_${E0}MeV_${k}x${n}.txt`);
}

const [mode, a1, a2, a3, a4] = process.argv.slice(2);
if (!mode || mode === 'det') det();
if (mode === 'mc') mc(+a1, +a2, a3 || 'base', a4 ? +a4 : 24);
if (mode === 'set') set(+a1, +a2, a3 || 'base', +(a4 || 5));
if (!mode) { mc(1.25, 300000, 'base', 24); for (const v of ['base', 'nocoh']) for (const E0 of [1.25, 6, 15]) set(E0, 300000, v, 6); }
