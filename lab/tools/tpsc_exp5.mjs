import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/tps_calc.js'], quiet: true });
const T = app.BL.tpscalc;
const nx = 240, ny = 180, h = 0.25;
const rho = new Float32Array(nx * ny).fill(0.001);
for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) if (iy * h >= 5 && iy * h < 40 && ix*h>=5 && ix*h<55) rho[iy * nx + ix] = 1;
for (const set of [{tune:0},{tune:0,econA:0},{tune:0,hetero:0},{tune:0,tilt:0}]) {
const r = T.compute({ grid: { nx, ny, h, rho }, beams:[{ beam: 'x6', gantry: 90, iso: [30, 22], width: 5, mu: 100 }], algo: 'ccc', settings: set });
let nn=0; for (const v of r.dose) if(!isFinite(v)) nn++; console.log(JSON.stringify(set), nn);}
process.exit(0);
