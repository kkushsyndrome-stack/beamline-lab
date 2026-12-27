// Tests of src/mods/tps_calc.js (BL.tpscalc): node tools/t_tpscalc.mjs [quick]
// Uses the stored Monte Carlo reference runs in tools/tpsc_out (made by tools/tpsc_mcrun.mjs, 1.5 million histories each)
// for the lung comparison; 'quick' skips the water commissioning of the five beams.
import { readFileSync, existsSync } from 'node:fs';
import { load, phantom, job, axisAt, rowOf, pen } from './tpsc_lib.mjs';
const BL = load(), T = BL.tpscalc, quick = process.argv.includes('quick');
let fails = 0;
const ok = (name, cond, info) => { if (!cond) fails++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  [' + info + ']' : '')); };
const f1 = x => x.toFixed(1), f2 = x => x.toFixed(2), pc0 = x => (100 * x).toFixed(0) + '%';
const run = (g, a, o, mod) => { const j = job(g, a, o); if (mod) mod(j); return T.compute(j).dose; };
const blk = (g, d, z0, z1, hw, cx) => { let s = 0, c = 0; for (let iy = Math.round((z0 + g.ys) / g.h); iy < Math.round((z1 + g.ys) / g.h); iy++) for (let ix = 0; ix < g.nx; ix++) if (Math.abs((ix + 0.5) * g.h - g.W / 2 - (cx || 0)) <= hw) { s += d[iy * g.nx + ix]; c++; } return s / c; };
const prof = (g, d, z0, z1) => { const o = []; for (let ix = 0; ix < g.nx; ix++) { let s = 0, c = 0; for (let iy = Math.round((z0 + g.ys) / g.h); iy < Math.round((z1 + g.ys) / g.h); iy++) { s += d[iy * g.nx + ix]; c++; } o.push([(ix + 0.5) * g.h - g.W / 2, s / c]); } return o; };
const pen28 = r => { const c = Math.max(...r.map(p => p[1])), rt = r.filter(p => p[0] >= 0); const x = lv => { for (let i = 0; i < rt.length - 1; i++) if (rt[i][1] / c >= lv && rt[i + 1][1] / c < lv) return rt[i][0] + (rt[i][1] / c - lv) / ((rt[i][1] - rt[i + 1][1]) / c) * (rt[i + 1][0] - rt[i][0]); return NaN; }; return x(0.2) - x(0.8); };
const stored = n => { const p = new URL('./tpsc_out/' + n + '_mc.json', import.meta.url); if (!existsSync(p)) return null; const o = JSON.parse(readFileSync(p)); o.dose = Float32Array.from(o.dose); return o; };

// 1. interface
console.log('--- interface');
ok('ALGOS ids', T.ALGOS.map(a => a.id).join() === 'epl,pbc,ccc,mc' && T.ALGOS.every(a => a.name && a.note));
const need = ['srcSize', 'jawT', 'mlcT', 'dlg', 'hard', 'soft', 'econA', 'econD', 'kernW', 'scatA', 'scatR', 'hetero', 'tilt', 'cones', 'grid', 'doseTo', 'mcHist', 'mcUnc', 'mcEcut', 'cal', 'calDepth', 'srcDist', 'wedgeF', 'wedgeHard', 'ovThresh', 'ovValue', 'ctOffset'];
ok('all required settings present', need.every(k => T.SETTINGS.some(s => s.key === k)), 'missing: ' + need.filter(k => !T.SETTINGS.some(s => s.key === k)).join());
ok('every setting has help, range, default inside range', T.SETTINGS.every(s => s.help && s.help.length > 40 && s.min < s.max && s.def >= s.min && s.def <= s.max && s.group && s.label && s.step > 0), T.SETTINGS.length + ' settings');
ok('every setting group is listed', T.SETTINGS.every(s => T.GROUPS.some(g => g[0] === s.group)));
const beams = ['x6', 'x6fff', 'x10', 'x18', 'x7mrl'];
for (const b of beams) { const d = T.defaults(b); ok('defaults(' + b + ') complete and inside ranges', T.SETTINGS.every(s => typeof d[s.key] === 'number' && d[s.key] >= s.min - 1e-9 && d[s.key] <= s.max + 1e-9), 'srcSize ' + d.srcSize + ' mm, hard ' + d.hard + ', jawT ' + d.jawT + ' %, econA ' + d.econA + ' %'); }
ok('compute rejects an unknown beam', (() => { try { T.compute({ grid: { nx: 2, ny: 2, h: 1, rho: new Float32Array(4) }, beams: [{ beam: 'zzz' }], algo: 'ccc' }); return false; } catch (e) { return /zzz/.test(e.message); } })());

// 2. water commissioning
if (!quick) {
  console.log('--- water commissioning (' + T.TOLERANCES.slice(0, 70) + '...)');
  for (const b of beams) for (const a of ['epl', 'pbc', 'ccc']) {
    const rows = T.commission(b, null, a), bad = rows.filter(r => !r.pass), dd = rows.filter(r => /Depth dose/.test(r.test) && /depth [\d.]+ cm$/.test(r.where) && !/0\.5 cm/.test(r.where)), mx = Math.max.apply(null, dd.map(r => Math.abs(r.diff)));
    ok(b + ' ' + a + ': commissioning rows pass (all 41)', rows.length === 41 && bad.length === 0, (rows.length - bad.length) + '/' + rows.length + ' pass, largest depth-dose difference ' + f1(mx) + '%' + (bad.length ? '; failing: ' + bad.map(r => r.test + ' ' + r.where + ' ' + r.diff).join('; ') : ''));
  }
}

// Depths and widths between commissioning knots, with both signed MR sides.
console.log('--- FFF profile interpolation');
for (const id of ['x6fff', 'x7mrl']) for (const algo of ['pbc', 'ccc']) for (const width of [8.3, 16.7]) {
  const ph = T._.phys(id), ssd = ph.calSsd, j = T.waterJob(id, width, ssd, { algo, settings: { doseTo: 1 } });
  const out = T.compute(j), r = { nx: j.grid.nx, h: j.grid.h, d: out.dose };
  ok(id + ' ' + algo + ': one FFF profile limitation for width ' + width,
    out.notes.filter(s => s.includes('FFF profile fit')).length === 1);
  for (const depth of [4.3, 13.7]) {
    const half = width / 2 * (ssd + depth) / ph.m.sad, row = T._.rowAt(r, depth, 0.1, half * 0.8);
    const centre = T._.rowAt(r, depth, 0.1, 0)[0][1], ref0 = T.reference(id, 0, depth, width, ssd);
    const errors = row.map(([x, dose]) => Math.abs(100 * ((dose / centre) / (T.reference(id, x, depth, width, ssd) / ref0) - 1)));
    const max = Math.max(...errors);
    ok(id + ' ' + algo + ': both profile sides, width ' + width + ', depth ' + depth,
      errors.every(Number.isFinite) && max < 2, 'largest interior profile difference ' + f2(max) + '%; 2% teaching tolerance');
  }
  j.beams[0].offset = -3.2;
  const displaced = T.compute(j);
  ok(id + ' ' + algo + ': displaced FFF field remains finite, width ' + width,
    displaced.dose.every(v => Number.isFinite(v) && v >= 0));
}

// Building and using tuned tables must not mutate raw settings or raw dose.
for (const id of ['x6fff', 'x7mrl']) for (const algo of ['pbc', 'ccc']) {
  const ph = T._.phys(id), j = T.waterJob(id, 8.3, ph.calSsd, { algo, settings: { doseTo: 1, tune: 0 } });
  const before = T.compute(j).dose;
  T.compute({ ...j, settings: { doseTo: 1, tune: 1 } });
  const after = T.compute(j).dose;
  ok(id + ' ' + algo + ': tuning leaves subsequent raw dose unchanged', before.every((v, i) => v === after[i]));
}

// 3. speed: 240 x 180 cells, 4 beams
console.log('--- speed');
{
  const nx = 240, ny = 180, h = 0.25, rho = new Float32Array(nx * ny).fill(0.001);
  for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) if (iy * h >= 5 && iy * h < 40 && ix * h >= 5 && ix * h < 55) rho[iy * nx + ix] = iy * h > 15 && iy * h < 25 && ix * h > 20 && ix * h < 40 ? 0.26 : 1;
  const bs = [0, 90, 180, 270].map(g => ({ beam: 'x6', gantry: g, iso: [30, 22], width: 6, mu: 100 }));
  const w = T.warm('x6'); console.log('     warm-up (builds the tables once per beam): ' + (w | 0) + ' ms');
  for (const a of ['epl', 'pbc', 'ccc']) { const r = T.compute({ grid: { nx, ny, h, rho }, beams: bs, algo: a, settings: null }); let bad = 0; for (const v of r.dose) if (!isFinite(v) || v < 0) bad++; ok(a + ': 4 beams on 240 x 180 in under 1.5 s, no bad values', r.ms < 1500 && bad === 0, (r.ms | 0) + ' ms, ' + bad + ' bad cells'); }
}

