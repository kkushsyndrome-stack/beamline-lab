// Checks of the Beamline engine. Run: node test_engine.mjs
import './src/engine.js';
const B = globalThis.BeamEngine;
const M = Object.fromEntries(B.MATS.map(m => [m.key, m]));
const f = (x, n = 4) => Number(x).toPrecision(n);
let failures = 0;
function check(name, ok, detail) { if (!ok) failures++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (detail ? '  ' + detail : '')); }

// ---------- data: the attenuation strings are the ones NIST served ----------
// Hashes computed in the browser on physics.nist.gov, 29 Nov 2026, from the parsed tables (10 keV to 20 MeV).
console.log('--- attenuation data against the NIST pages ---');
const NIST_HASH = { air: 681279021, water: 836207413, plastic: 54644527, concrete: 862946284, aluminium: 730812219,
  iron: 987957840, tungsten: 262766354, lead: 720766464, graphite: 913434312, copper: 407378309 };
const ELEMENT_HASH = { 83: 639965939, 32: 289944465, 8: 95494020 };
const hash = s => { let a = 0; for (let i = 0; i < s.length; i++) a = (a * 31 + s.charCodeAt(i)) % 1000000007; return a; };
for (const k of Object.keys(NIST_HASH)) check('mu table ' + k, hash(M[k].muSrc[0]) === NIST_HASH[k]);
for (const z of Object.keys(ELEMENT_HASH)) check('mu table Z=' + z, hash(B.ELEMENT_MU[z]) === ELEMENT_HASH[z]);
check('detector uses the plastic table', M.detector.muSrc[0] === M.plastic.muSrc[0]);

function sTot(m, T, part = 'sColE') { return B.tab(m[part], T) + B.tab(m.sRad, T); }
function csda(m, T) {                       // g/cm2, integrate dT / S from 1 keV
  let r = 0; const n = 400, l0 = Math.log(1e-3), hl = (Math.log(T) - l0) / n;
  for (let i = 0; i < n; i++) { const t = Math.exp(l0 + (i + 0.5) * hl); r += t * hl / sTot(m, t); }
  return r + 1e-3 / sTot(m, 1e-3) / 2;
}
function radYield(m, T) {
  let y = 0; const n = 400, l0 = Math.log(1e-3), hl = (Math.log(T) - l0) / n;
  for (let i = 0; i < n; i++) { const t = Math.exp(l0 + (i + 0.5) * hl); y += t * hl * B.tab(m.sRad, t) / sTot(m, t); }
  return y / T;
}

console.log('\n--- radiation length, g/cm2 (PDG, recalled: air 36.62, water 36.08, graphite 42.70, Al 24.01, Fe 13.84, Cu 12.86, Pb 6.37, W 6.76, BGO 7.97) ---');
for (const k of ['air', 'water', 'plastic', 'graphite', 'concrete', 'aluminium', 'iron', 'copper', 'lead', 'tungsten', 'crystal']) console.log(k.padEnd(10), f(M[k].x0), ' nuclear length', f(M[k].lamNucG));

console.log('\n--- electron stopping powers, MeV cm2/g: collision, radiative; CSDA range g/cm2; radiation yield ---');
console.log('(ESTAR, recalled: water 1 MeV col 1.849, range 0.4367; 6 MeV range 3.052; 10 MeV col 1.968 rad 0.183 range 4.975; 20 MeV range 9.320)');
for (const k of ['water', 'aluminium', 'lead', 'crystal']) for (const T of [0.1, 1, 6, 10, 20])
  console.log(k.padEnd(10), String(T).padEnd(4), 'col', f(B.tab(M[k].sColE, T)), 'rad', f(B.tab(M[k].sRad, T)), 'range', f(csda(M[k], T)), 'yield', f(radYield(M[k], T), 3));

console.log('\n--- photon branching: mu/rho total (cm2/g), Compton share, pair share ---');
for (const k of ['water', 'iron', 'lead', 'crystal']) for (const E of [0.03, 0.1, 0.662, 1.25, 3, 6, 10, 20])
  console.log(k.padEnd(8), String(E).padEnd(5), f(B.tab(M[k].mu, E) / M[k].rho), 'C', f(B.tab(M[k].pC, E), 3), 'pair', f(B.tab(M[k].pP, E), 3));

