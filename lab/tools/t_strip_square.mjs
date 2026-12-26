// The benchmark of strips against squares (tools/strip_square.mjs, BM-GEOM-001) changes the engine's text in memory. This
// test only applies that change and starts the engine, without histories: a change in src/engine.js that no longer fits is
// found here and not at the next long run. The physics is checked by the tool itself ("check" and the runs).
// Then the rule of the program (BL.beams.strip, BL.tpscalc.eqSquare, BL.kv.stripWidth; D-21) is put against the stored runs, also
// without histories: doses of strips and squares are read from validation/runs/2026-12-23/strip3/all.txt. Only the Monte Carlo
// option gets a few thousand histories, twice with the same seed, to see which head scatter it takes.
// This test guards the rule and its use. It does not guard the engine: a wrong cross-section in src/engine.js passes here and is
// found by the engine's own tests and by a new run of the tool.
//   node tools/t_strip_square.mjs
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { lab, src } from './files.mjs';
import { boot } from './dom.mjs';

let failures = 0;
const check = (name, ok, detail) => { if (!ok) failures++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (detail ? '  ' + detail : '')); };
const before = readFileSync(join(src, 'engine.js'), 'utf8');
const r = spawnSync(process.execPath, [join(lab, 'tools', 'strip_square.mjs'), 'patch'], { encoding: 'utf8' });
check('the patch of strip_square.mjs fits src/engine.js and the patched engine starts', r.status === 0 && /^PASS the patch fits/.test(r.stdout), (r.stdout + r.stderr).trim().split('\n').slice(0, 6).join(' ').slice(0, 300));
check('src/engine.js is not changed by it', readFileSync(join(src, 'engine.js'), 'utf8') === before);

