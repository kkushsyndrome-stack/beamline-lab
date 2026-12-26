// How a strip on the bench compares with a square field: benchmark BM-GEOM-001, discrepancy D-05.
//   node tools/strip_square.mjs check <seed>                       the patched engine against the engine as it is
//   node tools/strip_square.mjs patch                              only: does the patch still fit the engine? (no histories)
//   node tools/strip_square.mjs published                          the same comparison from published scatter data alone
//   node tools/strip_square.mjs <co60|fff6|mv6|fff10|mv10|mv15|mv18|e12> <histories> <seed>
//   node tools/strip_square.mjs mrl7 <histories> <seed>           the 1.5 T beam x7mrl: 7 MV without filter, source 133.5 cm from the
//                                                              surface, field along z; mrl0: the same without field, as a control
//   node tools/strip_square.mjs kv<keV> <histories> <seed>         photons of one energy: a strip of 0.443 of the diameter (the
//                                                              old rule of src/mods/kv.js) against the circle it stands for (D-21)
//   node tools/strip_square.mjs page:<keV | quality> <histories> <seed> [ssd<cm>]   the same with the kilovoltage page's own water
//                                                              table (no coherent scattering), its qualities (k50 to k250) and
//                                                              its factor of today; parallel beam, or from a point at that distance
// The engine transports in a slice that is uniform in z, but its directions are three-dimensional. Here its source is
// read and changed IN MEMORY (src/engine.js is not touched): each particle also carries z and each deposit is reported
// with its place. A pencil beam enters water 40 cm deep and 100 cm wide (200 cm for cobalt, no limit in z). Water that is uniform sideways
// makes the dose on the axis of a field equal to what the pencil leaves within the field's outline around it, so
//   strip of width w:  every deposit with |dy| < w/2          square of side s:  |dy| < s/2 and |dz| < s/2
// come from the same histories and the same physics. No random number is added: "check" shows that the patched engine
// gives the dose of the engine as it is, cell by cell, for the same seed.
// What "check" cannot see is an error in z itself. For that every run compares the strip measured across y (from the
// engine's own coordinate) with the strip measured across z: around the axis of a pencil beam both must be the same.
// "z0.9" after the seed shortens z by 10 % on purpose, to show that this comparison then fails.
// Two beams are scored: parallel (field size at the depth of the point, as for a tissue-air ratio), and from a point at
// 100 cm from the surface (field size on the surface): the offsets are divided by the magnification at the depth of the
// first interaction and the deposit by its square. With a magnetic field along z the two directions are not alike: the strip is then
// the one across y alone, as in the program. For electrons the depth of the deposit is used instead.
// Standard errors (after +-) are a jackknife over 20 batches. Nothing here is fitted.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import vm from 'node:vm';
import { src } from './files.mjs';
import { boot } from './dom.mjs';

const original = readFileSync(join(src, 'engine.js'), 'utf8').replace(/\r\n/g, '\n');

// ---------- the patch ----------
function patch(text) {
  // each piece must be found exactly n times between two marks: if the engine's text has changed, stop and say where
  const swap = (s, from, to, n = 1) => {
    const k = s.split(from).length - 1;
    if (k !== n) throw new Error('strip_square: the engine text no longer fits the patch (' + k + ' matches instead of ' + n + '): ' + from.trim().slice(0, 90));
    return s.split(from).join(to);
  };
  const between = (s, a, b, f) => {
    const i = s.indexOf(a), j = s.indexOf(b);
    if (i < 0 || j < i) throw new Error('strip_square: the engine text no longer fits the patch: ' + a.trim());
    return s.slice(0, i) + f(s.slice(i, j)) + s.slice(j);
  };
  let s = text;
  // tx, ty, tz: where the present deposit is; t1: depth of the first interaction; fr: place within a step (0 to 1)
  s = swap(s, '  const stack = [];', '  const stack = []; let TX = 0, TY = 0, TZ = 0, T1 = 0, FR = 0.5; const TAG = root.stripTag;');
  s = swap(s, 'kc: kc === undefined ? -1 : kc, wt: wgt });', 'kc: kc === undefined ? -1 : kc, wt: wgt, z: TZ });');
  s = swap(s, '      push(beam.q, E, x, y, ix, iy, u, v, w, true);', '      TZ = 0; T1 = 0; push(beam.q, E, x, y, ix, iy, u, v, w, true);');
  s = swap(s, '        wgt = p.wt;\n', '        wgt = p.wt; TX = p.x; TY = p.y; TZ = p.z;\n');
  s = swap(s, '  function deposit(W, cell, m, e, s) {\n', '  function deposit(W, cell, m, e, s) {\n    TAG(TX, TY, TZ, T1, e);\n');
  s = between(s, '  function photonHistory(W, p) {', '  function takeTallies(W) {', a => {
    // a photon's flight: z grows with the path, and the path follows from the way in x and y
    a = swap(a, '      const m = flyPhoton(W, p);\n', '      const xa = p.x, ya = p.y, m = flyPhoton(W, p);\n' +
      '      if (m >= 0) { const q = p.u * p.u + p.v * p.v; if (q > 1e-18) p.z += p.w * Math.sqrt(((p.x - xa) * (p.x - xa) + (p.y - ya) * (p.y - ya)) / q); TX = p.x; TY = p.y; TZ = p.z; }\n');
    return swap(a, 'p.first = false; }', 'p.first = false; T1 = p.x; }');
  });
  return between(s, '  function chargedHistory(W, p) {', '  function protonHistory(W, p) {', a => {
    a = swap(a, 'zc = 0, bn = 0, bu = 0;', 'zc = 0, bn = 0, bu = 0, zz = p.z;');
    // the loss along a step is put at one place in it; the places run through the step evenly (golden-section sequence)
    a = swap(a, '        deposit(W, cell, m, dEs, sp); E -= dEs;\n', '        FR += 0.6180339887498949; if (FR >= 1) FR -= 1;\n' +
      '        TX = x + FR * cu * g; TY = y + FR * cv * g; TZ = zz + FR * p.w * g; deposit(W, cell, m, dEs, sp); E -= dEs;\n');
    return swap(a, '      x = xn; y = yn; zc = t > 0', '      x = xn; y = yn; zz += p.w * g; TX = x; TY = y; TZ = zz; zc = t > 0');
  });
}
function load(text, tag) {
  const g = globalThis; g.stripTag = tag; delete g.BeamEngine;
  new Function(text)();
  const B = g.BeamEngine;
  if (!B) throw new Error('strip_square: the engine did not start');
  return B;
}

