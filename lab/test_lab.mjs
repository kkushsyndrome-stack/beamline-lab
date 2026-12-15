// Checks of the engine features added for the teaching labs. Run: node test_lab.mjs
import './src/engine.js';
const B = globalThis.BeamEngine;
const M = Object.fromEntries(B.MATS.map(m => [m.key, m]));
const f = (x, n = 4) => Number(x).toPrecision(n);
let failures = 0;
function check(name, ok, detail) { if (!ok) failures++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (detail ? '  ' + detail : '')); }
const hash = s => { let a = 0; for (let i = 0; i < s.length; i++) a = (a * 31 + s.charCodeAt(i)) % 1000000007; return a; };

// ---------- data: hashes computed on physics.nist.gov on 1 Dec 2026, [attenuation, energy absorption] ----------
console.log('--- data against the NIST pages ---');
const NIST = { water: [836207413, 842637450], air: [681279021, 372668466], bone: [9350138, 611347382], pmma: [20197233, 849554845],
  lung: [28568409, 761396380], concrete: [862946284, 421701774], plastic: [54644527, 97280097], graphite: [913434312, 741310772],
  aluminium: [730812219, 204648903], iron: [987957840, 790253519], copper: [407378309, 301583248], tungsten: [262766354, 952233849],
  lead: [720766464, 377223361] };
for (const k of Object.keys(NIST)) check('tables ' + k, hash(M[k].muSrc[0]) === NIST[k][0] && hash(M[k].enSrc) === NIST[k][1]);
check('the Fano gas has the stopping power of water', [0.05, 0.5, 5].every(T => B.tab(M.vapour.sColE, T) === B.tab(M.water.sColE, T)) && M.vapour.x0 === M.water.x0);

// ---------- delta rays: the closed forms against a direct integration of the Moller cross-section ----------
console.log('\n--- delta rays ---');
{
  let worst = 0, worstX = 0;
  for (const T of [0.1, 0.5, 2, 10, 25]) {
    const tau = T / B.ME, g1 = tau + 1, b2 = 1 - 1 / (g1 * g1), eta = B.DCUT / T, a = (tau / g1) ** 2, b = (2 * tau + 1) / (g1 * g1);
    const g = e => 1 + (e / (1 - e)) ** 2 + a * e * e - b * e / (1 - e);
    let lossI = 0, xsI = 0; const n = 20000, l0 = Math.log(eta), hl = (Math.log(0.5) - l0) / n;
    for (let i = 0; i < n; i++) { const e = Math.exp(l0 + (i + 0.5) * hl); lossI += g(e) * hl; xsI += g(e) / e * hl; }
    const kz = 0.153537 * M.water.zOverA;
    const loss = kz / b2 * lossI, xs = kz / (b2 * T) * xsI;
    const gotLoss = B.tab(M.water.sColE, T) - B.tab(M.water.lColE, T), gotXs = B.tab(M.water.sigDE, T);
    worst = Math.max(worst, Math.abs(gotLoss / loss - 1)); worstX = Math.max(worstX, Math.abs(gotXs / xs - 1));
  }
  check('energy carried by delta rays and their cross-section', worst < 0.01 && worstX < 0.01, `worst differences ${f(worst, 2)} and ${f(worstX, 2)}`);
  console.log('     water, restricted / unrestricted collision stopping power at 0.1, 1, 10 MeV:', [0.1, 1, 10].map(T => f(B.tab(M.water.lColE, T) / B.tab(M.water.sColE, T), 3)).join(', '), `(cut-off ${B.DCUT * 1000} keV)`);
}

