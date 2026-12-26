// Should the scatter shape of the beam models (a, w in src/mods/a_beams.js) be fitted again with the measured strip rule?
// It was fitted to strips taken as squares of 2 w (tools/bm_fit_scatter.mjs, register entry D-21).
//   node tools/strip_refit.mjs shape <run folder> <copy of a_beams.js> [<earlier>]   writes new a, w into that copy (never into src):
//        side of the square = k w, with k from the run files a_<beam>.txt of tools/strip_square.mjs, by width, depth and beam
//   node tools/bm_fit_models.mjs <copy> --write                          the full fit of all other parameters
//   node tools/strip_refit.mjs judge <copy> [<earlier a_beams.js>]       the copy against the present file, or against an earlier one
//   node tools/strip_refit.mjs output <all.txt of the runs> [<earlier>]  output of strips in the program against the engine, every
//        photon beam a page offers (src/mods/a_machines.js too), each against the run of the spectrum it names
// The first fit (a, w and all output parameters) made 10 MV worse and was not taken over: bm_fit_models.mjs moved so and kz of
// x10, which no published field of that beam holds. With both held the fit passed the rule and is now in a_beams.js (refit.txt).
// x7mrl is not fitted: its shape does not come from strips.
// Rule, set before the fit: the new fit is taken over only if none of the published depth doses, TPR and output (scatter) factors
// gets worse by more than 0.3 points and their mean deviation does not grow. Rows: every one of those the models carry in
// `check` (tools/t_beams.mjs and the validation page read them). A ratio counts in per cent of its published value.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { src, lab } from './files.mjs';
const [mode, ...arg] = process.argv.slice(2), load = (...files) => { const BL = { REFS: {}, addRefs() {} }, c = { window: { BL }, Math, console }; for (const f of files) vm.runInNewContext(readFileSync(f, 'utf8'), c); return BL.beams; };
const here = join(src, 'mods', 'a_beams.js'), IDS = ['co60', 'x6fff', 'x6', 'x10fff', 'x10', 'x15', 'x18'];
if (mode === 'shape') {
  const [folder, file, was = here] = arg, DS = [5, 10, 20], WS = [1, 2, 3, 5, 10, 20], P = load(was).PHOTON, dir = join(lab, 'tools', 'bm_out'), runs = {};
  const line = (xs, ys, x) => { if (x <= xs[0]) return ys[0]; for (let i = 1; i < xs.length; i++) if (x <= xs[i]) return ys[i - 1] + (x - xs[i - 1]) / (xs[i] - xs[i - 1]) * (ys[i] - ys[i - 1]); return ys[ys.length - 1]; };
  for (const f of readdirSync(dir).filter(x => /^sc_.*\.json$/.test(x))) { const t = readFileSync(join(dir, f), 'utf8').trim(); if (t) { const o = JSON.parse(t); (runs[o.key] = runs[o.key] || {})[o.width] = o.dose; } }
  const DM = { co60: 0.5, mv6: 1.5, fff6: 1.5, mv10: 2.5, fff10: 2.3, mv15: 3, mv18: 3.5 }, mag = d => (100 + d) / 100, spr = (a, w, d, s) => a * d * s / (w * s + d);
  const bin = (y, d) => { let s = 0; for (let i = Math.round((d - 0.5) / 0.25); i < Math.round((d + 0.5) / 0.25); i++) s += y[i]; return s; };
  let text = readFileSync(was, 'utf8');
  for (const id of IDS) {
    const b = P[id].spectrum, t = readFileSync(join(folder, 'a_' + b + '.txt'), 'utf8').split('\n'), R = runs[b], pts = [];
    const K = DS.map(d => { const l = t.find(x => x.startsWith('side of the square with the dose of the strip at ' + d + ' cm, over w')); return WS.map(w => +new RegExp('[:;] ' + w + ' cm ([0-9.]+) \\+-').exec(l)[1]); });
    const side = (w, d) => w * line(DS, K.map(y => line(WS.map(Math.log), y, Math.log(w))), d);
    for (const W of [2.5, 10, 20]) for (let d = Math.max(4, 2 * DM[b] + 1); d <= 34; d++) pts.push([d, side(W * mag(d), d), side(5 * mag(d), d), bin(R[W], d) / bin(R[5], d)]);
    let best = [0, 0, 1e9];
    for (let a = 0.004; a < 0.25; a *= 1.03) for (let w = 0.05; w < 4; w *= 1.04) { let c = 0; for (const [d, s, s0, r] of pts) c += Math.log((1 + spr(a, w, d, s)) / (1 + spr(a, w, d, s0)) / r) ** 2; if (c < best[2]) best = [a, w, c]; }
    const at = text.indexOf("{id:'" + id + "'"), part = text.slice(at, text.indexOf('\n', at)), now = part.replace(/, a:[0-9.]+, w:[0-9.]+,/, ', a:' + best[0].toPrecision(3) + ', w:' + best[1].toPrecision(3) + ',');
    if (at < 0 || !/, a:[0-9.]+, w:[0-9.]+,/.test(part)) throw new Error('no parameters found for ' + id);
    text = text.slice(0, at) + now + text.slice(at + part.length);
    console.log('shape ' + id + ': a ' + P[id].a + ' to ' + best[0].toPrecision(3) + ', w ' + P[id].w + ' to ' + best[1].toPrecision(3) + ', rms ' + (100 * Math.sqrt(best[2] / pts.length)).toFixed(2) + ' %');
  }
  writeFileSync(file, text);
} else if (mode === 'judge') {
  const A = load(arg[1] || here), B = load(arg[0]), all = [];
  for (const id of IDS) {
    const a = A.get(id).check, b = B.get(id).check, rows = [];
    a.forEach((r, i) => {
      if (!/depth dose|TPR|TMR|output factor|scatter/i.test(r.what) || typeof r.published !== 'number' || b[i].published !== r.published) return;
      const now = r.model(A.get(id)), then = b[i].model(B.get(id)), dev = x => (r.unit === '%' ? x - r.published : 100 * (x / r.published - 1));
      rows.push([id + ' ' + r.what + ', ' + r.conditions, Math.abs(dev(now)), Math.abs(dev(then)), r.published, now, then]);
    });
    const mean = k => rows.reduce((s, r) => s + r[k], 0) / rows.length, w = rows.slice().sort((x, y) => (y[2] - y[1]) - (x[2] - x[1]))[0]; all.push(...rows);
    console.log(id + ': ' + rows.length + ' published values, mean deviation ' + mean(1).toFixed(2) + ' to ' + mean(2).toFixed(2) + '; ' + rows.filter(r => r[2] - r[1] > 0.3).length + ' worse by more than 0.3; the worst: ' + w[0] + ': published ' + w[3] + ', model ' + (+w[4]).toPrecision(4) + ' to ' + (+w[5]).toPrecision(4) + ' (' + (w[2] - w[1] >= 0 ? '+' : '') + (w[2] - w[1]).toFixed(2) + ')');
  }
  const mean = k => all.reduce((s, r) => s + r[k], 0) / all.length, bad = all.filter(r => r[2] - r[1] > 0.3), ok = !bad.length && mean(2) <= mean(1);
  console.log('all: ' + all.length + ' values, mean deviation ' + mean(1).toFixed(3) + ' to ' + mean(2).toFixed(3) + ', ' + bad.length + ' worse by more than 0.3 points');
  console.log(ok ? 'TAKE OVER the new fit' : 'KEEP the present fit');
  // what the new fit does to the curves
  for (const id of IDS) { const m = A.get(id), n = B.get(id); let p = [0, ''], q = [0, '']; for (const s of [3, 4, 5, 8, 10, 15, 20, 30, 40]) { for (const d of [5, 10, 20, 30]) { const x = n.pdd(d, s) - m.pdd(d, s); if (Math.abs(x) > Math.abs(p[0])) p = [x, s + ' x ' + s + ' cm, ' + d + ' cm deep']; } const y = 100 * (n.sp(s) / m.sp(s) - 1); if (Math.abs(y) > Math.abs(q[0])) q = [y, s + ' x ' + s + ' cm']; } console.log('change of the model, ' + id + ': depth dose at most ' + p[0].toFixed(2) + ' points (' + p[1] + '), phantom scatter factor ' + q[0].toFixed(2) + ' % (' + q[1] + ')'); }
} else if (mode === 'output') {
  // the output of a strip in the program (dose at 10 cm over that of a 5 cm strip, without head scatter) against the engine's
  // strips, a point source: before (square of 2 w, earlier models if given) and after (BL.beams.strip). The rest is the beam model's own field-size curve.
  // Each beam against the run of its spectrum (`spectrum` of the model), those in 1.5 T against d_mrl7. The widths printed are those of the runs, on
  // the surface; the program counts them at the isocentre, which is the same but for 1.5 T (133.5 and 143.5 cm)
  const RUN = { co60: 'c_co60', fff6: 'b_fff6', mv6: 'c_mv6', fff10: 'b_fff10', mv10: 'c_mv10', mv15: 'b_mv15', mv18: 'b_mv18' }, two = join(src, 'mods', 'a_machines.js');
  const A = load(here, two), OLD = load(arg[1] || here, two), L = readFileSync(arg[0], 'utf8').split('\n');
  const WS = [0.5, 0.7, 1, 1.5, 2, 3, 5, 7, 10, 20], sums = {}, ends = [], num = x => (x >= 0 ? '+' : '') + x.toFixed(1);
  const sq = m => s => { const f = Math.min(40, s), o = m.oar(0, 10, f, m.ssd0) || 1; return m.dose(0, 0, 10, { fx: f, fy: f, ssd: m.ssd0 }) / (o * o) / m.sc(f); };
  const beams = A.list().filter(m => m.kind === 'photon'), rank = m => { const i = IDS.indexOf(m.id); return i < 0 ? IDS.length : i; }; beams.sort((a, b) => rank(a) - rank(b));
  for (const m of beams) {
    const id = m.id, run = m.B ? 'd_mrl7' : RUN[m.spectrum]; if (!run) throw new Error('no run for the spectrum of ' + id);
    const st = run + ': dose at 10 cm over that of 10 x 10 cm at that depth, SSD ' + m.ssd0 + ', strips:', l = L.find(x => x.startsWith(st)); if (!l) throw new Error('no line: ' + st);
    const g = w => +new RegExp('[:;] ' + w + ' cm ([0-9.]+)').exec(l)[1], q = m.quality.tpr2010, G = m.sad / m.ssd0, M = (m.ssd0 + 10) / m.sad, set = IDS.includes(id) ? 'seven generic beams' : 'the other beams';
    for (const [t, d, side] of [['before', sq(OLD.get(id)), w => 2 * w], ['after', sq(m), w => A.strip.side(M * w, q, m.B) / M]]) for (const [over, e] of [['5 cm strip', w => 100 * (d(side(w * G)) / d(side(5 * G)) / (g(w) / g(5)) - 1)], ['10 x 10 cm', w => 100 * (d(side(w * G)) / d(10 * G) / g(w) - 1)]]) {
      console.log('output of strips over ' + over + ', program against engine, %, ' + id + ', ' + t + ': ' + WS.map(w => w + ' cm ' + num(e(w))).join('; '));
      const k = set + ', over ' + over + ', ' + t; (sums[k] = sums[k] || []).push(...WS.filter(w => w >= 2 && !(w === 5 && over === '5 cm strip')).map(w => Math.abs(e(w))));
      if (over === '5 cm strip' && t === 'after') { const bad = WS.filter(w => w < 5 && Math.abs(e(w)) > 5); ends.push([id, run, bad.length ? 'more than 5 % off at ' + bad.map(w => w + ' cm (' + num(e(w)) + ')').join(', ') : 'nowhere more than 5 % off']); }
    }
  }
  for (const k in sums) console.log('mean size of the difference, 2 to 20 cm, ' + k + ': ' + (sums[k].reduce((a, b) => a + b, 0) / sums[k].length).toFixed(2) + ' %');
  for (const [id, run, t] of ends) console.log('output over a 5 cm strip, now, strips narrower than 5 cm, ' + id + ' (run ' + run + '): ' + t);
} else { console.log('shape, judge or output'); process.exit(2); }