// ---------- the scene and the tables ----------
// The whole-cell check must put both edges of every tested strip on cell edges.
// In particular 0.7 cm means ±0.35 cm, which a 0.25 cm lattice rounds to ±0.25.
// Keep the check world fixed. Widen the cobalt phantom to reduce lateral escape
// bias in the strip symmetry test (validation/runs/2026-12-26/depth_holdout/wide).
const extentY = process.argv[2] === 'co60' ? 200 : 100;
const H = process.argv[2] === 'check' ? 0.05 : 0.25, NX = Math.round(40 / H), NY = Math.round(extentY / H), YC = extentY / 2, MRL = { mrl7: 1.5, mrl0: 0 }[process.argv[2]], SSD = MRL === undefined ? 100 : 133.5;    // MRL: tesla
const WS = [0.5, 0.7, 1, 2, 3, 5, 10, 20];       // strip widths, cm (the runs of 23 December 2026: from 1 cm)
const NW = 600;                                  // full widths in steps of 0.1 cm, to 60 cm
// depth rows: 80 of 0.1 cm (0 to 8 cm), then the bands 9 to 11, 14 to 16 and 19 to 21 cm
const NR = 83, rowOf = x => (x < 8 ? (x * 10) | 0 : x >= 9 && x < 11 ? 80 : x >= 14 && x < 16 ? 81 : x >= 19 && x < 21 ? 82 : -1);
const KEYS = ['circle', 'stripY', 'stripZ', 'square', 'rect40', 'stripD', 'squareD', 'circleD'], NP = 400;    // D: divergent beam; edge tables: 0.05 cm steps to 20 cm
const tables = () => { const t = {}; for (const k of KEYS) t[k] = new Float64Array(NR * NW); t.edge = new Float64Array(NP * (WS.length + 1)); return t; };
let T = tables();
const electron = process.argv[2] === 'e12', page = /^page:(k?\d+)$/.exec(process.argv[2] || ''), kv = /^kv(\d+)$/.exec(process.argv[2] || '') || page;
const near = /^ssd(\d+)$/.exec(process.argv[5] || ''), KSSD = near ? +near[1] : 1e9;      // kilovoltage: distance of the source
function tag(x, y, z, t1, e) {
  const r = rowOf(x); if (r < 0) return;
  const a = Math.abs(y - YC), b = Math.abs(z), m = a > b ? a : b, o = r * NW;
  let i = (20 * a) | 0, j = (20 * b) | 0, k = (20 * m) | 0;
  if (i < NW) { T.stripY[o + i] += e; if (b < 20) T.rect40[o + i] += 0.5 * e; }
  if (j < NW) { T.stripZ[o + j] += e; if (a < 20) T.rect40[o + j] += 0.5 * e; }
  if (k < NW) T.square[o + k] += e;
  if (kv) { k = (20 * Math.sqrt(a * a + b * b)) | 0; if (k < NW) T.circle[o + k] += e;
    const f = 1 + t1 / KSSD, q = 20 / f, w = e / (f * f);
    i = (q * a) | 0; j = (q * b) | 0; k = (q * Math.sqrt(a * a + b * b)) | 0;
    if (i < NW) T.stripD[o + i] += 0.5 * w;
    if (j < NW) T.stripD[o + j] += 0.5 * w;
    if (k < NW) T.circleD[o + k] += w;
    return;
  }
  if (r === 80) {                                // the field edge at 10 cm: across y inside |dz|, and across z inside |dy|
    const n = WS.length;
    if (i < NP) { let c = 0; while (c < n && b >= WS[c] / 2) c++; T.edge[i * (n + 1) + c] += 0.5 * e; }
    if (j < NP) { let c = 0; while (c < n && a >= WS[c] / 2) c++; T.edge[j * (n + 1) + c] += 0.5 * e; }
  }
  const f = 1 + (electron ? x : t1) / SSD, q = 20 / f, w = e / (f * f);
  i = (q * a) | 0; j = (q * b) | 0; k = (q * m) | 0;
  if (i < NW) T.stripD[o + i] += (MRL ? 1 : 0.5) * w;
  if (j < NW && !MRL) T.stripD[o + j] += 0.5 * w;
  if (k < NW) T.squareD[o + k] += w;
}
const KV = page ? boot({ mods: ['mods/a_beams.js', 'mods/kv.js'], quiet: true }).BL : null; let SPEC = null;
function scene(B, beamName) {
  const id = B.MATS.findIndex(m => m && m.key === 'water');
  if (id < 0) throw new Error('strip_square: no water in the engine');
  const W = B.createWorld(NX, NY, H); W.mat.fill(id);
  const beam = { q: 0, x: 1e-9, y: YC };
  if (beamName === 'e12') { beam.q = -1; beam.E = 12; }
  else if (page) {                                           // spectrum, water table and cut-off of the kilovoltage page itself
    KV.B = B; SPEC = page[1][0] === 'k' ? KV.kv.qBeam(page[1]).beam : KV.kv.mono(+page[1]);
    const job = KV.kv.mcJob({ spec: SPEC, diam: 2, ssd: 15, depth: 2, margin: 1 }), e = B.MATS[id];
    beam.lines = job.beam.lines; W.ecut = 1; e.mu = job.tab.mu; e.pC = job.tab.pC; e.pR = new Float64Array(e.pR.length);
  }
  else if (kv) { beam.E = +kv[1] / 1000; W.ecut = 1; }       // dose = kerma, as on the kilovoltage page
  else {
    const box = { BL: {} }; new Function('window', readFileSync(join(src, 'spectra.js'), 'utf8'))(box);
    // x7mrl: the spectrum src/mods/tps_calc.js (spectrumOf) gives it
    const S = MRL === undefined ? box.BL.SPECTRA[beamName] : { lines: box.BL.SPECTRA.fff6.lines.map(l => [l[0] * 7 / 6, l[1]]) };
    if (MRL) W.bz.fill(MRL);
    if (!S) throw new Error('strip_square: no spectrum ' + beamName);
    beam.lines = S.lines.map(l => [l[0], l[1], 0]);
  }
  return { W, beam };
}

