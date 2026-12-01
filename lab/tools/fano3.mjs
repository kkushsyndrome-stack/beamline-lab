// One Fano run: node tools/fano3.mjs <E MeV> <gap cm> <histories> <seed>. Prints gas dose and wall dose per history.
import '../src/engine.js';
const B = globalThis.BeamEngine, M = Object.fromEntries(B.MATS.map(m => [m.key, m]));
const [E, gap, n, sd] = [+process.argv[2], +process.argv[3], +process.argv[4], +process.argv[5]];
const h = 0.025, wall = E > 2 ? 1.9 : 0.7, nx = Math.round((2 * wall + gap) / h), W = B.createWorld(nx, 40, h);
const each = (x0, x1, fn) => { for (let iy = 0; iy < 40; iy++) for (let ix = 0; ix < nx; ix++) { const x = (ix + 0.5) * h; if (x >= x0 && x < x1) fn(iy * nx + ix); } };
W.mat.fill(M.water.index); each(wall, wall + gap, i => { W.mat[i] = M.vapour.index; W.reg[i] = 1; });
each(wall - 0.3, wall, i => { W.reg[i] = 2; }); each(wall + gap, wall + gap + 0.3, i => { W.reg[i] = 2; });
W.mirrorY = true; B.seed(sd); B.run(W, { q: -1, E, fano: true }, n);
const mass = r => { let m = 0; for (let i = 0; i < W.reg.length; i++) if (W.reg[i] === r) m += B.MATS[W.mat[i]].rho * h * h; return m; };
const g = B.reading(W, 1, 0), w = B.reading(W, 2, 0);
console.log(JSON.stringify({ E, gap, n, sd, gas: g.mean / mass(1), wall: w.mean / mass(2), gasRel: g.err / g.mean }));
