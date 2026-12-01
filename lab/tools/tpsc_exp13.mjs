import { load, phantom, job } from './tpsc_lib.mjs';
const T = load().tpscalc;
const gB = phantom(0.25, [{ y0: 5, y1: 8, rho: 1.7 }], [], {});
const r = z0 => { const d = [0, 1].map(k => T.compute(job(gB, 'ccc', { width: 6, isoDepth: 10, settings: { doseTo: k } })).dose); const iy = Math.round((z0 + gB.ys) / 0.25), ix = gB.nx / 2; return [d[0][iy * gB.nx + ix], d[1][iy * gB.nx + ix]]; };
console.log('bone 6.5 cm medium/water', r(6.5), 'in water 2', r(2), 'spr', T.stoppingRatios('x6'));
process.exit(0);