// ---------- reading the tables ----------
const cumulate = t => { const c = new Float64Array(t.length); for (let r = 0; r < NR; r++) { let s = 0; for (let i = 0; i < NW; i++) { s += t[r * NW + i]; c[r * NW + i] = s; } } return c; };
// dose of a field of side w in a depth row, per cm of depth, the side read between the 0.1 cm steps
const cell = (c, r, w) => { const f = w * 10, i = Math.min(NW, Math.floor(f + 1e-9)), g = f - i, at = k => (k > 0 ? c[r * NW + k - 1] : 0); return at(i) + (g > 1e-9 && i < NW ? g * (at(i + 1) - at(i)) : 0); };
// mean over +-1 cm of depth (for a curve that falls by 5 % per cm this differs from the value at the centre by 0.04 %)
const at = (c, d, w) => { if (d !== 5) return cell(c, { 10: 80, 15: 81, 20: 82 }[d], w) / 2; let s = 0; for (let r = 40; r < 60; r++) s += cell(c, r, w); return s / 2; };
const curve = (c, w) => { const y = []; for (let r = 0; r < 80; r++) y.push(10 * cell(c, r, w)); return y; };
// the maximum: the highest mean over a window of depth; its place is found once, with all histories
const PEAK = { co60: 4, fff6: 8, mv6: 8, mrl7: 8, mrl0: 8, fff10: 10, mv10: 10, mv15: 12, mv18: 12, e12: 6 };
const peakAt = (y, n) => { let b = 0, v = -1; for (let i = 0; i + n <= y.length; i++) { let s = 0; for (let j = 0; j < n; j++) s += y[i + j]; if (s > v) { v = s; b = i; } } return b; };
const meanAt = (y, i, n) => { let s = 0; for (let j = 0; j < n; j++) s += y[i + j]; return s / n; };
// side of the square with a given dose at a depth
const sideFor = (c, d, dose) => { let lo = 0.1, hi = 60; if (at(c, d, hi) < dose) return NaN; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (at(c, d, m) < dose) lo = m; else hi = m; } return (lo + hi) / 2; };
const r50 = (y, peak) => { for (let i = 79; i > 0; i--) if (y[i - 1] >= peak / 2 && y[i] < peak / 2) return (i + 0.5 - (peak / 2 - y[i]) / (y[i - 1] - y[i])) / 10; return NaN; };
// 20 to 80 % width of the edge at 10 cm depth of a field of side w: the edge table summed over |dz| < w/2 (square) or
// all z (strip), spread over the field, with a Gaussian blur (sd, cm) for the source size
function penumbra(edge, n, w, blur) {
  const C = new Float64Array(NP + 1), m = WS.length + 1;
  for (let i = 0; i < NP; i++) { let s = 0; for (let c = 0; c < n; c++) s += edge[i * m + c]; C[i + 1] = C[i] + s / 2; }
  const F = t => { const a = Math.min(Math.abs(t) / 0.05, NP - 1e-9), i = a | 0, v = C[i] + (a - i) * (C[i + 1] - C[i]); return t < 0 ? -v : v; };
  const raw = y => F(y + w / 2) - F(y - w / 2), g = [];
  for (let k = 0; k < 81; k++) { const u = (k - 40) / 10; g.push([u * blur, Math.exp(-u * u / 2)]); }
  const tot = g.reduce((s, q) => s + q[1], 0), P = blur ? y => g.reduce((s, q) => s + q[1] * raw(y - q[0]), 0) / tot : raw, p0 = P(0);
  const find = l => { let lo = 0, hi = w / 2 + 6; for (let k = 0; k < 40; k++) { const q = (lo + hi) / 2; if (P(q) > l * p0) lo = q; else hi = q; } return (lo + hi) / 2; };
  return 10 * (find(0.2) - find(0.8));
}