function fill(W, key, x0, x1, y0 = 0, y1 = Infinity) {
  const id = M[key].index;
  for (let iy = 0; iy < W.ny; iy++) for (let ix = 0; ix < W.nx; ix++) {
    const x = (ix + 0.5) * W.h, y = (iy + 0.5) * W.h;
    if (x >= x0 && x < x1 && y >= y0 && y < y1) W.mat[iy * W.nx + ix] = id;
  }
}
function balance(W) { const dep = W.matE.reduce((a, b) => a + b, 0), esc = W.esc.reduce((a, b) => a + b, 0); return (dep + esc + W.lost + W.trapped + W.nuc) / W.eIn; }
const balanced = W => Math.abs(balance(W) - 1) < 1e-9;

console.log('\n--- narrow beam: 1.25 MeV photons through 2 cm of lead ---');
{
  B.seed(1); const W = B.createWorld(80, 40, 0.25); fill(W, 'lead', 5, 7);
  const n = 200000; B.run(W, { q: 0, E: 1.25, x: 0.01, y: 5, width: 0 }, n);
  const mu = M.lead.muRho(1.25) * 11.35, exp = Math.exp(-mu * 2), got = W.pristine / n;
  check('unscattered fraction', Math.abs(got - exp) < 4 * Math.sqrt(exp * (1 - exp) / n), `${f(got)} vs exp(-mu t) ${f(exp)}`);
  check('energy balance', balanced(W), balance(W).toFixed(9));
}

function depthDose(key, beam, n, nx = 160, ny = 120, h = 0.25) {
  const W = B.createWorld(nx, ny, h); fill(W, key, 0, Infinity);
  const t0 = performance.now(); B.run(W, beam, n); const dt = (performance.now() - t0) / 1000;
  const d = new Float64Array(nx);
  for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) d[ix] += W.edep[iy * nx + ix];
  return { W, d, rate: n / dt };
}
function depthAt(d, h, frac) {              // distal depth where the curve falls to frac of its maximum
  let imax = 0; for (let i = 1; i < d.length; i++) if (d[i] > d[imax]) imax = i;
  for (let i = imax; i < d.length - 1; i++) if (d[i + 1] < frac * d[imax]) {
    const a = d[i], b = d[i + 1]; return (i + 0.5 + (a - frac * d[imax]) / (a - b)) * h;
  }
  return NaN;
}
console.log('\n--- electrons in water: depth of maximum, R50, practical range (cm) ---');
console.log('(rules of thumb: R50 about E/2.33, practical range about 0.52E - 0.3)');
for (const E of [4, 6, 12, 20]) {
  B.seed(2); const { W, d, rate } = depthDose('water', { q: -1, E, x: 0.001, y: 15, width: 6 }, 20000);
  let imax = 0; for (let i = 1; i < d.length; i++) if (d[i] > d[imax]) imax = i;
  const r80 = depthAt(d, 0.25, 0.8), r50 = depthAt(d, 0.25, 0.5), r20 = depthAt(d, 0.25, 0.2);
  const rp = r50 + (r50 - r80) * 0.5 / 0.3 * 1.0;   // tangent through R80 and R50, extended to zero
  console.log(`${E} MeV: dmax ${f((imax + 0.5) * 0.25, 3)}  R50 ${f(r50, 3)} (rule ${f(E / 2.33, 3)})  Rp ${f(rp, 3)} (rule ${f(0.52 * E - 0.3, 3)})  R20 ${f(r20, 3)}  ${Math.round(rate)}/s`);
  check('  energy balance', balanced(W));
}
console.log('\n--- photons in water: depth of maximum (cm) and rate ---');
for (const E of [1.25, 6, 15]) {
  B.seed(3); const { W, d, rate } = depthDose('water', { q: 0, E, x: 0.001, y: 15, width: 10 }, 60000);
  let imax = 0; for (let i = 1; i < d.length; i++) if (d[i] > d[imax]) imax = i;
  console.log(`${E} MeV: dmax ${f((imax + 0.5) * 0.25, 3)}  dose at 10 cm / max ${f(d[40] / d[imax], 3)}  ${Math.round(rate)}/s`);
  check('  energy balance', balanced(W));
}
console.log('\n--- 10 MeV electrons on thick targets: share of energy leaving as radiation ---');
for (const k of ['water', 'lead']) {
  B.seed(4); const W = B.createWorld(160, 120, 0.25); fill(W, k, 5, 35, 2, 28);
  const t0 = performance.now(); B.run(W, { q: -1, E: 10, x: 0.01, y: 15, width: 0.5 }, 10000);
  const esc = W.esc.reduce((a, b) => a + b, 0);
  console.log(k.padEnd(6), 'escaped', f(esc / W.eIn, 3), '(analytic radiation yield', f(radYield(M[k], 10), 3) + ')', Math.round(10000 / ((performance.now() - t0) / 1000)) + '/s');
  check('  energy balance', balanced(W));
}