// 4. lung: 3 cm strip, 6 MV, 10 cm lung slab (0.26) from 5 to 15 cm depth, SSD 90, iso at 10 cm depth
console.log('--- lung slab, 3 cm strip, 6 MV');
const gL = phantom(0.25, [{ y0: 5, y1: 15, rho: 0.26 }], [], {}), gW = phantom(0.25, [], [], {});
const L = {}, Wt = {};
for (const a of ['epl', 'pbc', 'ccc']) { L[a] = run(gL, a, { width: 3, isoDepth: 10 }); Wt[a] = run(gW, a, { width: 3, isoDepth: 10 }); }
// Trace every ray through a heterogeneous phantom with an air gap and a second body.
{
  const gap = { y0: 10, y1: 12, rho: 0.001 };
  const fan = (slabs, angle) => {
    const g = phantom(0.25, slabs, [], {}), j = job(g, 'ccc', { width: 3, isoDepth: 10 });
    j.beams[0].gantry = angle;
    const geometry = T._.geom(j.grid, j.beams[0], 100);
    return T._.fanTrace(j.grid, j.grid.rho, geometry, 0.125, 0.125);
  };
  for (const angle of [0, 35]) {
    const material = fan([{ y0: 5, y1: 9, rho: 0.26 }, gap, { y0: 13, y1: 18, rho: 1.7 }], angle);
    const reference = fan([gap], angle);
    ok('commissioning depth preserves air before, between and after bodies on all rays at gantry ' + angle,
      material.dwater.every((v, i) => v === reference.deff[i]) && material.deff.some((v, i) => Math.abs(v - reference.deff[i]) > 1));
  }
}
// The fitted residuals in water must not create their own inhomogeneity correction.
for (const algo of ['pbc', 'ccc']) {
  const raw = g => run(g, algo, { width: 3, isoDepth: 10, settings: { tune: 0 } });
  const waterRaw = raw(gW);
  for (const rho of [0.26, 1.7]) {
    const g = rho === 0.26 ? gL : phantom(0.25, [{ y0: 5, y1: 15, rho }], [], {});
    const fitted = g === gL ? L[algo] : run(g, algo, { width: 3, isoDepth: 10 });
    const rawDose = raw(g);
    let max = 0;
    for (const z of [7, 10, 14, 18]) for (const dx of [0, 2, 4]) {
      const i = (z + g.ys) / g.h * g.nx + g.nx / 2 + dx;
      max = Math.max(max, Math.abs((fitted[i] / Wt[algo][i]) / (rawDose[i] / waterRaw[i]) - 1));
    }
    // PBC interpolates from fan to job grid after application of the correction.
    ok(algo + ' commissioned and raw heterogeneous/water ratios agree at the same points, density ' + rho,
      max < 1e-5, 'maximum relative difference ' + max.toExponential(3));
  }
}
const mcL = stored('lung'), mcW = stored('lungwater');
if (mcL && mcW) {
  console.log('     Monte Carlo reference: ' + mcL.hist + ' histories, mean uncertainty on the 0.5 cm scoring grid ' + f1(100 * mcL.meanUnc) + '% (lung), ' + f1(100 * mcW.meanUnc) + '% (water); the 0.25 cm output grid is interpolated, so neighbouring samples are correlated');
  const regs = [['in lung, 7 to 9 cm', 7, 9], ['in lung, 10 to 12 cm', 10, 12], ['in lung, 13 to 14.5 cm', 13, 14.5], ['behind lung, 17 to 19 cm', 17, 19]];
  const rel = {};
  for (const [nm, z0, z1] of regs) {
    const m = blk(gL, mcL.dose, z0, z1, 0.5) / blk(gW, mcW.dose, z0, z1, 0.5);
    const row = {}; for (const a of ['epl', 'pbc', 'ccc']) row[a] = (blk(gL, L[a], z0, z1, 0.5) / blk(gW, Wt[a], z0, z1, 0.5)) / m - 1;
    rel[nm] = row;
    console.log('     ' + nm.padEnd(26) + ' lung/water ratio: MC ' + f2(m) + '  epl ' + f2(m * (1 + row.epl)) + ' (' + pc0(row.epl) + ')  pbc ' + f2(m * (1 + row.pbc)) + ' (' + pc0(row.pbc) + ')  ccc ' + f2(m * (1 + row.ccc)) + ' (' + pc0(row.ccc) + ')');
  }
  const r7 = rel['in lung, 7 to 9 cm'], r10 = rel['in lung, 10 to 12 cm'];
  ok('epl and pbc overestimate the dose in lung (relative to water) by more than 6%', r7.epl > 0.06 && r7.pbc > 0.06 && r10.epl > 0.06 && r10.pbc > 0.06, '7-9 cm: epl ' + pc0(r7.epl) + ', pbc ' + pc0(r7.pbc) + '; 10-12 cm: epl ' + pc0(r10.epl) + ', pbc ' + pc0(r10.pbc));
  ok('ccc is closer to Monte Carlo than epl and pbc in lung', Math.abs(r7.ccc) < Math.abs(r7.epl) / 2 && Math.abs(r10.ccc) < Math.abs(r10.pbc) / 2, 'ccc ' + (100 * r7.ccc).toFixed(1) + '% and ' + (100 * r10.ccc).toFixed(1) + '% from MC');
  ok('ccc within 6% of MC (lung/water ratio) in lung and behind it', regs.every(r => Math.abs(rel[r[0]].ccc) < 0.06), regs.map(r => (100 * rel[r[0]].ccc).toFixed(1) + '%').join(', '));
  const pw = n => pen28(prof(gL, n, 9, 11));
  const penWater = a => pen28(prof(gW, Wt[a], 9, 11));
  const pew = penWater('epl'), ppw = penWater('pbc');
  const pe = pw(L.epl), pcc = pw(L.ccc), pm = pw(mcL.dose), pww = pen28(prof(gW, Wt.ccc, 9, 11)), pmw = pen28(prof(gW, mcW.dose, 9, 11));
  console.log('     20-80% penumbra at 9-11 cm depth (mm): epl ' + f1(10 * pe) + ', pbc ' + f1(10 * pw(L.pbc)) + ', ccc ' + f1(10 * pcc) + ', MC ' + f1(10 * pm) + '; water: ccc ' + f1(10 * pww) + ', MC ' + f1(10 * pmw));
  ok('penumbra in lung: epl and pbc do not widen, ccc and MC do', pe < pew * 1.1 && pw(L.pbc) < ppw * 1.1 && pcc > pww * 1.2 && pm > pmw * 1.3, 'widening factors epl ' + f2(pe / pew) + ', pbc ' + f2(pw(L.pbc) / ppw) + ', ccc ' + f2(pcc / pww) + ', MC ' + f2(pm / pmw));
  const mcT = stored('tumour');
  if (mcT) {
    const gT = phantom(0.25, [{ y0: 5, y1: 15, rho: 0.26 }], [{ y: 10, r: 1, rho: 1 }], {}), T2 = {};
    for (const a of ['epl', 'pbc', 'ccc']) T2[a] = run(gT, a, { width: 3, isoDepth: 10 });
    const inD = (g, d) => { let s = 0, c = 0; for (let iy = 0; iy < g.ny; iy++) for (let ix = 0; ix < g.nx; ix++) if (Math.hypot((ix + 0.5) * g.h - g.W / 2, (iy + 0.5) * g.h - g.ys - 10) < 0.8) { s += d[iy * g.nx + ix]; c++; } return s / c; };
    const m = inD(gT, mcT.dose), res = {}; for (const a of ['epl', 'pbc', 'ccc']) res[a] = inD(gT, T2[a]) / m - 1;
    console.log('     small water-density tumour (r 1 cm) in the lung, mean dose of the inner 0.8 cm: MC ' + f1(m) + ' cGy (' + mcT.hist + ' histories); epl ' + pc0(res.epl) + ', pbc ' + pc0(res.pbc) + ', ccc ' + pc0(res.ccc) + ' from MC');
    ok('tumour in lung: epl and pbc overestimate by more than 2%, ccc is closer to MC than both', res.epl > 0.02 && res.pbc > 0.02 && Math.abs(res.ccc) < Math.min(res.epl, res.pbc));
  } else console.log('     (no stored tumour reference; run: node tools/tpsc_mcrun.mjs tumour 1500000)');
} else console.log('     (no stored Monte Carlo references; run: node tools/tpsc_mcrun.mjs lung 1500000 and lungwater)');
{
  const off = run(gL, 'ccc', { width: 3, isoDepth: 10, settings: { hetero: 0 } }), offE = run(gL, 'epl', { width: 3, isoDepth: 10, settings: { hetero: 0 } });
  let mx = 0; for (let i = 0; i < off.length; i++) if (gL.rho[i] > 0.05) mx = Math.max(mx, Math.abs(off[i] - Wt.ccc[i]));
  ok('heterogeneity correction off: dose in the patient equals the all-water dose (ccc)', mx < 0.3, 'largest difference ' + f2(mx) + ' cGy');
  ok('heterogeneity off: epl equals water at 12 cm', Math.abs(axisAt(gL, offE, 12) - axisAt(gW, Wt.epl, 12)) < 0.3);
  const p1 = run(gL, 'ccc', { width: 3, isoDepth: 10, settings: { hetero: 1 } });
  ok('path length only (ccc) is close to epl, full correction is not', Math.abs(blk(gL, p1, 7, 9, 0.5) / blk(gL, L.epl, 7, 9, 0.5) - 1) < 0.03 && blk(gL, L.ccc, 7, 9, 0.5) < 0.92 * blk(gL, p1, 7, 9, 0.5));
}