// ---------- published values, read 23 December 2026, except Table 6.2 ----------
// IAEA handbook (Podgorsak 2005), Table 6.5, p. 186: tissue-air ratios of cobalt-60 for squares of 5, 10, 15, 20, 25 cm
const SQ = [5, 10, 15, 20, 25], TAR = { 5: [0.864, 0.921, 0.953, 0.974, 0.986], 10: [0.654, 0.731, 0.779, 0.809, 0.831], 20: [0.354, 0.418, 0.470, 0.509, 0.536] };
// the same book, Table 6.2, p. 182: depth dose of cobalt-60 at 10 cm depth, SSD 100 cm, squares of 5, 10, 15, 20 cm. Not judged.
// NOT read for this tool (the page could not be opened): 5 to 15 cm from the register (BM-CO60-001), 20 cm from a reviewer
const PDD10 = { 5: 53.3, 10: 58.7, 15: 61.6, 20: 63.3 };
// NCS report 12 (1998), doi 10.25030/ncs-012, Table 5.3, p. 62: phantom scatter factor at 10 cm depth, field size at that
// depth, against the quality index TPR20,10 (columns 0.60 to 0.80 in steps of 0.02)
const SP = { 5: [0.888, 0.902, 0.913, 0.923, 0.930, 0.937, 0.942, 0.946, 0.948, 0.950, 0.952],
  14: [1.053, 1.049, 1.044, 1.039, 1.035, 1.030, 1.027, 1.024, 1.021, 1.018, 1.017], 20: [1.097, 1.090, 1.084, 1.077, 1.070, 1.063, 1.056, 1.050, 1.043, 1.036, 1.030],
  26: [1.130, 1.122, 1.114, 1.105, 1.094, 1.086, 1.077, 1.068, 1.058, 1.049, 1.040] };
const spAt = (s, qi) => { const f = (qi - 0.60) / 0.02, i = Math.max(0, Math.min(9, Math.floor(f))); return SP[s][i] + (f - i) * (SP[s][i + 1] - SP[s][i]); };
// the same report, Table 8.3, p. 82: square with the scatter of a rectangle w x 40 cm at 10 cm depth (mean of four beams)
const EQ40 = { 2: 4.1, 4: 6.5, 6: 9.2, 10: 15.6, 20: 25.6 };
// the same report, eq. 8.7.1 and Table 8.4, p. 84: measured phantom scatter as a sum of Gaussian pencils, a1 a2 b2 a3 b3 b1.
// Summed over a square of side s the pencil a exp(-b r2) gives (a/b) erf(g s)2, over an endless strip (a/b) erf(g w), g = sqrt(b)/2
const PENCIL = { co60: [0.5380, 0.0180, 0.0600, 0.0026, 0.0070, 0.8092], mv6: [0.5519, 0.0150, 0.0650, 0.0013, 0.0050, 0.8614], mv10: [0.5694, 0.0140, 0.0700, 0.0009, 0.0045, 0.8792], mv25: [0.6991, 0.0180, 0.1200, 0.0006, 0.0060, 0.8819] };
const erf = x => { let s = 0; const n = 400, h = x / n; for (let i = 0; i <= n; i++) s += (i === 0 || i === n ? 1 : i % 2 ? 4 : 2) * Math.exp(-(i * h) * (i * h)); return 2 / Math.sqrt(Math.PI) * s * h / 3; };
const pencil = (b, w, l) => { const p = PENCIL[b], one = (a, q) => a / q * erf(Math.sqrt(q) * w / 2) * (l === Infinity ? 1 : erf(Math.sqrt(q) * l / 2)); return p[5] + p[0] * (one(p[1], p[2]) + one(p[3], p[4])); };
const pencilSide = (b, v) => { let lo = 0.1, hi = 80; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (pencil(b, m, m) < v) lo = m; else hi = m; } return (lo + hi) / 2; };

// ---------- the published pencils alone: no engine, no histories ----------
if (process.argv[2] === 'published') {
  console.log('phantom scatter at 10 cm depth from NCS report 12, eq. 8.7.1 and Table 8.4; field size at that depth; shares nothing with the engine');
  for (const b of Object.keys(PENCIL)) {
    console.log(b + ': dose at 10 cm, strip over square of the same w, minus 1, %: ' + WS.map(w => w + ' cm +' + (100 * (pencil(b, w, Infinity) / pencil(b, w, w) - 1)).toFixed(1)).join('; '));
    console.log(b + ': side of the square with the dose of the strip, over w: ' + WS.map(w => w + ' cm ' + (pencilSide(b, pencil(b, w, Infinity)) / w).toFixed(2)).join('; '));
  }
  console.log('The tables of the report cover square fields of 4 to 40 cm: 1 to 3 cm lie outside, and for 20 cm the endless strip is an extrapolation.');
  process.exit(0);
}

if (process.argv[2] === 'patch') {
  const B = load(patch(original), () => {});
  console.log('PASS the patch fits src/engine.js (sha256, LF, ' + createHash('sha256').update(original).digest('hex').slice(0, 16) + ') and the patched engine starts: ' + B.MATS.length + ' materials');
  process.exit(0);
}

