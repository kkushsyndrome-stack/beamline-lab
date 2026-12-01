// Exit-plane profile of the head for a candidate filter. node tools/tune_head.mjs <beam> <field cm> <shape JSON | none> <electrons>
globalThis.window = globalThis;
await import('../src/engine.js');
const B = globalThis.BeamEngine;
window.BL = { B, views: {}, h() {}, fmt: { sig: (x, n) => Number(x).toPrecision(n || 3), fix: (x, d) => Number(x).toFixed(d) }, store: { get: (k, d) => d, set() {} } };
await import('../src/spectra.js'); await import('../src/bench.js'); await import('../src/linac.js');
const BL = window.BL, bench = BL.bench, M = BL.metrics, f = (x, d = 2) => Number(x).toFixed(d);
const [beam, field, shapeArg, n] = [process.argv[2], +process.argv[3], process.argv[4], +process.argv[5]];
const shape = shapeArg === 'none' ? null : JSON.parse(shapeArg);
const sc = BL.headScene({ beam, filter: !!shape, field, shape });
bench.load(sc); B.seed(13); const t0 = performance.now(); B.run(bench.W, bench.beams, n);
const W = bench.W, pts = [];
for (let iy = 0; iy < W.ny; iy++) { let e = 0; for (let ix = 0; ix < W.nx; ix++) e += W.colE[iy * W.nx + ix]; pts.push([(iy + 0.5) * W.h, e]); }
const step = 5, sm = []; for (let i = 0; i + step <= pts.length; i += step) { let s = 0; for (let j = 0; j < step; j++) s += pts[i + j][1]; sm.push([pts[i][0] + 0.2, s / step]); }
const fld = M.field(sm), on = bench.collectorSpectrum(4), off = bench.collectorSpectrum(5), s2 = M.smooth(sm), c = (M.at(s2, 12.5) + M.at(s2, 12) + M.at(s2, 13)) / 3;
const prof = []; for (let d = 0; d <= 7; d++) prof.push(f((M.at(s2, 12.5 + d) + M.at(s2, 12.5 - d)) / 2 / c));
let tot = 0; for (const p of pts) tot += p[1];
console.log(JSON.stringify({ beam, field, shape, flat: +f(100 * fld.flat, 1), width: +f(fld.width), profile: prof.map(Number), meanOn: +f(on.meanPhoton), meanOff: +f(off.meanPhoton), perElectron: +(tot / n).toExponential(2), secs: Math.round((performance.now() - t0) / 1000) }));