// 5. bone
console.log('--- bone');
{
  const gB = phantom(0.25, [{ y0: 5, y1: 8, rho: 1.7 }], [], {}), gB0 = phantom(0.25, [], [], {}), B = {};
  for (const a of ['epl', 'pbc', 'ccc']) B[a] = run(gB, a, { width: 6, isoDepth: 10 });
  const w = run(gB0, 'ccc', { width: 6, isoDepth: 10 });
  const d = (a, b) => Math.abs(blk(gB, B[a], 10, 12, 1) / blk(gB, B[b], 10, 12, 1) - 1);
  console.log('     behind 3 cm of bone (rho 1.7), 10-12 cm: epl ' + f1(blk(gB, B.epl, 10, 12, 1)) + ', pbc ' + f1(blk(gB, B.pbc, 10, 12, 1)) + ', ccc ' + f1(blk(gB, B.ccc, 10, 12, 1)) + ', water ' + f1(blk(gB, w, 10, 12, 1)));
  ok('behind bone epl, pbc and ccc agree within 6%', d('epl', 'ccc') < 0.06 && d('pbc', 'ccc') < 0.06, 'epl-ccc ' + (100 * d('epl', 'ccc')).toFixed(1) + '%, pbc-ccc ' + (100 * d('pbc', 'ccc')).toFixed(1) + '%');
  ok('bone shields: dose behind bone below water', blk(gB, B.ccc, 10, 12, 1) < 0.97 * blk(gB0, w, 10, 12, 1));
  const dm = run(gB, 'ccc', { width: 6, isoDepth: 10, settings: { doseTo: 0 } }), dw = run(gB, 'ccc', { width: 6, isoDepth: 10, settings: { doseTo: 1 } }), spr = T.stoppingRatios('x6');
  console.log('     water-to-medium stopping-power ratio of bone from the engine tables: ' + spr.bone.toFixed(3) + ', lung ' + spr.lung.toFixed(3));
  ok('dose to medium in bone is below dose to water by the stopping-power ratio', blk(gB, dm, 5.5, 7.5, 1) / blk(gB, dw, 5.5, 7.5, 1) < 1 / 1.05 && blk(gB, dm, 5.5, 7.5, 1) / blk(gB, dw, 5.5, 7.5, 1) > 1 / (spr.bone + 0.01) && spr.bone > 1.03 && spr.bone < 1.15, 'medium/water ' + (blk(gB, dm, 5.5, 7.5, 1) / blk(gB, dw, 5.5, 7.5, 1)).toFixed(3) + ' for density 1.7; the engine bone (about 1.8) gives ' + (1 / spr.bone).toFixed(3));
}