// ---------- check: the patched engine is the same engine ----------
if (process.argv[2] === 'check') {
  const seed = +process.argv[3] || 1, n = 40000;
  for (const w of WS) if (Math.abs(w / (2 * H) - Math.round(w / (2 * H))) > 1e-9) throw new Error('Unaligned check width: ' + w);
  console.log('engine sha256 (LF) ' + createHash('sha256').update(original).digest('hex').slice(0, 16) + ', seed ' + seed + ', ' + n + ' histories per beam');
  let bad = 0;
  for (const name of ['co60', 'mv6', 'mv18', 'e12']) {
    const run = text => { T = tables(); const B = load(text, tag), s = scene(B, name); B.seed(seed); B.run(s.W, s.beam, name === 'e12' ? n / 8 : n); return { W: s.W, next: B.rand(), T }; };
    const A = run(original), P = run(patch(original));
    let differ = 0; for (let i = 0; i < A.W.edep.length; i++) if (A.W.edep[i] !== P.W.edep[i]) differ++;
    // the strip from the engine as it is (sums of whole cells) against the strip from the tags, +-1 cm about each depth;
    // a deposit exactly on a cell edge may be counted on either side of it, hence the limit of 0.1 %
    const c = cumulate(P.T.stripY); let worst = 0; const say = [];
    for (const d of [5, 10, 20]) for (const w of WS) {
      let s = 0; for (let iy = Math.round((YC - w / 2) / H); iy < Math.round((YC + w / 2) / H); iy++) for (let ix = (d - 1) / H; ix < (d + 1) / H; ix++) s += A.W.edep[iy * NX + ix];
      const t = 2 * at(c, d, w); if (s > 0) worst = Math.max(worst, Math.abs(t / s - 1));
      if (w === 5) say.push('at ' + d + ' cm ' + s.toFixed(3) + ' and ' + t.toFixed(3));
    }
    const ok = differ === 0 && A.next === P.next && worst < 1e-3; if (!ok) bad++;
    console.log((ok ? 'PASS ' : 'FAIL ') + name + ': ' + differ + ' of ' + A.W.edep.length + ' cells differ between the engine as it is and the patched engine; next random number ' + (A.next === P.next ? 'the same' : 'DIFFERENT') +
      '; 5 cm strip, MeV: ' + say.join(', ') + '; largest difference of any strip ' + worst.toExponential(1));
  }
  process.exit(bad ? 1 : 0);
}

// ---------- a run ----------
const name = process.argv[2], N = +process.argv[3], seed = +process.argv[4], NB = 20, wrong = /^z(0?\.\d+)$/.exec(process.argv[5] || ''), ZF = wrong ? +wrong[1] : 1;
if (!(PEAK[name] || kv) || !(N > 0) || !Number.isInteger(seed)) { console.log('node tools/strip_square.mjs patch | published | check <seed> | <co60|mv6|mv18|e12|kv60> <histories> <seed>'); process.exit(2); }
const t0 = process.cpuUsage(), B = load(patch(original), ZF === 1 ? tag : (x, y, z, t1, e) => tag(x, y, z * ZF, t1, e)), S = scene(B, name), per = Math.round(N / NB), batch = [];
B.seed(seed);
for (let b = 0; b < NB; b++) { T = tables(); B.run(S.W, S.beam, per); batch.push(T); }
const cpu = process.cpuUsage(t0), all = tables(), names = KEYS.concat('edge');
for (const b of batch) for (const k of names) for (let i = 0; i < all[k].length; i++) all[k][i] += b[k][i];
const view = t => { const v = { edge: t.edge }; for (const k of KEYS) v[k] = cumulate(t[k]); v.strip = MRL ? v.stripY : v.stripY.map((x, i) => (x + v.stripZ[i]) / 2); return v; };
const whole = view(all), left = batch.map(b => { const t = tables(); for (const k of names) for (let i = 0; i < t[k].length; i++) t[k][i] = all[k][i] - b[k][i]; return view(t); });
// a quantity and its standard error; "scale" for sums (all histories against all but one batch)
const est = f => { const v = f(whole), j = left.map(f), m = j.reduce((s, x) => s + x, 0) / NB; return [v, Math.sqrt((NB - 1) / NB * j.reduce((s, x) => s + (x - m) * (x - m), 0))]; };
const show = (q, n, plus) => (plus && q[0] >= 0 ? '+' : '') + q[0].toFixed(n) + ' +- ' + q[1].toFixed(n);
const say = (label, ws, f, n, plus) => console.log(label + ': ' + ws.map(w => w + ' cm ' + show(est(v => f(v, w)), n, plus)).join('; '));
console.log(name + ': ' + per * NB + ' histories, seed ' + seed + ', ' + ((cpu.user + cpu.system) / 1e6).toFixed(0) + ' s of CPU; engine sha256 (LF) ' + createHash('sha256').update(original).digest('hex').slice(0, 16));
if (wrong) console.log('DELIBERATE ERROR: z is multiplied by ' + ZF + '; this run must fail');
let failed = 0;
// the strip across y against the strip across z, at every width: within 3 standard errors (rule of 24 December 2026).
// floor: a difference too small to matter, for wide fields where both strips hold everything and the error is nearly zero
function symmetry(label, f, n, floor) {
  let bad = 0; const out = WS.map(w => { const q = est(v => f(v, w)), ok = Math.abs(q[0]) <= Math.max(3 * q[1], floor); if (!ok) bad++; return w + ' cm ' + show(q, n, true) + (ok ? '' : ' (OUT)'); });
  if (bad) failed++;
  console.log((bad ? 'FAIL ' : 'PASS ') + label + ': ' + out.join('; ') + ' (limit 3 standard errors' + (floor ? ' or ' + floor : '') + ')');
}
if (MRL) console.log('field of ' + MRL + ' T along z: strips are taken across y only, and the published factors below, all without field, are not judged');
else if (!electron) symmetry('symmetry, dose at 10 cm, strip across y over strip across z, minus 1, %', (v, w) => 100 * (at(v.stripY, 10, w) / at(v.stripZ, 10, w) - 1), 2, 0);

