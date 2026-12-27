// Reproduce compact FFF water-profile comparisons; no retained dose arrays needed.
// Run from the repository root: node lab/validation/runs/2026-12-27/fff/check.mjs
import { boot } from '../../../../tools/dom.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import vm from 'node:vm';

const baseline = 'fd76415aa6900719180e070452b1b2f90856e2ef';
const here = new URL('./', import.meta.url);
const hash = s => createHash('sha256').update(s).digest('hex');
const source = readFileSync(new URL('../../../../src/mods/tps_calc.js', here), 'utf8');
const oldSource = execFileSync('git', ['show', baseline + ':lab/src/mods/tps_calc.js'], { encoding: 'utf8' });
const app = boot({ mods: ['mods/a_beams.js', 'mods/a_machines.js'], quiet: true, start: false });
if (app.errors.length) throw Error(JSON.stringify(app.errors));
const ids = ['x6fff', 'x10fff', 'x7mrl', 'tb6fff', 'tb10fff', 'hal6fff', 'vhd6fff', 'vhd10fff', 'uni7fff'];
const depths = [.125, .3, .7, 1.9, 4.3, 8.1, 13.7, 23.4, 33.3];
const quantile = (a, q) => a.slice().sort((x, y) => x - y)[Math.floor((a.length - 1) * q)];
const maxDiff = (a, b) => a.reduce((m, x, i) => Math.max(m, Math.abs(x - b[i])), 0);
const sample = (r, d, x) => {
  const fx = (r.nx * r.h / 2 + x) / r.h - .5, fy = d / r.h - .5;
  const ix = Math.floor(fx), iy = Math.floor(fy), ax = fx - ix, ay = fy - iy, j = iy * r.nx + ix;
  if (ix < 0 || ix + 1 >= r.nx || iy < 0 || j + r.nx + 1 >= r.d.length) throw Error('Sample outside dose grid');
  return (r.d[j] * (1 - ax) + r.d[j + 1] * ax) * (1 - ay) + (r.d[j + r.nx] * (1 - ax) + r.d[j + r.nx + 1] * ax) * ay;
};
function metrics(T, id, algo, width, ds, offset = 0, wide = false) {
  const ph = T._.phys(id), m = ph.m, ssd = ph.calSsd;
  const job = T.waterJob(id, width, ssd, { algo, depth: 40, ...(wide ? { half: Math.abs(offset) + 37 } : {}), settings: { doseTo: 1 } });
  job.beams[0].offset = offset;
  const out = T.compute(job), r = { nx: job.grid.nx, h: job.grid.h, d: out.dose };
  const bad = out.dose.reduce((n, v) => n + (!Number.isFinite(v) || v < 0 ? 1 : 0), 0);
  // For displaced fields, EPL evaluates the complete displaced beam model.
  const reference = offset ? { ...r, d: T.compute({ ...job, algo: 'epl' }).dose } : null;
  return ds.map(depth => {
    const mag = (ssd + depth) / m.sad, centre = offset * mag, half = width / 2 * mag;
    const c = sample(r, depth, centre), ref0 = reference ? sample(reference, depth, centre) : 100 * T.reference(id, 0, depth, width, ssd);
    if (!(c > 0 && ref0 > 0)) throw Error('Nonpositive profile denominator');
    const errors = [];
    // Both signed sides, 0.1 cm lateral sampling inside the central 80%.
    for (let i = -Math.floor(.8 * half * 10); i <= Math.floor(.8 * half * 10); i++) {
      const x = centre + i / 10, want = reference ? sample(reference, depth, x) : 100 * T.reference(id, x, depth, width, ssd);
      errors.push(Math.abs(100 * ((sample(r, depth, x) / c) / (want / ref0) - 1)));
    }
    if (!errors.every(Number.isFinite)) throw Error('Nonfinite profile error');
    return { id, algo, width, depth, offset, bad, axisError: 100 * (c / ref0 - 1), p95: quantile(errors, .95), max: Math.max(...errors) };
  });
}
function run(text, label) {
  // Expose private lookup helpers only in this validation VM for boundary checks.
  const executable = label === 'current' ? text.replace('_: { WORKER_TPS,', '_: { fffFieldProfile, fffProfileLook, WORKER_TPS,') : text;
  vm.runInThisContext(executable, { filename: label + '-tps_calc.js' });
  const T = app.BL.tpscalc, holdout = [], displaced = [], extended = [], preservation = [];
  for (const id of ids) {
    for (const algo of ['pbc', 'ccc']) for (const width of [.65, 1.3, 3.7, 8.3, 16.7, 25]) holdout.push(...metrics(T, id, algo, width, depths));
    console.log(label, id, 'holdout complete');
  }
  for (const id of ['x6fff', 'x7mrl']) for (const algo of ['pbc', 'ccc']) {
    for (const width of [3.7, 8.3, 16.7]) for (const offset of [-3.2, 1.1, 3.2]) displaced.push(...metrics(T, id, algo, width, [4.3, 13.7, 23.4], offset));
  }
  for (const id of ['x6fff', 'x7mrl', 'x6', 'x10', 'x18']) for (const algo of ['pbc', 'ccc']) {
    for (const width of [20.1, 23.3, 29.5, 33.7, 39.9]) extended.push(...metrics(T, id, algo, width, depths, 0, true));
  }
  // Hold complete arrays temporarily to compare unchanged paths bit-for-bit.
  for (const id of ['x6', 'x10', 'x18', 'x6fff', 'x7mrl']) for (const width of [8.3, 25, 39.9]) {
    const ph = T._.phys(id);
    for (const algo of ['epl', 'pbc', 'ccc']) for (const tune of [0, 1]) {
      if (tune && ph.m.fff && algo !== 'epl') continue;
      const job = T.waterJob(id, width, ph.calSsd, { algo, depth: 25, half: 37, settings: { doseTo: 1, tune } });
      preservation.push({ id, width, algo, tune, dose: T.compute(job).dose });
    }
  }
  const boundaries = [];
  if (label === 'current') for (const id of ['x6fff', 'x7mrl']) for (const algo of ['pbc', 'ccc']) {
    const ph = T._.phys(id), P = T._.fffFieldProfile(T._.corrTable(ph, algo).profile, 16.7);
    for (const side of [-1, 1]) {
      const at = (x, d) => T._.fffProfileLook(P, side * x, d);
      boundaries.push({ id, algo, side, lateralDifference: at(40, 10) - at(32, 10), shallowDifference: at(8, -1) - at(8, .125), deepDifference: at(8, 50) - at(8, 39.75) });
    }
  }
  const largeOffsets = [];
  for (const id of ['x6fff', 'x7mrl']) for (const algo of ['pbc', 'ccc']) for (const offset of [-15, 15]) {
    largeOffsets.push(...metrics(T, id, algo, 40, [.125, 4.3, 13.7, 33.3], offset, true));
  }
  return { holdout, displaced, extended, preservation, boundaries, largeOffsets };
}
const before = run(oldSource, 'baseline'), after = run(source, 'current');
function compare(a, b) {
  const axis = b.map((p, i) => ({
    id: p.id, algo: p.algo, width: p.width, depth: p.depth, offset: p.offset,
    baselineAxisError: a[i].axisError, currentAxisError: p.axisError
  }));
  const largest = key => axis.reduce((acc, p) => Math.abs(p[key]) > Math.abs(acc[key]) ? p : acc);
  const fieldCentre = {
    baselineWorst: largest('baselineAxisError'), currentWorst: largest('currentAxisError'),
    baselineP95Absolute: quantile(axis.map(p => Math.abs(p.baselineAxisError)), .95),
    currentP95Absolute: quantile(axis.map(p => Math.abs(p.currentAxisError)), .95)
  };
  const groups = [...new Set(b.map(p => p.id + '/' + p.algo))].map(key => {
    const indices = b.map((p, i) => p.id + '/' + p.algo === key ? i : -1).filter(i => i >= 0);
    const old = indices.map(i => a[i]), now = indices.map(i => b[i]);
    return { key, profiles: now.length, baselineMedianMaximum: quantile(old.map(p => p.max), .5), currentMedianMaximum: quantile(now.map(p => p.max), .5), baselineP95Maximum: quantile(old.map(p => p.max), .95), currentP95Maximum: quantile(now.map(p => p.max), .95), baselineMaximum: Math.max(...old.map(p => p.max)), currentMaximum: Math.max(...now.map(p => p.max)), improved: now.filter((p, i) => p.max < old[i].max - .01).length, regressed: now.filter((p, i) => p.max > old[i].max + .01).length };
  });
  return { profiles: b.length, groups, fieldCentre, badCellsSummedAcrossProfiles: b.reduce((n, p) => n + p.bad, 0), regressions: b.flatMap((p, i) => p.max > a[i].max + .01 ? [{ id: p.id, algo: p.algo, width: p.width, depth: p.depth, offset: p.offset, baselineMaximum: a[i].max, currentMaximum: p.max }] : []) };
}
const preservation = after.preservation.map((p, i) => ({ id: p.id, width: p.width, algo: p.algo, tune: p.tune, maximumDoseDifferenceCgy: maxDiff(p.dose, before.preservation[i].dose) }));
const result = {
  baseline, sourceSHA256: hash(source), baselineSourceSHA256: hash(oldSource),
  beamModelSHA256: hash(readFileSync(new URL('../../../../src/mods/a_beams.js', here))),
  machineModelSHA256: hash(readFileSync(new URL('../../../../src/mods/a_machines.js', here))),
  method: '0.25 cm water dose grid; bilinear sampling at listed depths; normalized to field centre; signed points at 0.1 cm spacing in central 80%; errors in percent relative to the beam model; quantiles over per-profile maxima; 0.01 percentage point threshold for changed profiles.',
  holdout: compare(before.holdout, after.holdout), displaced: compare(before.displaced, after.displaced), extended: compare(before.extended, after.extended), preservation, boundaries: after.boundaries,
  largeOffsets: compare(before.largeOffsets, after.largeOffsets),
  largeOffsetSamples: after.largeOffsets.map((p, i) => ({ ...p, baselineAxisError: before.largeOffsets[i].axisError, baselineMax: before.largeOffsets[i].max })),
  limitation: 'Teaching-model consistency checks, not clinical validation or independent measured/transport data. Very narrow fields remain coarsely resolved. Baseline and current share the same beam and machine models.'
};
writeFileSync(new URL('results.json', here), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({ holdout: result.holdout.profiles, displaced: result.displaced.profiles, extended: result.extended.profiles, preservation: preservation.length, maximumPreservedDoseDifference: Math.max(...preservation.map(p => p.maximumDoseDifferenceCgy)) }));
if (after.boundaries.some(p => p.lateralDifference !== 0 || p.shallowDifference !== 0 || p.deepDifference !== 0) || preservation.some(p => p.maximumDoseDifferenceCgy !== 0) || [result.holdout, result.displaced, result.extended, result.largeOffsets].some(p => p.badCellsSummedAcrossProfiles)) process.exitCode = 1;
