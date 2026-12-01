import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/tps_calc.js'], quiet: true });
const T = app.BL.tpscalc;
const nx = 240, ny = 180, h = 0.25;
const rho = new Float32Array(nx * ny).fill(0.001);
for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) if (iy * h >= 5 && iy * h < 40 && ix*h>=5 && ix*h<55) rho[iy * nx + ix] = 1;
for (const g of [0, 90, 180, 270]) for (const a of ['pbc','ccc']) {
const r = T.compute({ grid: { nx, ny, h, rho }, beams:[{ beam: 'x6', gantry: g, iso: [30, 22], width: 5, mu: 100 }], algo: a, settings: null });
let nn = 0, mx = 0; for (const v of r.dose) { if (!isFinite(v)) nn++; else if (v > mx) mx = v; }
console.log(g, a, 'nan', nn, 'max', mx.toFixed(1), r.ms|0);
}

{ const r = T.compute({ grid: { nx, ny, h, rho }, beams:[{ beam: 'x6', gantry: 90, iso: [30, 22], width: 5, mu: 100 }], algo: 'ccc', settings: null });
  const bx = [1e9,-1,1e9,-1]; for (let i=0;i<r.dose.length;i++) if(!isFinite(r.dose[i])){const x=i%nx,y=(i/nx)|0; bx[0]=Math.min(bx[0],x);bx[1]=Math.max(bx[1],x);bx[2]=Math.min(bx[2],y);bx[3]=Math.max(bx[3],y);}
  console.log('nan box x', bx[0]*h, bx[1]*h, 'y', bx[2]*h, bx[3]*h); }
process.exit(0);