if (page) {
  // the diameter and the width are at the surface; depths: 0 to 0.2 cm, then +-0.5 cm about 1 to 5 cm
  const DS = [1, 1.5, 2, 3, 4, 5, 7, 10, 14, 20], mean = (c, a, b, w) => { let s = 0; for (let r = a; r < b; r++) s += cell(c, r, w); return 10 * s / (b - a); };
  const bands = [['surface', 0, 2], ['1 cm', 5, 15], ['2 cm', 15, 25], ['3 cm', 25, 35], ['4 cm', 35, 45], ['5 cm', 45, 55]], S1 = near ? 'stripD' : 'strip', C1 = near ? 'circleD' : 'circle';
  console.log('mean energy ' + KV.kv.meanEnergy(SPEC).toFixed(1) + ' keV; ' + (near ? 'source ' + KSSD + ' cm from the surface' : 'parallel beam'));
  for (const [t, a, b] of bands) say('width of the strip with the dose of the circle at ' + t + ', over D', DS, (v, d) => { const g = mean(v[C1], a, b, d); let lo = 0.1, hi = 60; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (mean(v[S1], a, b, m) < g) lo = m; else hi = m; } return (lo + hi) / 2 / d; }, 3);
  // the width whose largest error over all these depths is smallest (the error at one depth falls as that at another grows)
  const worstOf = (v, d, w) => Math.max(...bands.map(([, a, b]) => Math.abs(mean(v[S1], a, b, w) / mean(v[C1], a, b, d) - 1)));
  const even = (v, d) => { let lo = 0.15 * d, hi = 1.2 * d; for (let k = 0; k < 60; k++) { const p = lo + 0.382 * (hi - lo), q = hi - 0.382 * (hi - lo); if (worstOf(v, d, p) < worstOf(v, d, q)) hi = q; else lo = p; } return (lo + hi) / 2; };
  say('width of the strip with the smallest largest error at 0 to 5 cm, over D', DS, (v, d) => even(v, d) / d, 3);
  say('that largest error, %', DS, (v, d) => 100 * worstOf(v, d, even(v, d)), 1);
  const rules = [['0.443 D', d => 0.443 * d]]; if (KV.kv.stripWidth) rules.push(['the page\'s width', d => KV.kv.stripWidth(d, SPEC)]);
  for (const [name, W] of rules) {
    if (name !== '0.443 D') console.log('the page\'s width over D: ' + DS.map(d => d + ' cm ' + (W(d) / d).toFixed(3)).join('; '));
    let worst = [0, 0, 0, ''];
    for (const [t, a, b] of bands) {
      const f = (v, d) => 100 * (mean(v[S1], a, b, W(d)) / mean(v[C1], a, b, d) - 1);
      say('dose at ' + t + ', strip of ' + name + ' over circle, minus 1, %', DS, f, 1, true);
      for (const d of DS) if (d >= 2 && d <= 10) { const q = est(v => f(v, d)); if (Math.abs(q[0]) > Math.abs(worst[0])) worst = [q[0], q[1], d, t]; }
    }
    for (const [t, a, b] of bands.slice(2, 6)) if (t !== '3 cm' && t !== '4 cm') say('dose at ' + t + ' as % of the surface, strip of ' + name + ' minus circle, points', DS, (v, d) => 100 * (mean(v[S1], a, b, W(d)) / mean(v[S1], 0, 2, W(d)) - mean(v[C1], a, b, d) / mean(v[C1], 0, 2, d)), 1, true);
    const ok = Math.abs(worst[0]) <= 2; if (!ok && name !== '0.443 D') failed++;
    console.log((ok ? 'WITHIN' : 'OUTSIDE') + ' 2 %, strip of ' + name + ', 2 to 10 cm, 0 to 5 cm deep: largest ' + (worst[0] >= 0 ? '+' : '') + worst[0].toFixed(2) + ' +- ' + worst[1].toFixed(2) + ' % (' + worst[2] + ' cm, ' + worst[3] + ')');
  }
  process.exit(failed ? 1 : 0);
}
if (kv) {
  const DS = [1, 2, 3, 5, 10], mean = (c, a, b, w) => { let s = 0; for (let r = a; r < b; r++) s += cell(c, r, w); return 10 * s / (b - a); };
  // depth bands 0 to 0.2 cm (surface), 1.5 to 2.5 cm and 4 to 6 cm; the diameter is the full width of the circle
  const bands = [['surface', 0, 2], ['2 cm', 15, 25], ['5 cm', 40, 60]], K = 0.443;
  for (const [t, a, b] of bands) say('dose at ' + t + ', strip of 0.443 D over circle of diameter D, minus 1, %', DS, (v, d) => 100 * (mean(v.strip, a, b, K * d) / mean(v.circle, a, b, d) - 1), 1, true);
  for (const [t, a, b] of bands.slice(1)) say('dose at ' + t + ' as % of the surface, strip minus circle, points', DS, (v, d) => 100 * (mean(v.strip, a, b, K * d) / mean(v.strip, 0, 2, K * d) - mean(v.circle, a, b, d) / mean(v.circle, 0, 2, d)), 1, true);
  for (const [t, a, b] of bands) say('width of the strip with the dose of the circle at ' + t + ', over D', DS, (v, d) => { const g = mean(v.circle, a, b, d); let lo = 0.1, hi = 60; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (mean(v.strip, a, b, m) < g) lo = m; else hi = m; } return (lo + hi) / 2 / d; }, 3);
  process.exit(failed ? 1 : 0);
}
if (electron) {
  const n = PEAK.e12, place = {}; for (const k of ['strip', 'stripY', 'stripZ', 'square', 'stripD', 'squareD']) for (const w of WS) place[k + w] = peakAt(curve(whole[k], w), n);
  const R = (v, k, w) => { const y = curve(v[k], w); return r50(y, meanAt(y, place[k + w], n)); }, out = (v, k, w) => { const y = curve(v[k], w); return meanAt(y, place[k + w], n); };
  symmetry('symmetry, R50 of the strip across y minus R50 of the strip across z, cm', (v, w) => R(v, 'stripY', w) - R(v, 'stripZ', w), 3, 0.01);
  for (const [t, a, b] of [['parallel', 'strip', 'square'], ['SSD 100', 'stripD', 'squareD']]) {
    say('R50 strip, cm, ' + t, WS, (v, w) => R(v, a, w), 2); say('R50 square, cm, ' + t, WS, (v, w) => R(v, b, w), 2);
    say('R50 strip minus square, cm, ' + t, WS, (v, w) => R(v, a, w) - R(v, b, w), 2, true);
    say('maximum dose strip over square, minus 1, %, ' + t, WS, (v, w) => 100 * (out(v, a, w) / out(v, b, w) - 1), 1, true);
    say('maximum dose square over 10 x 10, ' + t, WS, (v, w) => out(v, b, w) / out(v, b, 10), 3);
  }
  console.log('R50 of the strip and of the square of 2 w, cm, SSD 100: ' + WS.filter(w => w < 5).map(w => w + ' cm ' + show(est(v => R(v, 'stripD', w)), 2) + ' and ' + show(est(v => r50(curve(v.squareD, 2 * w), meanAt(curve(v.squareD, 2 * w), peakAt(curve(whole.squareD, 2 * w), n), n))), 2)).join('; '));
  process.exit(failed ? 1 : 0);
}