function fill(W, key, x0, x1, y0 = 0, y1 = Infinity) {
  const id = M[key].index;
  for (let iy = 0; iy < W.ny; iy++) for (let ix = 0; ix < W.nx; ix++) {
    const x = (ix + 0.5) * W.h, y = (iy + 0.5) * W.h;
    if (x >= x0 && x < x1 && y >= y0 && y < y1) W.mat[iy * W.nx + ix] = id;
  }
}
function region(W, r, x0, x1, y0 = 0, y1 = Infinity) {
  for (let iy = 0; iy < W.ny; iy++) for (let ix = 0; ix < W.nx; ix++) {
    const x = (ix + 0.5) * W.h, y = (iy + 0.5) * W.h;
    if (x >= x0 && x < x1 && y >= y0 && y < y1) W.reg[iy * W.nx + ix] = r;
  }
}
function massIn(W, r) { let m = 0; for (let i = 0; i < W.reg.length; i++) if (W.reg[i] === r) m += B.MATS[W.mat[i]].rho * W.h * W.h; return m; }
function doseIn(W, r) { const a = B.reading(W, r, 0), m = massIn(W, r); return { mean: a.mean / m, err: a.err / m }; }
const binCentre = E => { const i = B.gi(E) | 0; return Math.sqrt(B.EGRID[i] * B.EGRID[i + 1]); };

// ---------- point source: inverse square ----------
console.log('\n--- point source: reading against distance ---');
{
  const at = d => {
    const W = B.createWorld(160, 100, 0.25);                 // vacuum
    const i0 = Math.round((d - 5) / 0.25);                    // the source is 5 cm behind the left edge
    for (let iy = 46; iy < 54; iy++) for (let ix = i0; ix < i0 + 2; ix++) { W.mat[iy * 160 + ix] = B.COL; W.reg[iy * 160 + ix] = 1; }
    W.pt = { x: -5, y: 12.5, ref: 100 };
    B.seed(21); B.run(W, { q: 0, E: 1, x: 0.001, y: 12.5, width: 6, pt: { x: -5, y: 12.5 } }, 200000);
    return B.reading(W, 1, 0);
  };
  const a = at(15), b = at(35), ratio = b.mean / a.mean, exp = (15 / 35) * (15 / 35);
  const err = ratio * Math.hypot(a.err / a.mean, b.err / b.mean);
  check('reading falls as the inverse square', Math.abs(ratio - exp) < 4 * err && err / ratio < 0.02, `ratio ${f(ratio)} +- ${f(err, 2)}, (15/35)^2 = ${f(exp)}`);
}

