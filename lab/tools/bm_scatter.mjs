// Scatter shapes from the program's own Monte Carlo engine, for the beam models in src/mods/a_beams.js.
//   node tools/bm_scatter.mjs <spectrum key> <strip width cm> <histories> [seed]
// A strip beam of the given width (at the surface) from a point source at 100 cm falls on water 37.5 cm deep.
// Prints one JSON line: the dose on the axis per unit fluence at the surface, cell by cell in depth (0.25 cm).
// The engine is a 2D slice. The fit takes a strip of width w as a square of side 2w; measured, the factor is 1.4 to 2
// for 2 to 20 cm (BM-GEOM-001, D-21).
import '../src/engine.js';
globalThis.window = { BL: {} };
await import('../src/spectra.js');
const B = globalThis.BeamEngine, SP = globalThis.window.BL.SPECTRA;
const WATER = B.MATS.findIndex(m => m.key === 'water');
const [key, wStr, nStr, seedStr] = process.argv.slice(2);
const width = +wStr, n = +nStr, seed = +(seedStr || 77), ssd = 100, h = 0.25, nx = 150;
const lateral = Math.max(25, width * 1.4 + 20), ny = 2 * Math.round(lateral / h / 2), yc = ny * h / 2;
const W = B.createWorld(nx, ny, h); W.mat.fill(WATER);
W.pt = { x: 0.01 - ssd, y: yc, ref: ssd };
B.seed(seed);
const t0 = performance.now();
B.run(W, { q: 0, lines: SP[key].lines.map(l => [l[0], l[1], 0]), x: 0.01, y: yc, width, pt: { x: 0.01 - ssd, y: yc } }, n);
// the band about the axis that is scored: a quarter of the width, at least two cells
const half = Math.max(1, Math.round(width / 8 / h)), i0 = ny / 2 - half, i1 = ny / 2 + half;
const dose = [];
for (let ix = 0; ix < nx; ix++) { let e = 0; for (let iy = i0; iy < i1; iy++) e += W.edep[iy * nx + ix]; dose.push(+(e / (i1 - i0) * width / n * 1e4).toPrecision(6)); }
console.log(JSON.stringify({ key, width, n, seed, band: (i1 - i0) * h, seconds: Math.round((performance.now() - t0) / 1000), dose }));