// ---------- protons ----------
console.log('\n--- protons: stopping power (MeV cm2/g) and CSDA range (g/cm2) ---');
console.log('(PSTAR, liquid water, read on 14 December 2026 in a copy of the PSTAR table mirrored by the GAMOS project, not on the NIST page itself: CSDA range 10 MeV 0.1230, 50 MeV 2.227, 100 MeV 7.718, 150 MeV 15.77, 200 MeV 25.96, 250 MeV 37.94; total stopping power at 150 MeV 5.445, of which electronic 5.443)');
const PSTAR_WATER = { 10: 0.1230, 50: 2.227, 100: 7.718, 150: 15.77, 200: 25.96, 250: 37.94 };
for (const k of ['water', 'plastic', 'aluminium', 'iron', 'lead']) {
  const row = [10, 50, 100, 150, 200, 250].map(T => `${T}: S ${f(B.ptab(M[k].pS, T) / M[k].rho)} R ${f(B.ptab(M[k].pRange, T) * M[k].rho)}`);
  console.log(k.padEnd(10), row.join('   '));
}
for (const T of Object.keys(PSTAR_WATER)) {
  const r = B.ptab(M.water.pRange, +T);
  check(`water range at ${T} MeV within 1.5% of PSTAR`, Math.abs(r / PSTAR_WATER[T] - 1) < 0.015, `${f(r)} vs ${PSTAR_WATER[T]}`);
}
console.log('\n--- protons in water: Bragg peak ---');
for (const E of [70, 150, 230]) {
  B.seed(5); const { W, d, rate } = depthDose('water', { q: 2, E, x: 0.001, y: 15, width: 4 }, 20000);
  let imax = 0; for (let i = 1; i < d.length; i++) if (d[i] > d[imax]) imax = i;
  const r80 = depthAt(d, 0.25, 0.8), r20 = depthAt(d, 0.25, 0.2), csdaR = B.ptab(M.water.pRange, E);
  console.log(`${E} MeV: peak at ${f((imax + 0.5) * 0.25, 4)} cm  distal 80% ${f(r80, 4)}  CSDA ${f(csdaR, 4)}  80-20 fall-off ${f(r20 - r80, 3)} cm  peak/entrance ${f(d[imax] / d[2], 3)}  nuclear loss ${f(W.nuc / W.eIn, 3)}  ${Math.round(rate)}/s`);
  if (csdaR < 39) check('  distal 80% within 2% of the CSDA range', Math.abs(r80 / csdaR - 1) < 0.02);
  check('  energy balance', balanced(W));
}