// 6. air gap
console.log('--- air gap (2 cm of air at 6 to 8 cm depth, 5 cm strip)');
{
  const gA = phantom(0.25, [{ y0: 6, y1: 8, rho: 0.001 }], [], {}), A = {};
  for (const a of ['epl', 'pbc', 'ccc']) A[a] = run(gA, a, { width: 5, isoDepth: 10 });
  const w = run(gW, 'ccc', { width: 5, isoDepth: 10 });
  const near = (g, d, z) => blk(g, d, z, z + 0.4, 0.5);
  console.log('     dose just after the gap (8.0-8.4 cm) and 1.5 cm after (9.5-9.9 cm), cGy: epl ' + f1(near(gA, A.epl, 8)) + ' / ' + f1(near(gA, A.epl, 9.5)) + ', pbc ' + f1(near(gA, A.pbc, 8)) + ' / ' + f1(near(gA, A.pbc, 9.5)) + ', ccc ' + f1(near(gA, A.ccc, 8)) + ' / ' + f1(near(gA, A.ccc, 9.5)));
  ok('re-build-up: just after the gap ccc is more than 4% below epl, 1.5 cm later within 3%', near(gA, A.ccc, 8) < 0.96 * near(gA, A.epl, 8) && Math.abs(near(gA, A.ccc, 9.5) / near(gA, A.epl, 9.5) - 1) < 0.03, 'ccc/epl ' + f2(near(gA, A.ccc, 8) / near(gA, A.epl, 8)) + ' then ' + f2(near(gA, A.ccc, 9.5) / near(gA, A.epl, 9.5)));
  ok('ccc dose before the gap is below the all-water dose (lost backscatter)', near(gA, A.ccc, 5.4) < 0.985 * near(gW, w, 5.4), f1(near(gA, A.ccc, 5.4)) + ' vs ' + f1(near(gW, w, 5.4)));
}