// ---------- kerma ----------
console.log('\n--- kerma ---');
for (const E of [1.0, 6]) {
  // a large block: the energy given to electrons, less what they radiate, is the dose plus what electrons carry out
  const W = B.createWorld(160, 120, 0.25, { kerma: true }); fill(W, 'water', 0, Infinity);
  B.seed(23); B.run(W, { q: 0, E, x: 10, y: 15, width: 0 }, 40000);
  let K = 0, R = 0, D = 0; for (let i = 0; i < W.kerma.length; i++) { K += W.kerma[i]; R += W.krad[i]; D += W.edep[i]; }
  const out = (B.reading(W, 0, 2).mean + B.reading(W, 0, 3).mean) * W.nPrim;
  check(`collision kerma adds up to the dose, ${E} MeV`, Math.abs((K - R) / (D + out) - 1) < 1e-3, `kerma ${f(K)}, radiated ${f(R)} (${f(100 * R / K, 2)}%), dose ${f(D)}, carried out by charged particles ${f(out, 3)} MeV`);
}
for (const E0 of [1.25, 6, 15]) {
  // collision kerma two ways in a slab of an infinitely wide water phantom: from the interactions themselves,
  // and from the photon fluence spectrum times the NIST energy-absorption coefficient
  // Three seeds of 300000 histories; the gate is the committed 2.5 %, applied to their mean (single-seed s.d. about
  // 0.5 to 1.1 %, D-03 runs of 14 Dec 2026). Not tighter: at 14.7 MeV two six-seed sets gave 1.0030 and 1.0148, so a
  // residual near +0.9 % remains (D-03, D-16) and 1.5 % on three seeds failed a stream (1.016). The dose check uses
  // the first seed, as before.
  const E = binCentre(E0), ratios = [];
  let D1 = 0, C1 = 0;
  for (const sd of [24, 25, 26]) {
    const W = B.createWorld(120, 40, 0.25, { kerma: true }); fill(W, 'water', 0, Infinity);
    W.mirrorY = true; region(W, 1, 10, 12); W.fluReg = 1;
    B.seed(sd); const n = 300000; B.run(W, { q: 0, E, x: 0.001, y: 5, width: 10 }, n);
    let K = 0, R = 0, D = 0;
    for (let i = 0; i < W.reg.length; i++) if (W.reg[i] === 1) { K += W.kerma[i]; R += W.krad[i]; D += W.edep[i]; }
    let viaFluence = 0;
    for (let i = 0; i < B.NG - 1; i++) { const Em = Math.sqrt(B.EGRID[i] * B.EGRID[i + 1]); if (W.fluP[i] > 0 && Em >= 0.01) viaFluence += W.fluP[i] * Em * M.water.muEn(Math.min(Em, 20)); }
    ratios.push((K - R) / viaFluence);
    if (sd === 24) { D1 = D; C1 = K - R; }
  }
  const kn = ratios.length, km = ratios.reduce((a, b) => a + b, 0) / kn, kse = Math.sqrt(ratios.reduce((a, b) => a + (b - km) ** 2, 0) / (kn - 1) / kn);
  check(`collision kerma against fluence times the NIST absorption coefficient, water, ${f(E, 3)} MeV`, Math.abs(km - 1) < 0.025, `ratio ${f(km)} +- ${f(kse, 2)} (mean +- s.e. of seeds 24 to 26: ${ratios.map(r => f(r)).join(', ')})`);
  check(`  dose to collision kerma beyond the build-up`, D1 / C1 > 0.985 && D1 / C1 < 1.08, `ratio ${f(D1 / C1)}`);
}

// ---------- electron ranges against EGS4 ----------
// Rogers and Bielajew, Med. Phys. 13, 687 (1986), Table III: R50 in water for broad parallel monoenergetic beams.
console.log('\n--- electrons in water: R50 against EGS4 (Rogers and Bielajew 1986, Table III) ---');
for (const [E, ref] of [[5, 1.952], [10, 4.138], [15, 6.320], [20, 8.451]]) {
  const h = 0.05, nx = Math.round((0.62 * E + 1) / h), W = B.createWorld(nx, 40, h);
  W.mat.fill(M.water.index); W.mirrorY = true;
  B.seed(2); B.run(W, { q: -1, E, x: 1e-6, y: 1, width: 2 }, 30000);
  const d = new Float64Array(nx);
  for (let iy = 0; iy < W.ny; iy++) for (let ix = 0; ix < nx; ix++) d[ix] += W.edep[iy * nx + ix];
  let max = 0, imax = 0;
  for (let i = 2; i < nx - 2; i++) { const v = (d[i - 2] + d[i - 1] + d[i] + d[i + 1] + d[i + 2]) / 5; if (v > max) { max = v; imax = i; } }
  let r50 = NaN;
  for (let i = imax; i < nx - 1; i++) if (d[i + 1] < 0.5 * max) { r50 = (i + 0.5 + (d[i] - 0.5 * max) / (d[i] - d[i + 1])) * h; break; }
  check(`${E} MeV`, Math.abs(r50 / ref - 1) < 0.02, `R50 ${f(r50)} cm, EGS4 ${ref} cm (${((r50 / ref - 1) * 100).toFixed(1)}%)`);
}