// ---------- magnetic field ----------
console.log('\n--- magnetic field: orbit radius in vacuum ---');
function orbit(q, E, Bz, mass) {
  const W = B.createWorld(160, 120, 0.25); W.bz.fill(Bz);
  let xmin = Infinity, xmax = -Infinity, ymin = Infinity, ymax = -Infinity;
  W.trace = (qq, x0, y0, x1, y1) => { xmin = Math.min(xmin, x0, x1); xmax = Math.max(xmax, x0, x1); ymin = Math.min(ymin, y0, y1); ymax = Math.max(ymax, y0, y1); };
  B.seed(6); B.run(W, { q, E, x: 20, y: 15, width: 0 }, 1);
  const p = Math.sqrt(E * (E + 2 * mass)), r = p / (B.KAPPA * Math.abs(Bz));
  return { dx: xmax - xmin, dy: ymax - ymin, up: 15 - ymin > ymax - 15, r, W };
}
{
  const a = orbit(-1, 6, 1.5, B.ME);
  check('6 MeV electron at 1.5 T: diameter', Math.abs(a.dx / (2 * a.r) - 1) < 0.01 && Math.abs(a.dy / (2 * a.r) - 1) < 0.01, `x ${f(a.dx)} y ${f(a.dy)} expected ${f(2 * a.r)} (drift over 9.5 turns included)`);
  check('electron bends down the screen when the field points into it', !a.up);
  check('circling electron is booked as trapped', Math.abs(a.W.trapped / a.W.eIn - 1) < 1e-9);
  const b = orbit(1, 6, 1.5, B.ME);
  check('positron bends the other way', b.up);
  // a 150 MeV proton at 3 T has a 61 cm orbit: over the 20 cm to the edge of the world it sags by r - sqrt(r2 - 400)
  const c = orbit(2, 150, 3, B.MP), sag = c.r - Math.sqrt(c.r * c.r - 400);
  check('150 MeV proton at 3 T: sag over 20 cm', Math.abs(c.dy / sag - 1) < 0.01 && c.up, `${f(c.dy)} vs ${f(sag)} cm, orbit radius ${f(c.r)} cm`);
}
{
  // 90 degree bend: the field covers everything below the line one orbit radius above the beam, so the
  // electron leaves the field after a quarter turn, heading straight up
  const E = 6, Bz = -1.0, p = Math.sqrt(E * (E + 2 * B.ME)), r = p / B.KAPPA;      // electron, field out of the screen: bends up
  const W = B.createWorld(160, 120, 0.25);
  for (let iy = 0; iy < 120; iy++) for (let ix = 0; ix < 160; ix++) if (ix * 0.25 >= 10 && (iy + 0.5) * 0.25 > 20 - r) W.bz[iy * 160 + ix] = Bz;
  // region 1: a collector strip along the top edge
  for (let ix = 0; ix < 160; ix++) { W.mat[ix] = B.COL; W.reg[ix] = 1; }
  B.seed(7); B.run(W, { q: -1, E, x: 0.01, y: 20, width: 0 }, 2000);
  const got = B.reading(W, 1, 2).mean / E;          // channel 2: energy arriving as electrons
  check('electrons turned through 90 degrees reach the collector', got > 0.999, `fraction ${f(got)}, orbit radius ${f(r)} cm`);
  check('  energy balance', balanced(W));
}

// ---------- regions, tags, collectors ----------
console.log('\n--- scoring ---');
{
  const W = B.createWorld(80, 40, 0.25);
  for (let iy = 0; iy < 40; iy++) for (let ix = 76; ix < 80; ix++) { W.mat[iy * 80 + ix] = B.COL; W.reg[iy * 80 + ix] = 1; }
  B.seed(8);
  B.run(W, [{ q: 0, lines: [[1, 1], [2, 3]], x: 0.01, y: 5, width: 1, w: 1 }, { q: 1, E: 3, x: 0.01, y: 5, width: 1, w: 1, tag: 2 }], 40000);
  const tot = B.reading(W, 1, 0), ph = B.reading(W, 1, 1), po = B.reading(W, 1, 3);
  const expPh = 0.5 * (0.25 * 1 + 0.75 * 2), expPo = 0.5 * (3 + 2 * B.ME);
  check('photon share at the collector', Math.abs(ph.mean / expPh - 1) < 0.02, `${f(ph.mean)} vs ${f(expPh)} MeV per particle`);
  check('positron share at the collector', Math.abs(po.mean / expPo - 1) < 0.02, `${f(po.mean)} vs ${f(expPo)}`);
  check('tags add up to the total', Math.abs(B.reading(W, 1, 5).mean + B.reading(W, 1, 6).mean + B.reading(W, 1, 7).mean - tot.mean) < 1e-9);
  check('tag energies match the source', Math.abs(W.tagIn[0] / W.tagN[0] - 1) < 1e-12 && Math.abs(W.tagIn[1] / W.tagN[1] - 2) < 1e-12);
  check('standard error is finite and small', tot.err > 0 && tot.err / tot.mean < 0.02, `relative ${f(tot.err / tot.mean, 2)}`);
  check('energy balance', balanced(W));
}
{
  // full-energy peak: 662 keV photons into a large crystal
  const W = B.createWorld(120, 80, 0.25); W.mat.fill(M.air.index);
  for (let iy = 20; iy < 60; iy++) for (let ix = 20; ix < 60; ix++) { W.mat[iy * 120 + ix] = B.XTAL; W.reg[iy * 120 + ix] = 1; }
  W.specMax = 0.7; B.seed(9); B.run(W, { q: 0, E: 0.662, x: 0.01, y: 10, width: 0.5 }, 20000);
  const pk = B.peak(W, 1);
  console.log('662 keV into a 10 x 10 cm crystal: full-energy share', f(pk.mean, 3), '+-', f(pk.err, 2), ' hit share', f(W.hits[1] / W.nPrim, 3));
  check('most photons are fully absorbed', pk.mean > 0.75 && pk.mean < 0.99);
  let s = 0; for (let i = 0; i < B.NSPEC; i++) s += W.spec[B.NSPEC + i];
  check('spectrum counts equal the hits', s === W.hits[1]);
}
{
  // adding worlds
  const mk = sd => { const W = B.createWorld(80, 40, 0.25); fill(W, 'water', 5, 15); B.seed(sd); B.run(W, { q: 0, E: 6, x: 0.01, y: 5, width: 1 }, 5000); return W; };
  const A = mk(11), C = mk(12), n0 = A.nPrim, e0 = A.matE[M.water.index] + C.matE[M.water.index];
  B.addTallies(A, B.takeTallies(C));
  check('tallies add', A.nPrim === 2 * n0 && Math.abs(A.matE[M.water.index] - e0) < 1e-9 && A.nb === 20 && balanced(A));
}

