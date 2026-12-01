import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/tps_calc.js'], quiet: true });
const T = app.BL.tpscalc;
const nx = 240, ny = 180, h = 0.25;
const rho = new Float32Array(nx * ny).fill(0.001);
for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) if (iy * h >= 5 && iy * h < 5 + 35 && ix*h>=5 && ix*h<55) rho[iy * nx + ix] = 1;
const beams = [0, 90, 180, 270].map(g => ({ beam: 'x6', gantry: g, iso: [30, 22], width: 5, mu: 100 }));
for (const rep of [0,1]) for (const a of ['epl', 'pbc', 'ccc']) { const t0 = performance.now(); const r = T.compute({ grid: { nx, ny, h, rho }, beams, algo: a, settings: null }); console.log(a, 'ms', (performance.now() - t0) | 0, 'result ms', r.ms | 0, 'max', Math.max(...r.dose).toFixed(1)); }
process.exit(0);
