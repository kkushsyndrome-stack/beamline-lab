// One Fano run with a chosen engine file and switches. Prints one JSON line.
// node tools/en_fano.mjs eng=<file> E=<MeV> gap=<cm> n=<histories> sd=<seed> [h=0.025] [wall=] [reg=] [ny=40]
//      [thMax=] [ecut=] [opts=<json for EN_OPTS>] [xp=<json for W.xp>] [diag=<bins of |u|>] [prof=1]
// Geometry as tools/fano3.mjs: water walls, a gap of water gas, mirror edges; region 1 the gas, region 2 the
// water within reg cm of the gas on both sides. Defaults: wall 0.7 cm (1.9 cm above 2 MeV), reg 0.3 cm.
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const a = Object.fromEntries(process.argv.slice(2).map(s => { const i = s.indexOf('='); return [s.slice(0, i), s.slice(i + 1)]; }));
if (a.opts) globalThis.EN_OPTS = JSON.parse(a.opts);
await import(pathToFileURL(resolve(a.eng || 'src/engine.js')).href);
const B = globalThis.BeamEngine, M = Object.fromEntries(B.MATS.map(m => [m.key, m]));
const E = +a.E, gap = +a.gap, n = +a.n, sd = +(a.sd || 1), h = +(a.h || 0.025), ny = +(a.ny || 40);
const wall = a.wall ? +a.wall : (E > 2 ? 1.9 : 0.7), rw = a.reg ? +a.reg : 0.3;
const nx = Math.round((2 * wall + gap) / h), W = B.createWorld(nx, ny, h);
const each = (x0, x1, fn) => { for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) { const x = (ix + 0.5) * h; if (x >= x0 && x < x1) fn(iy * nx + ix); } };
W.mat.fill(M.water.index); each(wall, wall + gap, i => { W.mat[i] = M.vapour.index; W.reg[i] = 1; });
each(wall - rw, wall, i => { W.reg[i] = 2; }); each(wall + gap, wall + gap + rw, i => { W.reg[i] = 2; });
W.mirrorY = true;
if (a.thMax) W.thMax = +a.thMax;
if (a.ecut) W.ecut = +a.ecut;
if (a.xp) W.xp = JSON.parse(a.xp);
const nu = +(a.diag || 0);
if (nu) W.diag = { nu, byU: new Float64Array(2 * nu), len: new Float64Array(2 * nu), loc: new Float64Array(2), steps: 0, cut: 0, kicks: 0 };
B.seed(sd);
const t0 = performance.now();
B.run(W, { q: -1, E, fano: true }, n);
const secs = (performance.now() - t0) / 1000;
const mass = r => { let m = 0; for (let i = 0; i < W.reg.length; i++) if (W.reg[i] === r) m += B.MATS[W.mat[i]].rho * h * h; return m; };
const g = B.reading(W, 1, 0), w = B.reading(W, 2, 0), mg = mass(1), mw = mass(2);
const out = { E, gap, h, n, sd, wall, gas: g.mean / mg, wall_: w.mean / mw, gasRel: g.err / g.mean, wallRel: w.err / w.mean, secs: +secs.toFixed(1) };
out.wallDose = out.wall_; delete out.wall_;
if (nu) {
  // dose per unit mass by |u| bin: continuous losses by the direction of the step, and local deposits
  const d = W.diag;
  out.steps = d.steps / n; out.cut = d.cut / n; out.kicks = d.kicks / n;
  out.gasU = Array.from(d.byU.subarray(0, nu), v => v / n / mg); out.wallU = Array.from(d.byU.subarray(nu), v => v / n / mw);
  out.gasL = Array.from(d.len.subarray(0, nu), v => v / n / mg); out.wallL = Array.from(d.len.subarray(nu), v => v / n / mw);
  out.gasLoc = d.loc[0] / n / mg; out.wallLoc = d.loc[1] / n / mw;
}
if (a.prof) {
  // dose per unit mass in each column of cells across the gap and 8 columns either side
  const i0 = Math.round(wall / h), i1 = Math.round((wall + gap) / h), p = [];
  for (let ix = i0 - 8; ix < i1 + 8; ix++) { let s = 0; for (let iy = 0; iy < ny; iy++) s += W.edep[iy * nx + ix]; p.push(s / n / (B.MATS[W.mat[ix]].rho * h * h * ny)); }
  out.prof = p;
}
console.log(JSON.stringify(out));