// ---------- coherent (Rayleigh) scattering: scattering with no energy transfer (14 Dec 2026) ----------
console.log('\n--- coherent scattering ---');
{
  // (a) the engine's coherent mass coefficient of water at 30 keV against XCOM (element tables of validation/runs/2026-12-14/xcom, mixture rule)
  const xt = (await import('node:fs')).readFileSync(new URL('./validation/runs/2026-12-14/xcom/xcom_elements.txt', import.meta.url), 'utf8').split(/\r?\n/);
  const cohAt = (Z, E) => { let on = false; for (const l of xt) { const h = /^# Z (\d+) /.exec(l); if (h) { on = Number(h[1]) === Z; continue; } if (!on || l.startsWith('#') || !l.trim()) continue; const c = l.trim().split(/\s+/).map(Number); if (Math.abs(c[0] - E) < 1e-9) return c[1]; } return NaN; };
  const xcomWater = 0.111898 * cohAt(1, 0.03) + 0.888102 * cohAt(8, 0.03), engWater = M.water.muX(0.03) / M.water.rho * M.water.pRx(0.03);
  check('water coherent coefficient at 30 keV against XCOM (4.694e-2 cm2/g), 0.1 %', Math.abs(engWater / 4.694e-2 - 1) < 0.001 && Math.abs(engWater / xcomWater - 1) < 0.001, 'engine ' + f(engWater) + ', XCOM mixture ' + f(xcomWater) + ' cm2/g');
  // (b) a water whose every interaction is coherent books no kerma and no dose, and every photon leaves with its energy
  const m = M.water, keep = { pC: m.pC, pP: m.pP, pR: m.pR, pCx: m.pCx, pPx: m.pPx, pRx: m.pRx };
  m.pC = new Float64Array(m.pC.length); m.pP = new Float64Array(m.pP.length); m.pR = new Float64Array(m.pR.length).fill(1);
  m.pCx = () => 0; m.pPx = () => 0; m.pRx = () => 1;
  try {
    const n = 2000, E = 1, W = B.createWorld(40, 40, 0.5, { kerma: true }); W.mat.fill(m.index); B.seed(7); B.run(W, { q: 0, E, x: 0.001, y: 10, width: 4 }, n);
    const sum = a => Array.from(a).reduce((s, v) => s + v, 0), out = sum(W.esc);
    check('all-coherent water: no dose, no kerma', sum(W.edep) === 0 && sum(W.kerma) === 0, 'dose ' + sum(W.edep) + ', kerma ' + sum(W.kerma));
    check('all-coherent water: every photon leaves with its energy', Math.abs(out / (n * E) - 1) < 1e-9, 'escaped ' + f(out) + ' MeV of ' + n * E);
  } finally { Object.assign(m, keep); }
}

console.log(failures ? `\n${failures} CHECK(S) FAILED` : '\nall checks passed');
process.exit(failures ? 1 : 0);
