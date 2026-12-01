// Fits the scatter-to-primary ratio SPR(d, s) = a d s / (w s + d) to the engine runs made by tools/bm_scatter.mjs
// (strip of width W taken as a square of side 2W), beam by beam, and prints a, w and the primary attenuation.
//   node tools/bm_fit_scatter.mjs
import { readFileSync, readdirSync } from 'node:fs';
const dir = new URL('./bm_out/', import.meta.url), runs = {};
for (const f of readdirSync(dir).filter(x => x.startsWith('sc_') && x.endsWith('.json'))) {
  const t = readFileSync(new URL(f, dir), 'utf8').trim(); if (!t) continue;
  const o = JSON.parse(t); (runs[o.key] = runs[o.key] || {})[o.width] = o;
}
const DM = { co60: 0.5, mv6: 1.5, fff6: 1.5, mv10: 2.5, fff10: 2.3, mv15: 3, mv18: 3.5 };
const bin = (dose, d) => { const i0 = Math.round((d - 0.5) / 0.25), i1 = Math.round((d + 0.5) / 0.25); let s = 0; for (let i = i0; i < i1; i++) s += dose[i]; return s / (i1 - i0); };
const out = {};
for (const key of Object.keys(runs)) {
  const R = runs[key], ws = Object.keys(R).map(Number).sort((a, b) => a - b);
  if (!R[5]) continue;
  const d0 = Math.max(4, 2 * DM[key] + 1), depths = []; for (let d = d0; d <= 34; d += 1) depths.push(d);
  const use = ws.filter(w => w !== 5 && w >= 2.5), pts = [];
  for (const w of use) for (const d of depths) pts.push([d, w, bin(R[w].dose, d) / bin(R[5].dose, d)]);
  const spr = (a, w, d, s) => a * d * s / (w * s + d), mag = d => (100 + d) / 100;
  const cost = (a, w) => { let c = 0; for (const [d, W, r] of pts) { const m = (1 + spr(a, w, d, 2 * W * mag(d))) / (1 + spr(a, w, d, 10 * mag(d))); c += (Math.log(m / r)) ** 2; } return c / pts.length; };
  let best = [0, 0, 1e9];
  for (let a = 0.004; a < 0.12; a *= 1.03) for (let w = 0.05; w < 4; w *= 1.04) { const c = cost(a, w); if (c < best[2]) best = [a, w, c]; }
  const [a, w] = best;
  // primary: the 5 cm strip with its scatter taken off and the inverse square law removed
  const xs = [], ys = []; for (const d of depths) { xs.push(d); ys.push(Math.log(bin(R[5].dose, d) * mag(d) ** 2 / (1 + spr(a, w, d, 10 * mag(d))))); }
  const n = xs.length, mx = xs.reduce((p, c) => p + c, 0) / n, my = ys.reduce((p, c) => p + c, 0) / n;
  let sxy = 0, sxx = 0; for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; }
  const mu = -sxy / sxx;
  const small = R[1] ? [5, 10, 20].map(d => (bin(R[1].dose, d) / bin(R[5].dose, d)).toFixed(3) + ' (model ' + ((1 + spr(a, w, d, 2 * mag(d))) / (1 + spr(a, w, d, 10 * mag(d)))).toFixed(3) + ')').join(', ') : '';
  out[key] = { a: +a.toFixed(5), w: +w.toFixed(3), rms: +Math.sqrt(best[2]).toFixed(4), mu: +mu.toFixed(5), widths: use };
  console.log(key.padEnd(6), 'a', a.toFixed(4), 'w', w.toFixed(3), 'rms', (100 * Math.sqrt(best[2])).toFixed(2) + '%', 'mu', mu.toFixed(4), '| SPR(10,10)', spr(a, w, 10, 10).toFixed(3), 'SPR(10,40)', spr(a, w, 10, 40).toFixed(3), 'SPR(20,10)', spr(a, w, 20, 10).toFixed(3), '| 1 cm strip / 5 cm strip at 5, 10, 20 cm:', small);
  for (const W of use) console.log('    width', W, [5, 10, 15, 20, 30].map(d => 'd' + d + ' ' + (bin(R[W].dose, d) / bin(R[5].dose, d)).toFixed(3) + '/' + ((1 + spr(a, w, d, 2 * W * mag(d))) / (1 + spr(a, w, d, 10 * mag(d)))).toFixed(3)).join('  '));
}
// straight lines in mu for a and w
const ks = Object.keys(out), lin = f => { const n = ks.length, mx = ks.reduce((p, k) => p + out[k].mu, 0) / n, my = ks.reduce((p, k) => p + f(out[k]), 0) / n; let sxy = 0, sxx = 0; for (const k of ks) { sxy += (out[k].mu - mx) * (f(out[k]) - my); sxx += (out[k].mu - mx) ** 2; } return [my - sxy / sxx * mx, sxy / sxx]; };
if (ks.length > 2) console.log('a = a0 + a1 mu:', lin(o => o.a).map(v => v.toFixed(5)).join(', '), '  w = w0 + w1 mu:', lin(o => o.w).map(v => v.toFixed(4)).join(', '));
console.log(JSON.stringify(out));
