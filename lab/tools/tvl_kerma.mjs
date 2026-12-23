// Tenth-value layer of steel in air kerma, like for like with IAEA Safety Reports Series No. 47, Table 4 (D-12).
//   node tools/tvl_kerma.mjs [histories per slab, default 3000000] [seed, default 5]          about half an hour on a quiet PC
// An infinitely wide beam (mirrored edges) meets a slab at right angles, as in `node tools/truth.mjs tvl`. Two things differ:
//   material  The table is for steel of 7.8 g/cm3; the engine's iron has 7.874 g/cm3. In a uniform slab the transport depends only on
//             density times length, so the whole bench is drawn 7.8 / 7.874 times as large: the iron slab of the smaller bench is the
//             steel slab of the table. (Only the density effect in the stopping power still belongs to 7.874 g/cm3, a far smaller matter.)
//             The steel is taken as iron; the table gives no composition.
//   quantity  Air kerma behind the slab: the photon fluence spectrum in a layer of air, times energy, times mu_en/rho of air (NIST).
//             That is the collision kerma. Kerma is larger by 1 / (1 - g); g is about 0.7 % behind these slabs at 6 MV and 1.5 % at 18 MV,
//             and changes so little between 10 and 25 cm that the layer moves by less than 0.1 %.
// Ten batches with seeds of their own give the standard error. The fit is that of tools/tvl_derive.mjs (ln of the reading against
// thickness, 10 to 25 cm, weighted), and the limit is that of BM-TVL-001: within 5 % of 9.8 cm (6 MV) and 11.1 cm (18 MV).
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { lab } from './files.mjs';
globalThis.window = globalThis;
await import('../src/engine.js');
const B = globalThis.BeamEngine;
window.BL = { B, views: {}, h() {}, fmt: { sig: x => String(x), fix: (x, d) => Number(x).toFixed(d), int: x => String(Math.round(x)), pct: x => (100 * x).toFixed(2) + '%' }, store: { get: (k, d) => d, set() {} } };
for (const k of ['addStyle', 'addPresets', 'registerBenchPresets', 'clear', 'css', 'toast', 'go', 'save', 'addSection', 'addModule', 'addScene', 'alias']) if (!window.BL[k]) window.BL[k] = () => ''; /* stubs: the DOM-free bench loads without a page */
window.BL.ui = { reduced: () => true }; window.BL.s2 = new Proxy({}, { get: () => () => '' });
await import('../src/spectra.js'); await import('../src/bench.js'); await import('../src/labs.js');
const bench = window.BL.bench, n = parseInt(process.argv[2] || '3000000', 10), seed = parseInt(process.argv[3] || '5', 10);
const RHO = 7.8, BATCHES = 10, FIT = [10, 15, 20, 25], REF = { mv6: 9.8, mv18: 11.1 }, LIMIT = 0.05;
const iron = B.MATS.find(m => m.key === 'iron'), air = B.MATS.find(m => m.key === 'air'), H = 0.25, h = H * RHO / iron.rho;
console.log('# command: node tools/tvl_kerma.mjs ' + n + ' ' + seed);
console.log('# date: ' + new Date().toISOString().slice(0, 10) + ', ' + process.version + ', sha256(src/engine.js) ' + createHash('sha256').update(readFileSync(join(lab, 'src', 'engine.js'))).digest('hex'));
console.log('# steel ' + RHO + ' g/cm3 as iron ' + iron.rho + ' g/cm3 on a bench drawn ' + (RHO / iron.rho).toFixed(5) + ' times as large; ' + BATCHES + ' batches; engine options ' + JSON.stringify(B.opts));

// one slab: the reading (air kerma) and the energy that leaves behind it, each per history, with their standard errors
function slab(spec, t, hist) {
  bench.load({ id: 'steel', grid: [160, 40, h], fill: 'air', world: { mirrorY: true, fluReg: 1 }, autoRegions: false, ops: [], source: { q: 0, spec, geom: 'parallel', y: 20 * h, width: 40 * h, x: 0.0001 } });
  const W = bench.W, a = Math.round(5 / H), b = Math.round((5 + t) / H), k = [], s = [];
  for (let iy = 0; iy < W.ny; iy++) { for (let ix = a; ix < b; ix++) W.mat[iy * W.nx + ix] = iron.index; for (let ix = 148; ix < 156; ix++) W.reg[iy * W.nx + ix] = 1; }
  for (let q = 0; q < BATCHES; q++) {
    B.resetTallies(W); B.seed(1000 * seed + 10 * t + q); B.run(W, bench.beams, Math.round(hist / BATCHES));
    let K = 0; for (let i = 0; i < B.NG - 1; i++) { const E = Math.sqrt(B.EGRID[i] * B.EGRID[i + 1]); if (W.fluP[i] > 0 && E >= 0.01) K += W.fluP[i] * E * air.muEn(Math.min(E, 20)); }
    k.push(K / W.nPrim); s.push(W.esc[1] / W.eIn);
  }
  const stat = v => { const m = v.reduce((x, y) => x + y, 0) / v.length; return { m, rel: Math.sqrt(v.reduce((x, y) => x + (y - m) * (y - m), 0) / (v.length * (v.length - 1))) / m }; };
  return { k: stat(k), s: stat(s) };
}
function layer(pts) {
  let S = 0, Sx = 0, Sy = 0, Sxx = 0, Sxy = 0;
  for (const p of pts) { const w = 1 / (p.rel * p.rel), y = Math.log(p.v); S += w; Sx += w * p.x; Sy += w * y; Sxx += w * p.x * p.x; Sxy += w * p.x * y; }
  const D = S * Sxx - Sx * Sx, m = (S * Sxy - Sx * Sy) / D, tvl = Math.LN10 / -m; return { tvl, se: tvl * Math.sqrt(S / D) / -m };
}
let bad = 0;
for (const spec of ['mv6', 'mv18']) {
  const open = slab(spec, 0, n / 5), pk = [], ps = [];
  for (const t of FIT) {
    const t0 = performance.now(), r = slab(spec, t, n); pk.push({ x: t, v: r.k.m, rel: r.k.rel }); ps.push({ x: t, v: r.s.m, rel: r.s.rel });
    console.log(`steel ${spec} t${t}: air kerma ${(r.k.m / open.k.m).toPrecision(4)} +- ${(100 * Math.hypot(r.k.rel, open.k.rel)).toFixed(2)}% of the open beam, energy share ${r.s.m.toPrecision(4)} +- ${(100 * r.s.rel).toFixed(2)}%  (${((performance.now() - t0) / 1000).toFixed(0)} s)`);
  }
  const K = layer(pk), E = layer(ps), d = K.tvl / REF[spec] - 1, ok = Math.abs(d) <= LIMIT; if (!ok) bad++;
  console.log(`derived steel ${spec} (energy share, fit over 10 to 25 cm): TVL ${E.tvl.toFixed(2)} +- ${E.se.toFixed(2)} cm`);
  console.log(`${ok ? 'ok   ' : 'FAIL '}derived steel ${spec} (air kerma, fit over 10 to 25 cm): TVL ${K.tvl.toFixed(2)} +- ${K.se.toFixed(2)} cm, SRS-47 Table 4 ${REF[spec].toFixed(1)} cm, difference ${(100 * d).toFixed(1)}%`);
}
console.log('# EXIT ' + (bad ? 1 : 0)); process.exit(bad ? 1 : 0);