// 7. settings that teach
console.log('--- settings');
{
  const pg = {}; for (const gr of [2.5, 5, 10]) pg[gr] = 10 * pen(rowOf(gW, run(gW, 'ccc', { width: 5, isoDepth: 10, settings: { grid: gr } }), 10));
  ok('a coarser grid widens the penumbra', pg[5] > pg[2.5] + 0.5 && pg[10] > pg[5] + 2, 'penumbra at grid 2.5, 5, 10 mm: ' + f1(pg[2.5]) + ', ' + f1(pg[5]) + ', ' + f1(pg[10]) + ' mm');
  const ps = {}, os = {}; for (const s of [0.5, 4, 8]) { const d = run(gW, 'ccc', { width: 5, isoDepth: 10, settings: { srcSize: s } }), d2 = run(gW, 'ccc', { width: 0.6, isoDepth: 10, settings: { srcSize: s } }); ps[s] = 10 * pen(rowOf(gW, d, 10)); os[s] = axisAt(gW, d2, 10, 0.15); }
  ok('a larger source widens the penumbra and lowers the small-field output', ps[4] > ps[0.5] + 1 && ps[8] > ps[4] + 1 && os[8] < 0.85 * os[0.5], 'penumbra ' + [0.5, 4, 8].map(s => f1(ps[s])).join(', ') + ' mm; 0.6 cm strip axis dose ' + [0.5, 4, 8].map(s => f1(os[s])).join(', ') + ' cGy for source 0.5, 4, 8 mm');
  const out = {}; for (const mt of [0.5, 1.5, 5]) { const d = run(gW, 'ccc', { width: 5, isoDepth: 10, settings: { mlcT: mt, jawMargin: 3 } }); out[mt] = blk(gW, d, 9.5, 10.5, 0.4, 4.2); }
  ok('raising MLC transmission raises the dose just outside the field (under the leaves)', out[5] > out[0.5] * 1.25 && out[5] > out[1.5] && out[1.5] > out[0.5], 'dose 4.2 cm off axis at 10 cm: ' + [0.5, 1.5, 5].map(m => f2(out[m])).join(', ') + ' cGy for 0.5, 1.5, 5 %');
  const jt = {}; for (const t of [0.8, 5]) jt[t] = blk(gW, run(gW, 'ccc', { width: 5, isoDepth: 10, settings: { jawT: t } }), 9.5, 10.5, 0.4, 12);
  ok('raising jaw transmission raises the dose far outside the field', jt[5] > 1.5 * jt[0.8], f2(jt[0.8]) + ' to ' + f2(jt[5]) + ' cGy at 12 cm off axis');
  const hh = {}; for (const v of [0.9, 1, 1.1]) { const d = run(gW, 'ccc', { width: 5, isoDepth: 10, settings: { hard: v, tune: 0 } }); hh[v] = axisAt(gW, d, 20, 0.3) / axisAt(gW, d, 10, 0.3); }
  ok('harder spectrum: slower fall of the depth dose', hh[1.1] > hh[1] && hh[1] > hh[0.9], 'D20/D10 ' + [0.9, 1, 1.1].map(v => f2(hh[v])).join(', '));
  const k = {}; for (const v of [0.5, 1, 3]) k[v] = 10 * pen(rowOf(gW, run(gW, 'ccc', { width: 5, isoDepth: 10, settings: { kernW: v, tune: 0 } }), 10));
  ok('wider primary kernel: wider penumbra', k[3] > k[1] && k[1] > k[0.5] - 0.01, 'penumbra ' + [0.5, 1, 3].map(v => f1(k[v])).join(', ') + ' mm');
  const sa = {}; for (const v of [0, 1, 2]) sa[v] = axisAt(gW, run(gW, 'ccc', { width: 10, isoDepth: 10, settings: { scatA: v, tune: 0 } }), 10, 0.3);
  ok('scatter amplitude raises the dose of a large field', sa[2] > sa[1] && sa[1] > sa[0], [0, 1, 2].map(v => f1(sa[v])).join(', ') + ' cGy');
  const ec = {}; for (const v of [0, 30]) ec[v] = [0.1, 5].map(z => axisAt(gW, run(gW, 'ccc', { width: 5, isoDepth: 10, settings: { econA: v } }), z, 0.3));
  ok('electron contamination fills in the surface dose and not the dose at 5 cm', ec[30][0] > ec[0][0] * 1.3 && Math.abs(ec[30][1] / ec[0][1] - 1) < 0.01, 'surface ' + f1(ec[0][0]) + ' to ' + f1(ec[30][0]) + ' cGy; at 5 cm ' + f1(ec[0][1]) + ' to ' + f1(ec[30][1]));
  const cal = axisAt(gW, run(gW, 'ccc', { width: 5, isoDepth: 10, settings: { cal: 1.02 } }), 10, 0.3) / axisAt(gW, run(gW, 'ccc', { width: 5, isoDepth: 10 }), 10, 0.3);
  ok('output calibration scales every dose', Math.abs(cal - 1.02) < 0.001, 'ratio ' + cal.toFixed(4));
  const cd = axisAt(gW, run(gW, 'ccc', { width: 5, isoDepth: 10, settings: { calDepth: 10 } }), 10, 0.3) / axisAt(gW, run(gW, 'ccc', { width: 5, isoDepth: 10 }), 10, 0.3);
  const want = T.reference('x6', 0, T.defaults('x6').calDepth, 5, 100) / T.reference('x6', 0, 10, 5, 100);
  ok('calibration depth: the same cGy/MU entered at 10 cm gives the dose ratio of the two depths', Math.abs(cd - want) < 0.01 * want, 'ratio ' + cd.toFixed(3) + ' vs ' + want.toFixed(3));
  const sd = {}; for (const v of [80, 120]) { const d = run(gW, 'ccc', { width: 5, isoDepth: 10, settings: { srcDist: v } }); sd[v] = axisAt(gW, d, 15, 0.3) / axisAt(gW, d, 5, 0.3); }
  ok('inverse-square source distance tilts the depth dose', sd[80] < sd[120], 'D15/D5 ' + f2(sd[80]) + ' (80 cm) vs ' + f2(sd[120]) + ' (120 cm)');
  const ov = run(gL, 'ccc', { width: 3, isoDepth: 10, settings: { ovThresh: 0.5, ovValue: 1 } });
  ok('density override: lung overridden to water gives the water dose', Math.abs(blk(gL, ov, 10, 12, 0.5) / blk(gW, Wt.ccc, 10, 12, 0.5) - 1) < 0.03);
  const ct = run(gW, 'epl', { width: 5, isoDepth: 10, settings: { ctOffset: 50 } }), ct0 = run(gW, 'epl', { width: 5, isoDepth: 10 }), rr = blk(gW, ct, 18, 20, 0.5) / blk(gW, ct0, 18, 20, 0.5);
  ok('CT offset +50 HU lowers the dose at 19 cm by 2 to 6%', rr < 0.98 && rr > 0.94, f2(100 * (rr - 1)) + '%');
  const w60 = run(gW, 'ccc', { width: 10, isoDepth: 10 }, j => { j.beams[0].wedge = 60; j.beams[0].wedgeDir = 1; }), w0 = run(gW, 'ccc', { width: 10, isoDepth: 10 });
  const wr = rowOf(gW, w60, 10), at = x => wr.find(p => p[0] > x)[1], wf = axisAt(gW, w60, 10) / axisAt(gW, w0, 10);
  ok('wedge: thick end on the +x side, central-axis factor 0.2 to 0.7 for 60 degrees', at(3) < 0.7 * at(-3) && wf > 0.2 && wf < 0.7, 'ratio of the two sides ' + f2(at(3) / at(-3)) + ', wedge factor ' + f2(wf));
  const nn = T.compute(job(gW, 'ccc', { width: 5, isoDepth: 10 }));
  ok('compute returns dose, unc, ms, notes', nn.dose instanceof Float32Array && nn.unc === null && nn.ms >= 0 && Array.isArray(nn.notes) && nn.notes.length > 0);
}

