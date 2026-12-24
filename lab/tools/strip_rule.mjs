// How large the error is where the program takes a strip of width w as a square of side 2 w (register entry D-21).
//   node tools/strip_rule.mjs <folder with the run files of tools/strip_square.mjs: co60.txt, mv6.txt, mv18.txt>
// Keep the output as d21.txt, never as rule.txt: on Windows that name overwrites RULE.txt, the rule saved before the runs.
// Nothing in the program is changed here. The side of the square with the dose of the strip, k w, is read from those runs.
//  1. src/mods/a_beams.js: its scatter shape (a, w) was fitted to strips taken as squares of 2 w. The fit is repeated with
//     k w; then ka and mu are set again so that the depth dose at 10 cm keeps its present value for 10 x 10 cm and its
//     present change from 4 x 4 to 40 x 40 cm (a stand-in for the full fit of tools/bm_fit_models.mjs). What is left is the
//     change at the other sizes and depths.
//  2. src/mods/tps_calc.js and tps.js: the reference dose of a strip is that of a square of 2 w. Its error is read from the
//     same runs (dose of a square of 2 w over that of the strip). The program has no separate rule for the collimator
//     scatter of a strip; that factor is given apart.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { src, lab } from './files.mjs';

const folder = process.argv[2]; if (!folder) { console.log('give the folder with the run files'); process.exit(2); }
const WS = [1, 2, 3, 5, 10, 20], DS = [5, 10, 20], K = {};
for (const b of ['co60', 'mv6', 'mv18']) {
  const t = readFileSync(join(folder, b + '.txt'), 'utf8'); K[b] = {};
  for (const d of DS) {
    const l = t.split('\n').find(x => x.startsWith('side of the square with the dose of the strip at ' + d + ' cm'));
    if (!l) throw new Error('no equivalent squares in ' + b + '.txt');
    K[b][d] = WS.map(w => { const m = new RegExp('[:;] ' + w + ' cm ([0-9.]+) \\+-').exec(l); if (!m) throw new Error('no width ' + w + ' in: ' + l); return +m[1]; });
  }
}
const line = (xs, ys, x) => { if (x <= xs[0]) return ys[0]; for (let i = 1; i < xs.length; i++) if (x <= xs[i]) return ys[i - 1] + (x - xs[i - 1]) / (xs[i] - xs[i - 1]) * (ys[i] - ys[i - 1]); return ys[ys.length - 1]; };
// width w (cm, at the depth of the point), depth d; a beam between two runs takes the mean of both
const NEAR = { co60: ['co60'], mv6: ['mv6'], fff6: ['mv6'], mv10: ['mv6', 'mv18'], fff10: ['mv6', 'mv18'], mv15: ['mv18'], mv18: ['mv18'] };
const k = (spec, w, d) => NEAR[spec].reduce((s, b) => s + line(DS, DS.map(q => line(WS.map(Math.log), K[b][q], Math.log(w))), d), 0) / NEAR[spec].length;