// 1. squares against published field-size dependence (parallel beam, field size at the depth of the point)
const judge = (label, calc, ref, lim) => { const d = 100 * (calc[0] / ref - 1), ok = Math.abs(d) <= lim; if (!ok && !MRL) failed++; console.log((MRL ? 'not judged: ' : ok ? 'PASS ' : 'FAIL ') + label + ' ' + calc[0].toFixed(3) + ' +- ' + calc[1].toFixed(3) + ' against ' + ref.toFixed(3) + ' (' + (d >= 0 ? '+' : '') + d.toFixed(1) + ' %, limit ' + lim + ' %)'); };
if (name === 'co60') for (const d of [5, 10, 20]) for (const s of [5, 15, 20, 25]) judge('TAR ratio at ' + d + ' cm, square ' + s + ' cm over 10 cm:', est(v => at(v.square, d, s) / at(v.square, d, 10)), TAR[d][SQ.indexOf(s)] / TAR[d][1], 2);
const qi = est(v => at(v.square, 20, 10) / at(v.square, 10, 10));
console.log('quality index TPR20,10 (10 x 10 cm at the depth of the point): ' + show(qi, 3) + (name === 'co60' ? '; Table 6.5 gives ' + (TAR[20][1] / TAR[10][1]).toFixed(3) + ' (not judged, D-10)' : ''));
console.log('the same ratio for a strip 5 cm wide, minus that of 10 x 10 cm: ' + show(est(v => at(v.strip, 20, 5) / at(v.strip, 10, 5) - at(v.square, 20, 10) / at(v.square, 10, 10)), 3, true));
if (name !== 'co60') for (const s of [5, 14, 20, 26]) judge('phantom scatter factor at 10 cm, square ' + s + ' cm:', est(v => at(v.square, 10, s) / at(v.square, 10, 10)), spAt(s, qi[0]), 2);
for (const w of MRL ? [] : Object.keys(EQ40).map(Number)) {
  const q = est(v => sideFor(v.square, 10, at(v.rect40, 10, w)));
  if (w === 2) console.log('square with the 10 cm dose of a rectangle 2 x 40 cm: ' + show(q, 2) + ' cm; published mean of four beams ' + EQ40[w] + ' cm (outside the rule: no electron equilibrium)');
  else judge('square with the 10 cm dose of a rectangle ' + w + ' x 40 cm:', q, EQ40[w], 10);
}

// 2. strip against square
for (const d of [5, 10, 20]) say('side of the square with the dose of the strip at ' + d + ' cm, over w', WS, (v, w) => sideFor(v.square, d, at(v.strip, d, w)) / w, 2);
for (const b of name === 'co60' ? ['co60'] : name === 'mv6' ? ['mv6'] : ['mv10', 'mv25'])
  console.log('the same at 10 cm from the published scatter pencils (' + b + '): ' + WS.map(w => w + ' cm ' + (pencilSide(b, pencil(b, w, Infinity)) / w).toFixed(2)).join('; '));
say('dose at 10 cm, strip over square of the same w, minus 1, %', WS, (v, w) => 100 * (at(v.stripD, 10, w) / at(v.squareD, 10, w) - 1), 1, true);
say('relative output at 10 cm, square over 10 x 10', WS, (v, w) => at(v.squareD, 10, w) / at(v.squareD, 10, 10), 3);
say('relative output at 10 cm, strip over 10 x 10', WS, (v, w) => at(v.stripD, 10, w) / at(v.squareD, 10, 10), 3);
const n = PEAK[name], place = {}, pdd = (v, k, w, d) => { const y = curve(v[k], w), key = k + w; if (!(key in place)) place[key] = peakAt(curve(whole[k], w), n); return 100 * at(v[k], d, w) / meanAt(y, place[key], n); };
for (const d of [5, 10, 20]) { say('depth dose at ' + d + ' cm, SSD ' + SSD + ', strip, %', WS, (v, w) => pdd(v, 'stripD', w, d), 1); say('depth dose at ' + d + ' cm, SSD ' + SSD + ', square, %', WS, (v, w) => pdd(v, 'squareD', w, d), 1); say('depth dose at ' + d + ' cm, strip minus square, points', WS, (v, w) => pdd(v, 'stripD', w, d) - pdd(v, 'squareD', w, d), 1, true); }
if (name === 'co60') console.log('NOT JUDGED (D-10): depth dose at 10 cm, SSD 100, %, against Table 6.2: ' + Object.keys(PDD10).map(s => s + ' x ' + s + ' cm ' + show(est(v => pdd(v, 'squareD', +s, 10)), 1) + ' against ' + PDD10[s]).join('; '));
say('depth dose at 10 cm, strip minus square of 2 w, points', WS, (v, w) => pdd(v, 'stripD', w, 10) - pdd(v, 'squareD', 2 * w, 10), 1, true);
for (const d of [5, 10, 20]) say('dose at ' + d + ' cm, square of 2 w over strip, minus 1, %', WS, (v, w) => 100 * (at(v.squareD, d, 2 * w) / at(v.stripD, d, w) - 1), 1, true);
if (!MRL) for (const b of [0, 0.3]) { const t = 'penumbra 20 to 80 % at 10 cm, mm, ' + (b ? 'source blur 3 mm' : 'point source'); say(t + ', strip', WS, (v, w) => penumbra(v.edge, WS.length + 1, w, b), 1); say(t + ', square', WS, (v, w) => penumbra(v.edge, WS.indexOf(w) + 1, w, b), 1); say(t + ', strip minus square', WS, (v, w) => penumbra(v.edge, WS.length + 1, w, b) - penumbra(v.edge, WS.indexOf(w) + 1, w, b), 2, true); }