// 8. Monte Carlo
console.log('--- Monte Carlo');
{
  const g = phantom(0.5, [{ y0: 5, y1: 8, rho: 1.7 }], [], {}), j = job(g, 'mc', { width: 5, isoDepth: 10, settings: { mcHist: 120000, mcUnc: 3 } });
  const t0 = performance.now(), h = T.mcStart(j); let r, n = 0, slow = 0, last = performance.now();
  do { r = h.step(30); n++; const t = performance.now(); if (t - last > 400) slow++; last = t; } while (!r.done && n < 5000);
  ok('mcStart runs in slices and finishes', r.done && r.histories > 0 && r.dose instanceof Float32Array && r.unc instanceof Float32Array, n + ' calls, ' + r.histories + ' histories, mean uncertainty ' + f1(100 * r.meanUnc) + '%, ' + ((performance.now() - t0) / 1000).toFixed(0) + ' s, ' + slow + ' slices over 400 ms');
  // The first run above includes water calibration. After calibration, use common histories
  // for the two reporting conventions so the ratio measures conversion, not sampling noise.
  const dm = r.dose, paired = doseTo => {
    BL.B.seed(261226);
    return T.compute(job(g, 'mc', { width: 5, isoDepth: 10, settings: { mcHist: 120000, mcUnc: 3, doseTo } }));
  };
  const medium = paired(0), water = paired(1);
  const ref = T.compute(job(g, 'ccc', { width: 5, isoDepth: 10, settings: { doseTo: 0 } })).dose;
  const m = blk(g, dm, 9, 11, 1), c = blk(g, ref, 9, 11, 1);
  ok('MC dose at 9 to 11 cm behind bone is within 8% of ccc (calibrated in water)', Math.abs(m / c - 1) < 0.08, 'MC ' + f1(m) + ', ccc ' + f1(c) + ' cGy');
  const rb = blk(g, water.dose, 5.5, 7.5, 1) / blk(g, medium.dose, 5.5, 7.5, 1);
  ok('paired local bone scores use equal histories and agree with the engine stopping-power conversion',
    medium.histories > 0 && medium.histories === water.histories && Math.abs(rb / T.stoppingRatios('x6').bone - 1) < 1e-5,
    medium.histories + ' and ' + water.histories + ', ratio ' + rb.toFixed(7));
  ok('MC dose to water in bone is above dose to medium by about the stopping-power ratio', rb > 1.02 && rb < 1.2, 'ratio ' + rb.toFixed(3) + ' (stopping-power ratio ' + T.stoppingRatios('x6').bone.toFixed(3) + '; paired histories)');
  if (mcW) { const m1 = blk(gW, mcW.dose, 9, 11, 0.5) / 100, rf = T.reference('x6', 0, 10, 3, 90); ok('stored MC water run: dose at 10 cm (3 cm strip, SSD 90) agrees with the beam model within 3%', Math.abs(m1 / rf - 1) < 0.03, 'MC ' + m1.toFixed(4) + ' cGy/MU, beam model ' + rf.toFixed(4)); }
}