// 1. the scatter shape of the beam models
const dir = join(lab, 'tools', 'bm_out'), runs = {};
for (const f of readdirSync(dir).filter(x => /^sc_.*\.json$/.test(x))) { const t = readFileSync(join(dir, f), 'utf8').trim(); if (t) { const o = JSON.parse(t); (runs[o.key] = runs[o.key] || {})[o.width] = o.dose; } }
const DM = { co60: 0.5, mv6: 1.5, fff6: 1.5, mv10: 2.5, fff10: 2.3, mv15: 3, mv18: 3.5 }, mag = d => (100 + d) / 100, spr = (a, w, d, s) => a * d * s / (w * s + d);
const bin = (y, d) => { let s = 0; for (let i = Math.round((d - 0.5) / 0.25); i < Math.round((d + 0.5) / 0.25); i++) s += y[i]; return s; };
function fit(spec, side) {                       // as tools/bm_fit_scatter.mjs, with the side of the square as a function
  const R = runs[spec], pts = [];
  for (const W of [2.5, 10, 20]) for (let d = Math.max(4, 2 * DM[spec] + 1); d <= 34; d++) pts.push([d, side(W * mag(d), d), side(5 * mag(d), d), bin(R[W], d) / bin(R[5], d)]);
  let best = [0, 0, 1e9];
  for (let a = 0.004; a < 0.25; a *= 1.03) for (let w = 0.05; w < 4; w *= 1.04) { let c = 0; for (const [d, s, s0, r] of pts) c += Math.log((1 + spr(a, w, d, s)) / (1 + spr(a, w, d, s0)) / r) ** 2; if (c < best[2]) best = [a, w, c]; }
  return { a: best[0], w: best[1], rms: Math.sqrt(best[2] / pts.length) };
}
const BL = { REFS: {}, addRefs() {} };
vm.runInNewContext(readFileSync(join(src, 'mods', 'a_beams.js'), 'utf8'), { window: { BL }, Math, console });
const P = BL.beams.PHOTON, make = BL.beams.makePhoton;
for (const id of ['co60', 'x6', 'x6fff', 'x10', 'x10fff', 'x15', 'x18']) {
  const p = P[id], spec = p.spectrum, two = fit(spec, w => 2 * w), now = fit(spec, (w, d) => k(spec, w, d) * w), m0 = make(p);
  const want = [m0.pdd(10, 10), m0.pdd(10, 40) - m0.pdd(10, 4)], q = Object.assign({}, p, { a: +now.a.toPrecision(3), w: +now.w.toPrecision(3) });
  // two equations, two unknowns: Newton with numerical slopes
  for (let it = 0; it < 12; it++) {
    const g = (ka, mu) => { const m = make(Object.assign({}, q, { ka, mu })); return [m.pdd(10, 10) - want[0], m.pdd(10, 40) - m.pdd(10, 4) - want[1]]; };
    const f = g(q.ka, q.mu), e = 1e-4, a = g(q.ka + e, q.mu), b = g(q.ka, q.mu + e), J = [(a[0] - f[0]) / e, (b[0] - f[0]) / e, (a[1] - f[1]) / e, (b[1] - f[1]) / e], D = J[0] * J[3] - J[1] * J[2];
    q.ka -= (J[3] * f[0] - J[1] * f[1]) / D; q.mu -= (J[0] * f[1] - J[2] * f[0]) / D;
  }
  const m1 = make(q); let wp = [0, ''], wo = [0, ''];
  for (const s of [3, 4, 5, 8, 10, 15, 20, 30, 40]) {
    for (const d of DS) { const x = m1.pdd(d, s) - m0.pdd(d, s); if (Math.abs(x) > Math.abs(wp[0])) wp = [x, s + ' x ' + s + ' cm, ' + d + ' cm deep']; }
    const y = 100 * (m1.sp(s) / m0.sp(s) - 1); if (Math.abs(y) > Math.abs(wo[0])) wo = [y, s + ' x ' + s + ' cm'];
  }
  console.log('beam model ' + id + ': fit with 2 w: a ' + two.a.toFixed(4) + ', w ' + two.w.toFixed(3) + ' (stored ' + p.a + ', ' + p.w + '); with k w: a ' + now.a.toFixed(4) + ', w ' + now.w.toFixed(3) + ', rms ' + (100 * now.rms).toFixed(2) + ' %; ka ' + p.ka + ' -> ' + q.ka.toFixed(3) +
    '; largest change of depth dose ' + wp[0].toFixed(2) + ' points (' + wp[1] + '), of the phantom scatter factor ' + wo[0].toFixed(2) + ' % (' + wo[1] + ')');
}

// 2. the reference dose of a strip on the planning pages (SSD 100 cm). The dose comes straight from the runs, square of 2 w
// over strip; the beam model's own curve is too flat at 18 MV and is used for the collimator factor only. 10 MV was not run:
// the mean of 6 and 18 MV stands for it. Below 1 cm nothing was run
const over = b => Object.fromEntries(DS.map(d => {
  const l = readFileSync(join(folder, b + '.txt'), 'utf8').split('\n').find(x => x.startsWith('dose at ' + d + ' cm, square of 2 w over strip'));
  if (!l) throw new Error('no line "square of 2 w over strip" at ' + d + ' cm in ' + b + '.txt');
  return [d, WS.map(w => { const m = new RegExp('[:;] ' + w + ' cm ([-+0-9.]+) \\+-').exec(l); if (!m) throw new Error('no width ' + w + ' in: ' + l); return +m[1]; })];
}));
const sign = (x, n = 1) => (x >= 0 ? '+' : '') + x.toFixed(n);
for (const id of ['co60', 'x6', 'x10', 'x18']) {
  const m = BL.beams.get(id) || make(P[id]), spec = P[id].spectrum, from = NEAR[spec].map(over);
  const dose = WS.map((w, i) => w + ' cm ' + DS.map(d => sign(from.reduce((s, o) => s + o[d][i], 0) / from.length)).join('/'));
  const coll = WS.map(w => w + ' cm ' + sign(100 * (m.sc(Math.min(40, 2 * w)) / m.sc(Math.min(40, k(spec, w * mag(10), 10) * w)) - 1)));
  console.log('planning reference ' + id + (from.length > 1 ? ' (INTERPOLATED: mean of ' + NEAR[spec].join(' and ') + ', not run)' : '') + ', dose of a square of 2 w over that of the strip, minus 1, %, at 5/10/20 cm: ' + dose.join('; ') + '. The collimator factor of the model, read at 2 w instead of k w, adds, %: ' + coll.join('; '));
}
