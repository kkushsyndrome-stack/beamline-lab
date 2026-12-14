// Spread of the About page's live 10 MeV electron R50 check over seeds. node tools/r50_seed_spread.mjs [histories ...]
// Same calculation as the 'r50' check in src/mods/about.js (water, 10 MeV, 0.05 cm cells, mirrored, smoothed maximum,
// linear interpolation at 50%), seeds as the page uses them: state.seed * 7919 + 13 for state.seed = 1 to 10.
import '../src/engine.js';
const B = globalThis.BeamEngine, water = B.MATS.find(m => m.key === 'water').index;
const Ns = process.argv.slice(2).map(Number); if (!Ns.length) Ns.push(8000, 32000);
const E = 10, hh = 0.05, ref = 4.138, nx = Math.round((0.62 * E + 1) / hh);
for (const N of Ns) {
  const dev = [], t0 = Date.now();
  for (let s = 1; s <= 10; s++) {
    const W = B.createWorld(nx, 40, hh); W.mat.fill(water); W.mirrorY = true;
    B.seed(s * 7919 + 13); B.run(W, { q: -1, E, x: 1e-6, y: 1, width: 2 }, N);
    const d = new Float64Array(nx);
    for (let iy = 0; iy < W.ny; iy++) for (let ix = 0; ix < nx; ix++) d[ix] += W.edep[iy * nx + ix];
    let max = 0, imax = 0;
    for (let i = 2; i < nx - 2; i++) { const v = (d[i - 2] + d[i - 1] + d[i] + d[i + 1] + d[i + 2]) / 5; if (v > max) { max = v; imax = i; } }
    let r50 = NaN;
    for (let i = imax; i < nx - 1; i++) if (d[i + 1] < 0.5 * max) { r50 = (i + 0.5 + (d[i] - 0.5 * max) / (d[i] - d[i + 1])) * hh; break; }
    dev.push(100 * (r50 / ref - 1));
  }
  const m = dev.reduce((a, b) => a + b) / dev.length, sd = Math.sqrt(dev.reduce((a, b) => a + (b - m) ** 2, 0) / (dev.length - 1));
  console.log(`N ${N}: deviations % ${dev.map(x => x.toFixed(2)).join(' ')}`);
  console.log(`N ${N}: mean ${m.toFixed(2)} %, sd ${sd.toFixed(2)} %, distance from mean to the 2 % gate ${((2 - m) / sd).toFixed(1)} sd, seeds failing ${dev.filter(x => Math.abs(x) >= 2).length} of 10, time ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