// ---------- the Fano test ----------
console.log('\n--- Fano test: electrons born uniformly per unit mass; water walls, water-gas cavity ---');
function fano(E, gap, h, n, wall, ecut) {
  const nx = Math.round((2 * wall + gap) / h), W = B.createWorld(nx, 40, h);
  fill(W, 'water', 0, Infinity); fill(W, 'vapour', wall, wall + gap);
  W.mirrorY = true; if (ecut) W.ecut = ecut;
  region(W, 1, wall, wall + gap);                              // the gas
  region(W, 2, wall - 0.15, wall); region(W, 3, wall + gap, wall + gap + 0.15); // water on each side
  B.seed(25); const t0 = performance.now(); B.run(W, { q: -1, E, fano: true }, n);
  const g = doseIn(W, 1), a = doseIn(W, 2), b = doseIn(W, 3), w = (a.mean + b.mean) / 2;
  const ratio = g.mean / w, err = ratio * Math.hypot(g.err / g.mean, Math.hypot(a.err, b.err) / 2 / w);
  return { ratio, err, rate: n / ((performance.now() - t0) / 1000) };
}
for (const [E, gap, h, n, wall, ecut] of [[1, 0.2, 0.025, 1500000, 0.7, 0], [1, 0.6, 0.025, 1500000, 0.7, 0], [1, 0.2, 0.1, 1500000, 0.7, 0],
  [0.3, 0.2, 0.025, 3000000, 0.3, 0], [3, 0.2, 0.025, 900000, 1.9, 0], [1, 0.2, 0.025, 1000000, 0.7, 0.01]]) {
  const r = fano(E, gap, h, n, wall, ecut);
  check(`${E} MeV, ${gap} cm gap, ${h * 10} mm cells${ecut ? ', electrons followed to ' + ecut * 1000 + ' keV' : ''}`, Math.abs(r.ratio - 1) < Math.max(0.025, 3 * r.err), `dose in gas / dose in wall ${f(r.ratio)} +- ${f(r.err, 2)}  (${Math.round(r.rate)}/s)`);
}

// ---------- an air cavity: cavity theory ----------
console.log('\n--- air cavity in water, 1.25 MeV photons, infinitely wide ---');
{
  const h = 0.025, gap = 0.2, W = B.createWorld(Math.round(3.2 / h), 40, h);
  fill(W, 'water', 0, Infinity); fill(W, 'air', 1.5, 1.5 + gap);
  W.mirrorY = true;
  region(W, 1, 1.5, 1.5 + gap); region(W, 2, 1.3, 1.5); region(W, 3, 1.5 + gap, 1.7 + gap); W.fluReg = 2;
  B.seed(26); const n = 4000000, t0 = performance.now(); B.run(W, { q: 0, E: 1.25, x: 0.0001, y: 0.5, width: 1 }, n);
  const g = doseIn(W, 1), a = doseIn(W, 2), b = doseIn(W, 3), w = (a.mean + b.mean) / 2;
  let sa = 0, sw = 0, la = 0, lw = 0;
  for (let i = 0; i < B.NG - 1; i++) {
    const Em = Math.sqrt(B.EGRID[i] * B.EGRID[i + 1]), fl = W.fluE[i];
    sa += fl * B.tab(M.air.sColE, Em); sw += fl * B.tab(M.water.sColE, Em); la += fl * B.tab(M.air.lColE, Em); lw += fl * B.tab(M.water.lColE, Em);
  }
  const ratio = w / g.mean, err = ratio * Math.hypot(g.err / g.mean, Math.hypot(a.err, b.err) / 2 / w);
  check('dose ratio water/air against the stopping-power ratio over the electron fluence', Math.abs(ratio / (lw / la) - 1) < Math.max(0.02, 3 * err / ratio),
    `dose ratio ${f(ratio)} +- ${f(err, 2)}; restricted (${B.DCUT * 1000} keV) stopping-power ratio ${f(lw / la)}, unrestricted ${f(sw / sa)}; the Spencer-Attix value for Co-60 is about 1.133  (${Math.round(n / ((performance.now() - t0) / 1000))}/s)`);
}

console.log(failures ? `\n${failures} CHECK(S) FAILED` : '\nall checks passed');
process.exit(failures ? 1 : 0);