// 8b. Monte Carlo through a pool of worker threads (Node worker_threads stand in for browser Workers)
console.log('--- Monte Carlo worker pool');
{
  const { Worker } = await import('node:worker_threads');
  const engine = readFileSync(new URL('../src/engine.js', import.meta.url), 'utf8');
  const code = "const { parentPort } = require('node:worker_threads'); globalThis.self = globalThis; self.postMessage = (m, t) => parentPort.postMessage(m, t); " + engine + '\n' + T._.WORKER_TPS + '\nparentPort.on("message", m => self.onmessage({ data: m }));';
  T._.setPool(() => { const w = new Worker(code, { eval: true }); w.unref(); return { postMessage: (m, t) => w.postMessage(m, t), set onmessage(f) { w.on('message', d => f({ data: d })); }, set onerror(f) { w.on('error', f); } }; }, 3);
  const g = phantom(0.5, [{ y0: 5, y1: 8, rho: 1.7 }], [], {}), j = job(g, 'mc', { width: 5, isoDepth: 10, settings: { mcHist: 400000, mcUnc: 1, mcGrid: 10 } });
  const t0 = performance.now(), h = T.mcStart(j); let r, calls = 0, maxCall = 0;
  for (;;) { const t1 = performance.now(); r = h.step(10); calls++; maxCall = Math.max(maxCall, performance.now() - t1); if (r.done) break; await new Promise(res => setTimeout(res, 5)); }
  const ref = T.compute(job(g, 'ccc', { width: 5, isoDepth: 10 })).dose, m = blk(g, r.dose, 9, 11, 1), c = blk(g, ref, 9, 11, 1);
  ok('pool: finishes, calls return at once, runs on workers', r.done && r.workers === 3 && maxCall < 150 && r.histories >= 400000, r.histories + ' histories on ' + r.workers + ' workers in ' + ((performance.now() - t0) / 1000).toFixed(0) + ' s, longest call ' + maxCall.toFixed(0) + ' ms, scoring grid ' + r.scoringGrid + ' mm, mean uncertainty ' + f1(100 * r.meanUnc) + '%');
  ok('pool: dose behind bone within 8% of ccc', Math.abs(m / c - 1) < 0.08, 'MC ' + f1(m) + ', ccc ' + f1(c) + ' cGy');
}

