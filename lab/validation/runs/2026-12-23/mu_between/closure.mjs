// node closure.mjs <lab with inversion_fix.patch>   what the line-source tally plus inversion makes of a KNOWN g(r), no noise.
// "points": line dose at the mean distance of each ring; "cells": the line dose averaged over the 2 mm cells of each ring, as the program tallies it.
const root = process.argv[2]; const { boot } = await import('file:///' + root + '/tools/dom.mjs');
const X = boot({ mods: ['mods/brachy.js'], quiet: true }).BL.brachy;
const G = { 'I-125 consensus g_L': [[0.1, 1.055], [0.15, 1.078], [0.25, 1.082], [0.5, 1.071], [0.75, 1.042], [1, 1], [1.5, 0.908], [2, 0.814], [3, 0.632], [4, 0.496], [5, 0.364], [6, 0.270], [7, 0.199], [8, 0.148], [9, 0.109], [10, 0.0803]],
  'Pd-103 consensus g_L': [[0.1, 0.911], [0.15, 1.21], [0.25, 1.37], [0.3, 1.38], [0.4, 1.36], [0.5, 1.30], [0.75, 1.15], [1, 1.000], [1.5, 0.749], [2, 0.555], [2.5, 0.410], [3, 0.302], [3.5, 0.223], [4, 0.163], [5, 0.0887], [6, 0.0482], [7, 0.0262], [10, 0.00615]] };
// smooth test functions of the same shape: ln g a cubic in r fitted to the table from 0.25 cm, straight in ln g beyond 10 cm (so nothing is interpolated by the test itself)
const fit = T => { const P = T.filter(q => q[0] >= 0.25), n = 5, A = Array.from({ length: n }, () => new Array(n + 1).fill(0)); for (const [r, g] of P) { const b = [1, r, r * r, r ** 3, Math.exp(-r / 0.6)]; for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) A[i][j] += b[i] * b[j]; A[i][n] += b[i] * Math.log(g); } }
  for (let i = 0; i < n; i++) { let p = i; for (let k = i; k < n; k++) if (Math.abs(A[k][i]) > Math.abs(A[p][i])) p = k; [A[i], A[p]] = [A[p], A[i]]; for (let k = 0; k < n; k++) if (k !== i) { const f = A[k][i] / A[i][i]; for (let j = i; j <= n; j++) A[k][j] -= f * A[i][j]; } }
  const c = A.map((r, i) => r[n] / r[i]), ln = r => c[0] + c[1] * r + c[2] * r * r + c[3] * r ** 3 + c[4] * Math.exp(-r / 0.6), s10 = (ln(10) - ln(9.9)) / 0.1; return r => Math.exp(r <= 10 ? ln(r) : ln(10) + s10 * (r - 10)); };
const line = (y, d) => { const n = 4000; let s = 0; for (let i = 0; i < n; i++) { const p = (i + 0.5) * Math.PI / 2 / n; s += y(d / Math.cos(p)); } return 2 / d * s * Math.PI / 2 / n; };
const RR = [0.5, 0.75, 1.5, 2, 3, 5, 7, 10];
for (const name of Object.keys(G)) { const y0 = fit(G[name]), y1 = y0(1), y = r => y0(r) / y1, tab = []; for (let d = 0.2; d < 18.6; d += 0.01) tab.push(line(y, d)); const L = d => { const x = (d - 0.2) / 0.01, i = Math.max(0, Math.min(tab.length - 2, x | 0)); return tab[i] * Math.pow(tab[i + 1] / tab[i], x - i); };
  const nb = 90, h = 0.2, c = 20, sum = new Float64Array(nb), cnt = new Float64Array(nb), sd = new Float64Array(nb);
  for (let iy = 0; iy < 200; iy++) for (let ix = 0; ix < 200; ix++) { const d = Math.hypot((ix + .5) * h - c, (iy + .5) * h - c), b = Math.floor(d / h); if (b < 2 || b >= nb) continue; let s = 0; for (let p = 0; p < 4; p++) for (let q = 0; q < 4; q++) s += L(Math.hypot((ix + (p + .5) / 4) * h - c, (iy + (q + .5) / 4) * h - c)); sum[b] += s / 16; cnt[b]++; sd[b] += d; }
  const bins = []; for (let b = 2; b < nb; b++) bins.push(b); const d = bins.map(b => sd[b] / cnt[b]), cells = bins.map(b => sum[b] / cnt[b]), pts = d.map(L);
  for (const [t, D] of [['points', pts], ['cells', cells]]) { const r = X.gFromChunks(d, [D, D.map(v => v * 1.0001), D.map(v => v * 0.9999)]); console.log(name.padEnd(22), t.padEnd(7), RR.map(q => q + ': ' + (r.g[r.r.indexOf(q)] / y(q)).toFixed(3)).join('  ')); } }
process.exit(0);
