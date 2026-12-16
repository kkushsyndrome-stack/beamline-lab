// D-16: which element draw samples sum_Z n_Z KN S_Z exactly? Water at 30 keV, three samplers against direct integration.
//  A: element by bound incoherent share q_Z = n_Z I_Z / sum n I (as in the engine's incCum), redrawn on every rejection (engine code at e33f21e)
//  B: element by q_Z drawn once, Klein-Nishina resampled until S_Z/Z accepts (fixed-element loop)
//  C: element by electron share n_Z Z / N_e, redrawn on every rejection
//  E: the engine's own incohElement (once) and incohKeep, as used since the fix (same as B)
// Run from lab/: node validation/runs/2026-12-16/d16/element_draw_check.mjs
const { boot } = await import('../../../../tools/dom.mjs');
boot({ mods: [], content: [], quiet: true });
const e = globalThis.BeamEngine, w = e.MATS.find(m => m.key === 'water'), E = 0.03, k = E / 0.51099895, HC = 0.0123984198;
const Zs = [1, 8], wt = [0.111894, 0.888106], ZA = { 1: 0.99212, 8: 0.50002 };
if (w.incN !== 2) throw new Error('water elements');
const SZ = (j, c) => { const x = E / HC * Math.sqrt(0.5 * (1 - c)); return 1 - Math.pow(1 + x * x / (w.incB[j] ** 2), -w.incP[j]); }; // S_Z/Z
const KN = c => { const P = 1 / (1 + k * (1 - c)); return P * P * (P + 1 / P - (1 - c * c)); };
// direct integration: target density f(c) = sum_Z n_Z Z * KN(c) * S_Z(c)/Z ; n_Z Z (electrons per gram) = w_Z * (Z/A)_Z
const ne = Zs.map((Z, j) => wt[j] * ZA[Z]), M = 200000, NB = 20, tgt = new Float64Array(NB), I = [0, 0];
for (let i = 0; i < M; i++) { const c = -1 + 2 * (i + 0.5) / M, b = Math.min(NB - 1, Math.floor((c + 1) / 2 * NB)); for (let j = 0; j < 2; j++) { const v = ne[j] * KN(c) * SZ(j, c); tgt[b] += v; I[j] += v; } }
const tsum = tgt.reduce((a, b) => a + b, 0), shareTrue = I[0] / (I[0] + I[1]);
// engine's q share at 30 keV (interpolated between grid points, as incohAccept does)
const gx = e.gi(E), g0 = gx | 0, f = gx - g0, q0 = (1 - f) * w.incCum[g0] + f * w.incCum[g0 + 1], eShare0 = ne[0] / (ne[0] + ne[1]);
e.seed(12345); const u = e.rand;
const knSample = () => { const emin = 1 / (1 + 2 * k), fmax = 1 / emin + emin; for (;;) { const eps = emin + (1 - emin) * u(), c = 1 - (1 / eps - 1) / k; if (u() * fmax <= 1 / eps + eps - (1 - c * c)) return c; } };
function run(mode, n) {
  const h = new Float64Array(NB); let nH = 0;
  for (let i = 0; i < n; i++) {
    let j = mode === 'B' ? (u() < q0 ? 0 : 1) : mode === 'E' ? e.incohElement(w, E, u) : -1, c;
    for (;;) { c = knSample(); if (mode === 'E') { if (e.incohKeep(w, j, E, c, u)) break; continue; } if (mode === 'A') j = u() < q0 ? 0 : 1; if (mode === 'C') j = u() < eShare0 ? 0 : 1; if (u() < SZ(j, c)) break; }
    h[Math.min(NB - 1, Math.floor((c + 1) / 2 * NB))]++; if (j === 0) nH++;
  }
  return { h, share: nH / n };
}
const n = 4000000, lines = [];
const out = t => { lines.push(t); console.log(t); };
out('# element_draw_check.mjs  water, 30 keV, ' + n + ' samples each; direct integration of sum n_Z KN S_Z');
out('hydrogen share of incoherent events: true n_H I_H / sum n I = ' + shareTrue.toFixed(4) + '; engine q_H = ' + q0.toFixed(4) + '; electron share = ' + eShare0.toFixed(4));
const res = {}; for (const m of ['A', 'B', 'C', 'E']) res[m] = run(m, n);
for (const m of ['A', 'B', 'C', 'E']) {
  const r = res[m]; let chi = 0; for (let b = 0; b < NB; b++) { const ex = n * tgt[b] / tsum; chi += (r.h[b] - ex) ** 2 / Math.max(ex, 1); }
  let mc = 0, mt = 0; for (let b = 0; b < NB; b++) { const cb = -1 + (b + 0.5) * 2 / NB; mc += cb * r.h[b] / n; mt += cb * tgt[b] / tsum; }
  out(m + ': hydrogen share ' + r.share.toFixed(4) + ' (s.d. ' + Math.sqrt(r.share * (1 - r.share) / n).toFixed(4) + ')  chi2 of cos histogram against the target ' + chi.toFixed(1) + ' on ' + NB + ' bins  mean cos ' + mc.toFixed(5) + ' (target ' + mt.toFixed(5) + ')');
}
const { writeFileSync } = await import('node:fs'); writeFileSync(new URL('./element_draw_check.txt', import.meta.url), lines.join('\n') + '\n');
process.exit(0);