// 9. gamma and dvh
console.log('--- gamma and DVH');
{
  const a = run(gW, 'ccc', { width: 5, isoDepth: 10 }), b = Float32Array.from(a, v => v * 1.02), c = Float32Array.from(a, v => v * 1.04);
  const g1 = T.gamma(a, b, gW, { dd: 3, dta: 2 }), g2 = T.gamma(a, c, gW, { dd: 3, dta: 2 }), g3 = T.gamma(a, c, gW, { dd: 2, dta: 1 }), g0 = T.gamma(a, a, gW, { dd: 3, dta: 2 });
  ok('gamma: identical doses pass 100%, +2% passes 3%/2 mm, +4% fails 2%/1 mm', g0.pass === 100 && g1.pass > 99 && g3.pass < 100 && g2.pass > g3.pass, 'pass rates ' + f1(g0.pass) + ', ' + f1(g1.pass) + ', ' + f1(g2.pass) + ', ' + f1(g3.pass) + '%');
  const shift = new Float32Array(a.length); for (let iy = 0; iy < gW.ny; iy++) for (let ix = 0; ix < gW.nx - 4; ix++) shift[iy * gW.nx + ix] = a[iy * gW.nx + ix + 1];
  const gs = T.gamma(a, shift, gW, { dd: 3, dta: 2 }), gt = T.gamma(a, shift, gW, { dd: 3, dta: 2, local: true, cut: 20 });
  ok('gamma: a 2.5 mm shift passes 3%/3 mm and fails 1%/1 mm', T.gamma(a, shift, gW, { dd: 3, dta: 3 }).pass > 97 && T.gamma(a, shift, gW, { dd: 1, dta: 1 }).pass < 90, '3%/3 mm ' + f1(T.gamma(a, shift, gW, { dd: 3, dta: 3 }).pass) + '%, 3%/2 mm ' + f1(gs.pass) + '%, 1%/1 mm ' + f1(T.gamma(a, shift, gW, { dd: 1, dta: 1 }).pass) + '%, local 3%/2 mm ' + f1(gt.pass) + '%');
  const d = Float32Array.from({ length: 1000 }, (_, i) => i / 10), mask = new Uint8Array(1000).fill(1), v = T.dvh(d, mask, 50);
  ok('dvh: uniform dose ramp gives a straight cumulative histogram, D50 = 50, mean 49.95', Math.abs(v.dAt(50) - 50) < 0.5 && Math.abs(v.vAt(25) - 75) < 0.5 && Math.abs(v.mean - 49.95) < 0.01 && v.pts[0][1] === 100, 'D50 ' + v.dAt(50).toFixed(2) + ', V25 ' + v.vAt(25).toFixed(1) + '%');
}
console.log(fails ? '\n' + fails + ' CHECK(S) FAILED' : '\nall checks passed');
process.exit(fails ? 1 : 0);