// ---- the rule against the stored runs
const all = readFileSync(join(lab, 'validation', 'runs', '2026-12-23', 'strip3', 'all.txt'), 'utf8').split(/\r?\n/);
const find = (start) => { const l = all.find(x => x.startsWith(start)); if (!l) throw new Error('no line: ' + start); return [...l.slice(start.length).matchAll(/([0-9.]+) cm ([0-9.]+)/g)].map(m => [+m[1], +m[2]]); };
const app = boot({ mods: ['mods/a_beams.js', 'mods/a_machines.js', 'mods/tps_calc.js', 'mods/kv.js'], content: ['content/00_refs.js'], quiet: true }), BL = app.BL, E = BL.tpscalc, S = BL.beams.strip;
const at = (pts, x) => { let i = 0; while (i < pts.length - 2 && x > pts[i + 1][0]) i++; const [a, b] = [pts[i], pts[i + 1]], f = Math.log(x / a[0]) / Math.log(b[0] / a[0]); return a[1] + f * (b[1] - a[1]); };
const RUN = { co60: 'c_co60', x6fff: 'b_fff6', x6: 'c_mv6', x10fff: 'b_fff10', x10: 'c_mv10', x15: 'b_mv15', x18: 'b_mv18', x7mrl: 'd_mrl7' };
// the largest error (%) of a rule at one depth, dose of the square over that of the strip; source 100 cm from the surface (x7mrl: 133.5 cm)
const worst = (id, d, side, from) => {
  const t = RUN[id] + ': dose at ' + d + ' cm over that of 10 x 10 cm at that depth, SSD ' + BL.beams.get(id).ssd0 + ', ', sq = find(t + 'squares:'), st = find(t + 'strips:');
  let w = [0, 0]; for (const [x, dose] of st) if (x >= from && x <= 20) { const e = 100 * (at(sq, side(x)) / dose - 1); if (Math.abs(e) > Math.abs(w[0])) w = [e, x]; } return w;
};
const say = w => (w[0] >= 0 ? '+' : '') + w[0].toFixed(2) + ' % at ' + w[1] + ' cm';
for (const id of Object.keys(RUN)) {
  // the widths of the runs are on the surface, those of the program at the isocentre: the same for all but x7mrl (133.5 and 143.5 cm)
  const bm = BL.beams.get(id), G = bm.sad / bm.ssd0, side = x => E.eqSquare(x * G, id, bm.ssd0) / G, w10 = worst(id, 10, side, 0.5), old = worst(id, 10, x => 2 * x, 0.5), w5 = worst(id, 5, w => E.scatterSquare(w * G, id, bm.ssd0, 5) / G, 2), w20 = worst(id, 20, w => E.scatterSquare(w * G, id, bm.ssd0, 20) / G, 2);
  check(id + ': the reference square has the dose of the strip at 10 cm depth within 0.5 %, 0.5 to 20 cm wide', Math.abs(w10[0]) <= 0.5, say(w10));
  check(id + ': a square of twice the width does not', Math.abs(old[0]) > 0.5, say(old));
  check(id + ': within 2.5 % at 5 cm depth, 2 to 20 cm wide', Math.abs(w5[0]) <= 2.5, say(w5));
  check(id + ': within 2.5 % at 20 cm depth, 2 to 20 cm wide', Math.abs(w20[0]) <= 2.5, say(w20));
  if (id === 'co60' || id === 'x7mrl') {
    const file = id === 'co60' ? 'co60.json' : 'mrl7.json';
    const comparison = JSON.parse(readFileSync(join(lab, 'validation/runs/2026-12-26/depth_holdout/normalized', file), 'utf8'));
    if (id === 'co60') {
      const follow = JSON.parse(readFileSync(join(lab, 'validation/runs/2026-12-26/depth_holdout/symmetry5m/co60.json'), 'utf8'));
      for (const run of [comparison, follow]) {
        const misses = run.symmetry.filter(r => Math.abs(r.errorPercent) > 3 * r.sePercent);
        console.log('HISTORICAL MISS co60 symmetry, seed ' + run.seed + ', >3 SE at widths ' + misses.map(r => r.widthCm).join(', ') + ' cm');
        check('co60: retain the original 100 cm phantom comparisons for seed ' + run.seed,
          run.symmetry.length === 17 && run.symmetry.every(r => r.sePercent > 0 && Number.isFinite(r.errorPercent) &&
            r.outside === (Math.abs(r.errorPercent) > 3 * r.sePercent)) &&
          misses.map(r => r.widthCm).join(',') === (run === comparison ? '15,17.5,20' : '20'));
      }
      // These runs were specified before the widened-phantom confirmation.
      for (const [name, seed, histories] of [['independent', 6261331, 5000000], ['prior_seed', 6261311, 1000000], ['diagnostic', 6261321, 5000000]]) {
        const run = JSON.parse(readFileSync(join(lab, 'validation/runs/2026-12-26/depth_holdout/wide', name + '.json'), 'utf8'));
        check('co60 200 cm phantom, ' + name + ': provenance and 17 directional checks within 3 SE',
          run.seed === seed && run.histories === histories && run.engineSha256 === comparison.engineSha256 &&
          run.symmetry.length === 17 && run.symmetry.every((r, i) => r.widthCm === comparison.symmetry[i].widthCm &&
            r.sePercent > 0 && !r.outside && Math.abs(r.errorPercent) <= 3 * r.sePercent));
        check('co60 200 cm phantom, ' + name + ': all 119 dose comparisons match the planner and meet the original targets',
          run.rows.length === 119 && run.rows.every((r, i) => r.widthCm === comparison.rows[i].widthCm &&
            r.depthCm === comparison.rows[i].depthCm && Math.abs(E.scatterSquare(r.widthCm * G, id, bm.ssd0, r.depthCm) / G - r.sideCm) < 1e-10 &&
            !r.outside && Math.abs(r.errorPercent) <= (r.depthCm === 10 ? 0.5 : 2.5)));
      }
    }
    let largest = 0, worstDose = 0, bad = 0;
    for (const row of comparison.rows) {
      const w = row.widthCm * G, d = row.depthCm, s = E.scatterSquare(w, id, bm.ssd0, d);
      largest = Math.max(largest, Math.abs(s / G - row.sideCm));
      const ref = E.reference(id, 0, d, w, bm.ssd0), o = bm.oar(0, d, s, bm.ssd0) || 1;
      const expected = bm.dose(0, 0, d, { fx: s, fy: s, ssd: bm.ssd0 }) / o * bm.sc(E.headSquare(w)) / bm.sc(s) * bm.oar(0, d, w, bm.ssd0);
      worstDose = Math.max(worstDose, Math.abs(ref / expected - 1));
      if (Math.abs(row.errorPercent) > (d === 10 ? 0.5 : 2.5)) bad++;
    }
    check(id + ': the axial depth rule reproduces the 119 independent holdout settings and preserves the aperture',
      comparison.rows.length === 119 && !bad && largest < 1e-10 && worstDose < 1e-10, [largest, worstDose].join(', '));
    let delta = 0;
    for (const w of [1, 2, 20, 30]) for (const d of [0, 5, 10, 20, 30]) {
      const f = (x, y) => E.scatterSquare(x * G, id, bm.ssd0, y);
      delta = Math.max(delta, Math.abs(f(w + 1e-8, d) - f(w - 1e-8, d)), Math.abs(f(w, d + 1e-8) - f(w, d - 1e-8)));
    }
    check(id + ': continuous across the measured region and transition edges', delta < 1e-6, delta.toExponential(2));
  }
}
let inv = 0, up = true; for (const B of [0, 1.5]) for (let q = 0.5; q < 0.85; q += 0.01) { let p = 0; for (let w = 0.2; w < 50; w *= 1.03) { const s = S.side(w, q, B); if (!(s > p)) up = false; p = s; inv = Math.max(inv, Math.abs(S.width(s, q, B) / w - 1)); } }
check('the side grows with the width and the inverse gives the width back', up && inv < 1e-9, inv.toExponential(1));
{ let t = ''; try { E.eqSquare(5); } catch (e) { t = String(e.message || e); } check('eqSquare without a beam is an error, not a guess', /which beam/.test(t)); }
// between two rows: halfway from 6 to 10 MV without filter, the factor is halfway between the factors the two runs printed
{
  const f = b => { const o = {}; for (const t of ['', ', more widths']) for (const [w, k] of find('a_' + b + ': side of the square with the dose of the strip at 10 cm' + t + ', over w:')) o[w] = k; return o; };
  const a = f('fff10'), b = f('mv10'), q = (BL.beams.get('x10fff').quality.tpr2010 + BL.beams.get('x10').quality.tpr2010) / 2, bad = [0.5, 0.7, 1, 1.5, 2, 3, 5, 10, 20].filter(w => Math.abs(S.side(w, q) / w - (a[w] + b[w]) / 2) > 0.012);
  check('halfway between two rows the factor is halfway between those of the two runs', !bad.length && Math.abs(a[2] - b[2]) > 0.05, bad.join(', ') + ' TPR20,10 ' + q.toFixed(4) + ', 2 cm ' + (S.side(2, q) / 2).toFixed(3));
}
// head scatter: 4 x area / perimeter of w x 40 cm, in both ways to a dose
const head = w => 80 * w / (w + 40), HM = BL.beams.get('x6'), HW = 1;
check('head scatter is read at 4 x area / perimeter of w x 40 cm', Math.abs(E.headSquare(5) - head(5)) < 1e-9 && Math.abs(E.headSquare(40) - 40) < 1e-9);
{
  const d = w => { const s = E.eqSquare(w, HM, 100), o = HM.oar(0, 10, s, 100) || 1; return E.reference('x6', 0, 10, w, 100) / (HM.dose(0, 0, 10, { fx: s, fy: s, ssd: 100 }) / (o * o)) * HM.sc(s) / HM.sc(head(w)); };
  check('the reference dose takes it from there', [1, 5, 15].every(w => Math.abs(d(w) - 1) < 1e-9), [1, 5, 15].map(w => d(w).toFixed(6)).join(' '));
}
{ // the same histories with and without the head scatter of the beam model: the ratio is the factor that was used
  const job = E.waterJob('x6', HW, 100, { algo: 'mc', depth: 12, h: 0.5, settings: { mcHist: 3000, mcUnc: 5 } }), sum = () => { BL.B.seed(7); const r = E.compute(job); let s = 0; for (const v of r.dose) s += v; return s; };
  sum(); const own = HM.sc, a = sum(); HM.sc = () => 1; const b = sum(); HM.sc = own;
  const want = own(head(HW)) / own(head(HM.cal.fs / 2)), other = own(E.eqSquare(HW, HM)) / own(E.eqSquare(HM.cal.fs / 2, HM));
  check('the Monte Carlo option takes it from there', Math.abs(a / b / want - 1) < 1e-4 && Math.abs(want / other - 1) > 1e-3, (a / b).toFixed(5) + ', expected ' + want.toFixed(5) + '; with the square of the same dose ' + other.toFixed(5));
}
// kilovoltage: the page's widths are those of the runs, and the judging runs with the page's spectra are quoted
for (const e of [20, 30, 40, 50, 60, 80, 100, 150, 200]) { const l = find('ke_' + e + ': width of the strip with the smallest largest error at 0 to 5 cm, over D:'), bad = l.filter(([d, k]) => Math.abs(BL.kv.stripWidth(d, BL.kv.mono(e)) / d - k) > 0.0006); check('kilovoltage, ' + e + ' keV: the strip of the page is that of the run for every diameter', l.length === 10 && !bad.length, bad.map(b => b[0] + ' cm').join(', ')); }
{ const k = (e, d) => find('ke_' + e + ': width of the strip with the smallest largest error at 0 to 5 cm, over D:').find(x => x[0] === d)[1], f = Math.log(70 / 60) / Math.log(80 / 60), bad = [1, 2, 5, 10, 20].filter(d => Math.abs(BL.kv.stripWidth(d, BL.kv.mono(70)) / d - (k(60, d) * (1 - f) + k(80, d) * f)) > 0.001);
  check('kilovoltage, 70 keV: between the rows of 60 and 80 keV, on a logarithmic scale of energy', !bad.length, bad.join(', ')); }

console.log(failures ? failures + ' failed' : 'all checks passed');
process.exit(failures ? 1 : 0);