// 3. the rule of the program (BL.beams.strip in src/mods/a_beams.js, D-21) against these strips: before (a square of 2 w)
// and after. Dose from a source at 100 cm from the surface (x7mrl: 133.5 cm), field size on the surface, no head scatter and no source size.
// Limits, set before the runs: 0.5 % at 10 cm depth for 1 to 20 cm (0.5 and 0.7 cm the same), 2.5 % at 5 and 20 cm for 2 to 20 cm
const WC = MRL === undefined ? [0.5, 0.7, 1, 1.5, 2, 3, 4, 5, 7, 10, 15, 20, 30, 40] : [0.5, 0.6, 0.7, 0.85, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5, 7, 10, 15, 20, 30, 40], SC = [0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.12, 1.25, 1.4, 1.6, 1.8, 2, 2.24, 2.5, 2.8, 3.15, 3.55, 4, 4.5, 5, 5.6, 6.3, 7.1, 8, 9, 10, 11.2, 12.5, 14, 16, 18, 20, 22.4, 25, 28, 31.5, 35, 40];
say('side of the square with the dose of the strip at 10 cm, more widths, over w', WC.filter(w => !WS.includes(w)), (v, w) => sideFor(v.square, 10, at(v.strip, 10, w)) / w, 2);
for (const d of [5, 10, 20]) {
  console.log('dose at ' + d + ' cm over that of 10 x 10 cm at that depth, SSD ' + SSD + ', squares: ' + SC.map(s => s + ' cm ' + (at(whole.squareD, d, s) / at(whole.squareD, d, 10)).toFixed(4)).join('; '));
  console.log('dose at ' + d + ' cm over that of 10 x 10 cm at that depth, SSD ' + SSD + ', strips: ' + WC.map(w => w + ' cm ' + (at(whole.stripD, d, w) / at(whole.squareD, d, 10)).toFixed(4)).join('; '));
}
const BM = { REFS: {}, addRefs() {} }; vm.runInNewContext(readFileSync(join(src, 'mods', 'a_beams.js'), 'utf8'), { window: { BL: BM }, Math, console });
const beamOf = MRL === undefined ? BM.beams.list().find(m => m.spectrum === name) : BM.beams.get('x7mrl'), RULE = BM.beams.strip, rulesMV = [['2 w', w => 2 * w]];
// The rule holds for widths at the depth of the point. Here widths are given on the surface, so they are taken to 10 cm depth
// and back; without that step it is printed for comparison. eqSquare in src/mods/tps_calc.js does the same for widths given at the
// isocentre: there the step is (SSD + 10) / SAD. That one was used here until 24 December 2026, wrong only for x7mrl (1.000 for 1.075)
const M10 = (SSD + 10) / SSD;
if (RULE) {
  const q = beamOf.quality.tpr2010; rulesMV.push(MRL === undefined ? ['the rule for the width on the surface', w => RULE.side(w, q)] : ['the row of 10 MV without filter, used before', w => RULE.side(w * M10, q) / M10], ['the program\'s rule', w => RULE.side(w * M10, q, MRL) / M10]);
  console.log('the program\'s rule for ' + beamOf.id + ' (TPR20,10 ' + q.toFixed(3) + '), side over w: ' + WC.map(w => w + ' cm ' + (RULE.side(w * M10, q, MRL) / M10 / w).toFixed(3)).join('; '));
}
for (const [t, side] of rulesMV) for (const d of [5, 10, 20]) {
  const f = (v, w) => 100 * (at(v.squareD, d, side(w)) / at(v.stripD, d, w) - 1), lim = d === 10 ? 0.5 : 2.5, from = d === 10 ? 0 : 2; let bad = 0;
  const out = WC.map(w => { const q = est(v => f(v, w)), ok = w < from || Math.abs(q[0]) <= lim; if (!ok) bad++; return w + ' cm ' + show(q, 2, true) + (ok ? '' : ' (OUT)'); });
  if (bad && t === 'the program\'s rule') failed++;
  console.log((bad ? 'OUTSIDE ' : 'WITHIN ') + lim + ' %: dose at ' + d + ' cm, square by ' + t + ' over strip, minus 1, %: ' + out.join('; '));
}
console.log(failed ? 'FAILED ' + failed + ' comparison(s)' : 'ALL COMPARISONS PASSED');
process.exit(failed ? 1 : 0);
