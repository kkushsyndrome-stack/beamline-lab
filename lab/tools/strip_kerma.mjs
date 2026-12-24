// A second calculation of the strip against the square (D-05), to set beside tools/strip_square.mjs: a photon Monte Carlo in
// three dimensions written separately from the program. It shares no code with it: own random numbers, own Klein-Nishina
// sampling (plain rejection), own transport without a grid, own scoring. Data: NIST attenuation and energy-absorption
// coefficients of water, typed from the NIST page; the 6 and 18 MV line lists are the program's (data only). The engine
// uses the same NIST coefficients, so the comparison tests the photon transport and the scoring, not the attenuation data.
// Electrons are not followed: dose = collision kerma, so it can only be compared where lost electrons do not matter
// (cobalt-60 from 2 cm, 6 MV from 3 cm). Coherent scattering is left out. In the lines "k" is the side of the square with
// the dose of the strip, over the width of the strip.
//   node tools/strip_kerma.mjs <co60|mv6|mv18> <photons> <seed> [single]        single: only the first scatter is scored
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { src } from './files.mjs';
const N = [[0.01,5.329,4.944],[0.015,1.673,1.374],[0.02,0.8096,0.5503],[0.03,0.3756,0.1557],[0.04,0.2683,0.06947],[0.05,0.2269,0.04223],[0.06,0.2059,0.0319],[0.08,0.1837,0.02597],[0.1,0.1707,0.02546],[0.15,0.1505,0.02764],[0.2,0.137,0.02967],[0.3,0.1186,0.03192],[0.4,0.1061,0.03279],[0.5,0.09687,0.03299],[0.6,0.08956,0.03284],[0.8,0.07865,0.03206],[1,0.07072,0.03103],[1.25,0.06323,0.02965],[1.5,0.05754,0.02833],[2,0.04942,0.02608],[3,0.03969,0.02281],[4,0.03403,0.02066],[5,0.03031,0.01915],[6,0.0277,0.01806],[8,0.02429,0.01658],[10,0.02219,0.01566],[15,0.01941,0.01441],[20,0.01813,0.01382]];
const [, , spec, nArg, sArg, mode] = process.argv, NPH = +nArg, NB = 20;
let a = (+sArg * 2654435761) >>> 0 || 1, b = 362436069, c = 521288629, d = 88675123;            // xorshift128
const rnd = () => { const t = a ^ (a << 11); a = b; b = c; c = d; d = (d ^ (d >>> 19) ^ t ^ (t >>> 8)) >>> 0; return (d + 0.5) / 4294967296; };
for (let i = 0; i < 50; i++) rnd();
const ME = 0.51099895, NE = 3.3428e23, RE2 = 7.9407877e-26;                                  // electrons per gram of water, r_e^2 in cm2
const loglog = (col, E) => { let i = 0; while (i < N.length - 2 && E > N[i + 1][0]) i++; const f = Math.log(E / N[i][0]) / Math.log(N[i + 1][0] / N[i][0]); return N[i][col] * Math.pow(N[i + 1][col] / N[i][col], f); };
const kn = E => { const k = E / ME, l = Math.log(1 + 2 * k), q = 1 + 2 * k; return 2 * Math.PI * RE2 * NE * ((1 + k) / (k * k) * (2 * (1 + k) / q - l / k) + l / (2 * k) - (1 + 3 * k) / (q * q)); };
const knTr = E => { const k = E / ME, n = 400; let s = 0; for (let i = 0; i <= n; i++) { const c = -1 + 2 * i / n, e = 1 / (1 + k * (1 - c)), y = Math.PI * RE2 * e * e * (e + 1 / e - 1 + c * c) * (1 - e); s += y * (i === 0 || i === n ? 1 : i % 2 ? 4 : 2); } return NE * s * (2 / n) / 3; };
// tables on a fine grid of energy: Compton, photoelectric, pair (per cm of water)
const NG = 2000, L0 = Math.log(0.01), L1 = Math.log(20), dL = (L1 - L0) / NG, C = new Float64Array(NG + 1), PE = new Float64Array(NG + 1), PP = new Float64Array(NG + 1);
for (let i = 0; i <= NG; i++) { const E = Math.exp(L0 + i * dL); C[i] = kn(E); PE[i] = E < 0.3 ? Math.max(0, loglog(2, E) - knTr(E)) : 0; PP[i] = E > 1.022 ? Math.max(0, loglog(1, E) - C[i]) : 0; }
const DS = [[4, 6], [9, 11], [19, 21]], NW = 1200, T = () => DS.map(() => ({ y: new Float64Array(NW), z: new Float64Array(NW), m: new Float64Array(NW) }));
let cur; const score = (x, y, z, e) => { for (let r = 0; r < 3; r++) if (x >= DS[r][0] && x < DS[r][1]) { const p = Math.abs(y), q = Math.abs(z), i = (20 * p) | 0, j = (20 * q) | 0, k = (20 * (p > q ? p : q)) | 0; if (i < NW) cur[r].y[i] += e; if (j < NW) cur[r].z[j] += e; if (k < NW) cur[r].m[k] += e; } };
let lines;
if (spec === 'co60') lines = [[1.173, 1], [1.332, 1]];
else { const box = { BL: {} }; new Function('window', readFileSync(join(src, 'spectra.js'), 'utf8'))(box); lines = box.BL.SPECTRA[spec].lines; }
const cum = []; { let s = 0; for (const l of lines) { s += l[1]; cum.push(s); } }
function photon(E, x, y, z, u, v, w, order) {
  for (;;) {
    if (E < 0.01) { score(x, y, z, E); return; }
    const g = (Math.log(E) - L0) / dL, i = Math.min(NG - 1, g | 0), f = g - i, s = C[i] + f * (C[i + 1] - C[i]), p = PE[i] + f * (PE[i + 1] - PE[i]), pr = PP[i] + f * (PP[i + 1] - PP[i]), mu = s + p + pr, t = -Math.log(rnd()) / mu;
    x += u * t; y += v * t; z += w * t; if (x < 0 || x > 40) return;
    const r = rnd() * mu;
    if (r < p) { score(x, y, z, E); return; }
    if (r < p + pr) { score(x, y, z, E - 2 * ME); const ct = 2 * rnd() - 1, st = Math.sqrt(1 - ct * ct), ph = 2 * Math.PI * rnd(), a1 = st * Math.cos(ph), b1 = st * Math.sin(ph); photon(ME, x, y, z, ct, a1, b1, order + 1); photon(ME, x, y, z, -ct, -a1, -b1, order + 1); return; }
    // Klein-Nishina by plain rejection in the energy share
    const k = E / ME, e0 = 1 / (1 + 2 * k), top = e0 + 1 / e0; let e, ct;
    do { e = e0 + (1 - e0) * rnd(); ct = 1 - (1 / e - 1) / k; } while (rnd() * top > e + 1 / e - 1 + ct * ct);
    if (mode !== 'single' || order < 2) score(x, y, z, E * (1 - e));
    if (mode === 'single' && order >= 1) return;
    E *= e; order++;
    const st = Math.sqrt(Math.max(0, 1 - ct * ct)), ph = 2 * Math.PI * rnd(), cp = Math.cos(ph), sp = Math.sin(ph);
    // rotate with a basis built from the smallest component (not the program's formula)
    let ax, ay, az; if (Math.abs(u) < 0.6) { ax = 0; ay = w; az = -v; } else { ax = -w; ay = 0; az = u; } const n = Math.hypot(ax, ay, az); ax /= n; ay /= n; az /= n;
    const bx = v * az - w * ay, by = w * ax - u * az, bz = u * ay - v * ax;
    const nu = ct * u + st * (cp * ax + sp * bx), nv = ct * v + st * (cp * ay + sp * by), nw = ct * w + st * (cp * az + sp * bz), h = Math.hypot(nu, nv, nw); u = nu / h; v = nv / h; w = nw / h;
  }
}
const t0 = process.cpuUsage(), B = [];
for (let q = 0; q < NB; q++) { cur = T(); for (let i = 0; i < NPH / NB; i++) { const r = rnd() * cum[cum.length - 1]; let j = 0; while (cum[j] < r) j++; photon(lines[j][0], 0, 0, 0, 1, 0, 0, 0); } B.push(cur); }
const sum = L => { const o = T(); for (const b of L) for (let r = 0; r < 3; r++) for (const k of ['y', 'z', 'm']) for (let i = 0; i < NW; i++) o[r][k][i] += b[r][k][i]; for (let r = 0; r < 3; r++) for (const k of ['y', 'z', 'm']) { let s = 0; for (let i = 0; i < NW; i++) { s += o[r][k][i]; o[r][k][i] = s; } } return o; };
const all = sum(B), left = B.map((_, i) => sum(B.filter((_, j) => j !== i))), at = (t, w) => { const g = 10 * w, i = Math.floor(g + 1e-9), f = g - i, v = n => (n > 0 ? t[Math.min(NW, n) - 1] : 0); return v(i) + f * (v(i + 1) - v(i)); };
const est = f => { const v = f(all), j = left.map(f), m = j.reduce((s, x) => s + x, 0) / NB; return v.toFixed(3) + '(' + Math.sqrt((NB - 1) / NB * j.reduce((s, x) => s + (x - m) ** 2, 0)).toFixed(3) + ')'; };
const strip = (o, r, w) => (at(o[r].y, w) + at(o[r].z, w)) / 2, side = (o, r, v) => { let lo = 0.1, hi = 119; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (at(o[r].m, m) < v) lo = m; else hi = m; } return (lo + hi) / 2; };
const cpu = process.cpuUsage(t0); console.log(spec + ' kerma only' + (mode ? ', ' + mode : '') + ': ' + NPH + ' photons, seed ' + sArg + ', ' + ((cpu.user + cpu.system) / 1e6).toFixed(0) + ' s CPU; mean over +-1 cm of depth; standard error in brackets');
for (let r = 0; r < 3; r++) { const d = (DS[r][0] + DS[r][1]) / 2; console.log('depth ' + d + ': square over 10 x 10: ' + [5, 14, 15, 20, 25, 26].map(s => s + ' ' + est(o => at(o[r].m, s) / at(o[r].m, 10))).join('  ')); console.log('depth ' + d + ': k: ' + [1, 2, 3, 5, 10, 20].map(w => w + ' ' + est(o => side(o, r, strip(o, r, w)) / w)).join('  ')); console.log('depth ' + d + ': strip/square-1, %: ' + [1, 2, 3, 5, 10, 20].map(w => w + ' ' + est(o => 100 * (strip(o, r, w) / at(o[r].m, w) - 1))).join('  ')); }
console.log('TPR20,10 (10 x 10): ' + est(o => at(o[2].m, 10) / at(o[1].m, 10)));
