// Retrospective D-21 diagnostic only. No transport and no planning model edits.
// From the repository root: node lab/validation/runs/2026-12-26/depth_mapping/diagnostic.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../../../..');
const source = resolve(here, '../../2026-12-23/strip3');
const sha = s => createHash('sha256').update(s).digest('hex');
const depths = [5, 10, 20], trainNames = ['a_co60', 'a_mrl7'];
const pairs = [['a_co60', 'c_co60'], ['a_mrl7', 'd_mrl7'], ['a_mrl7', 'e_mrl7']];
const provenance = {};
function load(name) {
  const bytes = readFileSync(resolve(source, name + '.txt'));
  const text = bytes.toString('utf8'), lines = text.split(/\r?\n/);
  const header = lines.find(l => /histories, seed/.test(l));
  assert(header, name + ': missing run header');
  const seed = +header.match(/seed (\d+)/)[1];
  provenance[name] = { path: relative(root, resolve(source, name + '.txt')).replaceAll('\\', '/'), sha256: sha(bytes), header, seed };
  const out = {};
  for (const d of depths) {
    out[d] = {};
    for (const kind of ['squares', 'strips']) {
      const prefix = `dose at ${d} cm over that of 10 x 10 cm at that depth, SSD `;
      const line = lines.find(l => l.startsWith(prefix) && l.includes(', ' + kind + ':'));
      assert(line, name + ': missing ' + d + ' ' + kind);
      const pts = [...line.split(kind + ':')[1].matchAll(/([\d.]+) cm ([\d.]+)/g)].map(m => [+m[1], +m[2]]);
      assert(pts.length > 1);
      for (let i = 1; i < pts.length; i++) {
        assert(pts[i][0] > pts[i - 1][0], name + ': unordered widths');
        assert(pts[i][1] > pts[i - 1][1], name + ': non-monotone dose; inverse is ambiguous');
      }
      out[d][kind] = pts;
      out.ssd = +line.match(/SSD ([\d.]+)/)[1];
    }
  }
  return out;
}
// Dose is linear in log(side). Reject extrapolation, zero slope and ambiguous inverses.
function invert(pts, y) {
  assert(y >= pts[0][1] && y <= pts.at(-1)[1], 'inverse outside saved square range');
  let i = 0; while (i < pts.length - 2 && y > pts[i + 1][1]) i++;
  const [a, b] = [pts[i], pts[i + 1]];
  assert(b[1] > a[1]);
  return Math.exp(Math.log(a[0]) + (y - a[1]) / (b[1] - a[1]) * Math.log(b[0] / a[0]));
}
function at(pts, x, logY = false) {
  assert(x >= pts[0][0] && x <= pts.at(-1)[0], 'outside frozen width/side range');
  let i = 0; while (i < pts.length - 2 && x > pts[i + 1][0]) i++;
  const [a, b] = [pts[i], pts[i + 1]], f = Math.log(x / a[0]) / Math.log(b[0] / a[0]);
  return logY ? Math.exp(Math.log(a[1]) + f * Math.log(b[1] / a[1])) : a[1] + f * (b[1] - a[1]);
}
// Freeze the complete training table before any validation files are loaded.
const training = Object.fromEntries(trainNames.map(n => [n, load(n)]));
const mapping = {};
for (const n of trainNames) {
  mapping[n] = {};
  for (const d of depths) {
    const sq = training[n][d].squares;
    mapping[n][d] = training[n][d].strips.filter(([w]) => w >= 2 && w <= 20).map(([w, y]) => {
      const side = invert(sq, y);
      // Conservative rounding-only interval: four-decimal saved dose ratios +/-0.00005.
      // Both square nodes shift together; endpoints bound any allowed node perturbation.
      const lo = invert(sq.map(([x, v]) => [x, v + 0.00005]), y - 0.00005);
      const hi = invert(sq.map(([x, v]) => [x, v - 0.00005]), y + 0.00005);
      assert(Math.abs(at(sq, side) - y) < 1e-12, 'inverse round trip');
      return { widthCm: w, sideCm: side, roundingLoCm: lo, roundingHiCm: hi };
    });
  }
}
const frozen = JSON.stringify(mapping);
const rows = [], summaries = [];
for (const [train, test] of pairs) {
  const data = load(test);
  assert(provenance[train].seed !== provenance[test].seed, 'seed leakage');
  assert.equal(training[train].ssd, data.ssd);
  for (const d of depths) {
    const m = mapping[train][d], pts = m.map(p => [p.widthCm, p.sideCm]);
    const lower = m.map(p => [p.widthCm, p.roundingLoCm]), upper = m.map(p => [p.widthCm, p.roundingHiCm]);
    for (const [width, dose] of data[d].strips.filter(([w]) => w >= 2 && w <= 20)) {
      const side = at(pts, width, true), predicted = at(data[d].squares, side);
      const error = 100 * (predicted / dose - 1);
      const lo = 100 * ((at(data[d].squares, at(lower, width, true)) - 0.00005) / (dose + 0.00005) - 1);
      const hi = 100 * ((at(data[d].squares, at(upper, width, true)) + 0.00005) / (dose - 0.00005) - 1);
      rows.push({ train, test, depthCm: d, widthCm: width, sideCm: side, predictedRatio: predicted, stripRatio: dose, errorPercent: error, roundingLoPercent: lo, roundingHiPercent: hi, interpolatedWidth: !m.some(p => p.widthCm === width) });
    }
    const group = rows.filter(r => r.test === test && r.depthCm === d);
    const worst = group.reduce((a, b) => Math.abs(a.errorPercent) > Math.abs(b.errorPercent) ? a : b);
    summaries.push({ test, depthCm: d, count: group.length, maxAbsPercent: Math.abs(worst.errorPercent), signedWorstPercent: worst.errorPercent, worstWidthCm: worst.widthCm, maxRoundingBoundPercent: Math.max(...group.flatMap(r => [Math.abs(r.roundingLoPercent), Math.abs(r.roundingHiPercent)])) });
  }
}
assert.equal(JSON.stringify(mapping), frozen, 'validation changed frozen mapping');
assert(rows.every(r => Math.abs(r.errorPercent) <= 0.4), 'retrospective reproduction exceeds 0.4%; inspect result, do not refit');
// Negative checks: no silent extrapolation or non-monotone inversion is allowed.
assert.throws(() => at([[2, 3], [20, 30]], 1));
assert.throws(() => invert([[1, 1], [2, 1]], 1));
const output = { purpose: 'Retrospective D-21 diagnostic; not a planning table or independent physics validation', diagnosticSha256: sha(readFileSync(fileURLToPath(import.meta.url))), method: 'Invert linear dose versus log(square side), train separately at depths 5/10/20 cm. For missing in-range validation widths interpolate log(side) versus log(width). No depth interpolation.', training: trainNames, validation: pairs.map(p => p[1]), provenance, frozenMappingSha256: sha(frozen), mapping, summaries, rows };
writeFileSync(resolve(here, 'results.json'), JSON.stringify(output, null, 2) + '\n');
const columns = Object.keys(rows[0]);
writeFileSync(resolve(here, 'residuals.csv'), columns.join(',') + '\n' + rows.map(r => columns.map(c => r[c]).join(',')).join('\n') + '\n');
console.table(summaries);
console.log('PASS: frozen training, separate seeds, inverse round trips, bounded interpolation, all residuals <=0.4%; no new transport');
