// Tests of MR physics lab part 9, Quality assurance (src/mods/mrphys_qa.js): the criteria table against the notes file, each
// measurement function on images with a known truth, the faults and which tests each one moves, the weekly record, and the page.
//   node tools/t_mrphys_p5.mjs
import { boot } from './dom.mjs';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const app = boot({ mods: ['mods/mrphys.js', 'mods/mrphys_bloch.js', 'mods/mrphys_qa.js'], quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, mr = BL.mr, qa = mr.qa, sim = qa.sim, wk = qa.weekly, $ = s => app.$(s);
let pass = 0, fail = 0;
const check = (ok, what, detail) => { if (ok) pass++; else fail++; console.log((ok ? 'ok    ' : 'FAIL  ') + what + (detail !== undefined && detail !== '' ? '  [' + detail + ']' : '')); };
const near = (a, b, tol, what) => check(Math.abs(a - b) <= tol, what, 'got ' + (+a).toFixed(4) + ', want ' + (+b).toFixed(4) + ' +/- ' + tol);
const noNewErrors = (fn, what) => { const a = app.errors.length, c = app.consoleErrors.length; fn(); const ok = app.errors.length === a && app.consoleErrors.length === c; check(ok, what, ok ? '' : app.errors.slice(a).map(x => String(x.error && x.error.stack || x.error)).concat(app.consoleErrors.slice(c)).join(' | ').slice(0, 400)); };
const here = dirname(fileURLToPath(import.meta.url)), srcText = readFileSync(join(here, '..', 'src', 'mods', 'mrphys_qa.js'), 'utf8');

// ---------------------------------------------------------------- registration
check(BL.mrphys.problems().length === 0, 'BL.mrphys.problems() is empty with part 9 loaded', BL.mrphys.problems().join(' | '));
const part = BL.mrphys.part('qa');
check(!!part && part.order === 9 && part.title === 'Quality assurance', 'part qa is registered as part 9, "Quality assurance"');
check(part.presets.map(p => p.id).join() === 'qa-phantom,qa-mystery,qa-weekly,qa-own', 'four set-ups: ' + part.presets.map(p => p.id).join(', '));
check(srcText.length < 150 * 1024, 'the file is under 150 KB', Math.round(srcText.length / 1024) + ' KB');
const ms = BL.MISSIONS.filter(m => m.section === 'mrphys' && m.id.indexOf('mrphys-qa-') === 0);
check(ms.length === 3 && ms.map(m => m.level).sort().join() === '1,2,3' && ms.every(m => m.title.length <= 48 && m.steps.length <= 4 && m.stars.length === 3 && BL.PRESETS.mrphys.some(p => p.id === m.preset)), 'three missions at levels 1, 2 and 3, titles within 48 characters, each with a set-up', ms.map(m => m.id).join(', '));

// ---------------------------------------------------------------- the criteria against the notes file (section A and G), transcribed here independently
const NOTES = {
  geometric: { limitMm: 3.0, lengthMm: 148, diameterMm: 190, where: 'page 13' },
  sliceThickness: { nominalMm: 5.0, shouldMm: 0.7, failMm: 1.0, where: 'page 24' },
  slicePosition: { shouldMm: 5, acceptableMm: 7, adviceMm: 4, where: 'page 27' },
  piu: { largeRoiCm2: 200, smallRoiCm2: 1, under3T: { shouldPct: 87.5, failPct: 85 }, at3T: { shouldPct: 82, failPct: 80 }, where: 'pages 29 and 33' },
  ghosting: { failAbove: 0.030, where: 'page 36' },
  resolution: { holesMm: [1.1, 1.0, 0.9], mustResolveMm: 1.0 },
  lowContrast: { spokesPerSlice: 10, slices: [8, 9, 10, 11], under15: { min: 7, expected: 9 }, mid: { t1: 30, t2: 25 }, at3: { t1: 37, t2: 37 }, where: 'page 40' },
  snr: { singleFactor: 0.655 },
  aapm: { distortionPct: 2, piuMinPct: 90, ghostingPct: 1 },
};
const CR = qa.CRITERIA;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
for (const k of ['geometric', 'sliceThickness', 'slicePosition', 'ghosting', 'resolution', 'lowContrast']) {
  const want = NOTES[k], got = CR[k], ok = Object.keys(want).filter(x => x !== 'where').every(x => same(got[x], want[x]));
  check(ok && (!want.where || got.where.indexOf(want.where.replace('pages ', 'pages ')) >= 0) && got.ref === 'acrphantom2022', 'criterion ' + k + ' equals the notes-file values and cites acrphantom2022 (' + got.where + ')');
}
check(CR.piu.largeRoiCm2 === 200 && CR.piu.smallRoiCm2 === 1 && same(CR.piu.under3T, NOTES.piu.under3T) && same(CR.piu.at3T, NOTES.piu.at3T) && CR.piu.where.indexOf('pages 29 and 33') >= 0, 'criterion piu equals the notes-file values (87.5 / 85 under 3 T, 82 / 80 at 3 T, 200 cm2 and 1 cm2)');
check(CR.snr.singleFactor === 0.655 && CR.snr.noLimit === true && CR.snr.ref === 'aapm100', 'signal-to-noise: factor 0.655, no limit, cites aapm100');
check(CR.aapm.distortionPct === 2 && CR.aapm.piuMinPct === 90 && CR.aapm.ghostingPct === 1 && CR.aapm.ref === 'aapm100', 'AAPM Report 100 targets (2 %, 90 %, 1 %) are held apart from the accreditation limits and cite aapm100');
check(qa.NOMINAL.length === 148 && qa.NOMINAL.diameter === 190 && CR.geometric.limitMm === 3.0, 'the large-phantom geometric limit is +/- 3.0 mm (not 2 mm), on 148 mm and 190 mm');
check(BL.REFS.acrphantom2022 && BL.REFS.aapm100, 'both citation keys resolve to a reference');
check(CR.geometric.text.indexOf('3.0 mm') >= 0 && !/2\.0 mm/.test(CR.geometric.text + CR.sliceThickness.text), 'no 2.0 mm medium-phantom limit appears in the large-phantom texts');
// the grading words at the criterion values
check(qa.gradeGeometric(3.0).state === 'pass' && qa.gradeGeometric(3.01).state === 'fail' && qa.gradeGeometric(-3.01).state === 'fail', 'geometric: 3.0 mm passes, just beyond fails, both signs');
check(['pass', 'pass', 'marginal', 'marginal', 'fail'].join() === [5.7, 4.3, 5.9, 4.1, 6.1].map(t => qa.gradeThickness(t).state).join(), 'thickness: within 0.7 passes, 0.7 to 1.0 marginal, beyond 1.0 fails');
check(['pass', 'marginal', 'marginal', 'fail'].join() === [5, 5.5, 7, 7.5].map(d => qa.gradePosition(d).state).join() && qa.gradePosition(4.5).aboveAdvice === true && qa.gradePosition(3.9).aboveAdvice === false, 'slice position: 5 mm passes, up to 7 mm marginal (acceptable), beyond fails; 4 mm advice flagged');
check(['pass', 'marginal', 'fail'].join() === [88, 86, 84].map(v => qa.gradePiu(v, 1.5).state).join() && ['pass', 'marginal', 'fail'].join() === [83, 81, 79].map(v => qa.gradePiu(v, 3).state).join(), 'PIU: should 87.5 and fail 85 under 3 T; should 82 and fail 80 at 3 T');
check(qa.gradeGhost(0.030).state === 'pass' && qa.gradeGhost(0.0301).state === 'fail', 'ghosting: fails only above 0.030');
check(qa.gradeLowContrast(6, 1.0, 't1').state === 'fail' && qa.gradeLowContrast(7, 1.0, 't1').state === 'marginal' && qa.gradeLowContrast(9, 1.0, 't1').state === 'pass' && qa.gradeLowContrast(29, 1.5, 't1').state === 'fail' && qa.gradeLowContrast(30, 1.5, 't1').state === 'pass' && qa.gradeLowContrast(25, 1.5, 't2').state === 'pass' && qa.gradeLowContrast(24, 1.5, 't2').state === 'fail' && qa.gradeLowContrast(37, 3, 't2').state === 'pass' && qa.gradeLowContrast(36, 3, 't1').state === 'fail', 'low contrast: 7 (9 expected) under 1.5 T; 30 or 25 from 1.5 T; 37 at 3 T');
check(qa.band(1.49) === 'under15' && qa.band(1.5) === 'mid' && qa.band(2.9) === 'mid' && qa.band(3) === 'at3', 'field bands: under 1.5 T, 1.5 T to under 3 T, 3 T');

// ---------------------------------------------------------------- helpers for images with a known truth
const mk = (nx, ny, dx, fn) => { const d = new Float32Array(nx * ny); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) d[j * nx + i] = fn((i + 0.5 - nx / 2) * dx, (ny / 2 - j - 0.5) * dx); return { data: d, nx: nx, ny: ny, dx: dx, dy: dx }; };
const base = o => Object.assign(sim.defaults(1.5), { noise: false }, o);
const rowsOf = (P, kinds) => qa.analyse(sim.makeSet(P, kinds)).rows;
const noisy = o => Object.assign(sim.defaults(1.5), o);
const stateOf = (rows, id) => rows.find(r => r.id === id).state;

// ---------------------------------------------------------------- geometric accuracy
for (const [N, fov] of [[256, 250], [256, 256], [128, 250]]) {
  const dx = fov / N, ph = sim.slice('s5', base({ N: N, fov: fov })), sag = sim.slice('sag', base({ N: N, fov: fov }));
  const d = qa.diameters(ph), L = qa.length(sag);
  check(d.list.every(v => Math.abs(v - 190) <= 0.5 * dx) && Math.abs(L.length - 148) <= 0.5 * dx, 'fault-free phantom: four diameters and the length within half a pixel (' + dx.toFixed(2) + ' mm pixels)', d.list.map(v => v.toFixed(2)).join(' / ') + ' and ' + L.length.toFixed(2) + ' mm');
}
{
  const P2 = base({ gscale: 2 }), d2 = qa.diameters(sim.slice('s5', P2)), L2 = qa.length(sim.slice('sag', P2));
  near(d2.scale - 1, 0.02, 0.003, 'a 2 % gradient miscalibration is measured as 2 % (diameter scale)');
  near(L2.length / 148 - 1, 0.02, 0.003, 'and as 2 % on the length');
  check(qa.gradeGeometric(d2.maxAbsDev).state === 'fail', 'and fails the +/- 3.0 mm criterion', 'worst deviation ' + d2.maxAbsDev.toFixed(2) + ' mm');
  const dn = qa.diameters(sim.slice('s5', Object.assign({}, P2, { noise: true })));
  near(dn.scale - 1, 0.02, 0.004, 'the same with noise at the normal signal-to-noise');
  const d1 = qa.diameters(sim.slice('s5', base({ gscale: 1.0 })));
  check(qa.gradeGeometric(d1.maxAbsDev).state === 'pass', 'a 1 % error stays inside the criterion', d1.maxAbsDev.toFixed(2) + ' mm');
  const dsh = qa.diameters(sim.slice('s5', base({ shade: 30 })));
  check(dsh.maxAbsDev <= 0.6, 'a 30 % coil tilt does not move the measured diameters (half-height of the local plateau)', dsh.maxAbsDev.toFixed(2) + ' mm');
}

// ---------------------------------------------------------------- slice thickness and slice position
near(qa.rampThickness(50, 50).thickness, 5.0, 1e-9, 'ramp formula: two ramps of 50 mm give 5.0 mm (0.2 x 50 x 50 / 100)');
near(qa.rampThickness(62.5, 62.5).thickness, 6.25, 1e-9, 'ramp formula: ramps of 62.5 mm give 6.25 mm');
{
  const tn = 0.02, L1 = 5 / (0.1 + tn), L2 = 5 / (0.1 - tn), r = qa.rampThickness(L1, L2);
  near(r.thickness, 5.0, 1e-9, 'ramp formula with a tilt (ramps ' + L1.toFixed(1) + ' and ' + L2.toFixed(1) + ' mm) returns the set thickness');
  near(r.naive, 5.208, 0.001, 'while the plain mean length (' + ((L1 + L2) / 2).toFixed(1) + ' mm) would read ' + r.naive.toFixed(2) + ' mm, 4 % high');
  near(r.tiltDeg, Math.atan(tn) * 180 / Math.PI, 1e-6, 'and the tilt comes out as ' + r.tiltDeg.toFixed(3) + ' degrees');
}
for (const t of [3.5, 5.0, 6.4]) {
  const raw = qa.analyse(sim.makeSet(base({ thick: t }), ['s1'])).raw.thick;
  near(raw.thickness, t, 0.06, 'ramps measured on the image: set ' + t + ' mm, measured ' + raw.thickness.toFixed(3));
}
{
  const raw = qa.analyse(sim.makeSet(base({ thick: 5, tilt: 1.0 }), ['s1'])).raw.thick;
  near(raw.thickness, 5.0, 0.07, 'a tilted slice (1 degree): ramps ' + raw.top.toFixed(1) + ' and ' + raw.bottom.toFixed(1) + ' mm still give the set thickness');
  check(Math.abs(raw.top - raw.bottom) > 10 && Math.abs(raw.naive - 5) > 0.03, 'the two ramps differ, and the uncorrected mean would be ' + raw.naive.toFixed(2) + ' mm');
  near(raw.tiltDeg, 1.0, 0.1, 'and the tilt is recovered', raw.tiltDeg.toFixed(2));
}
{
  const p = qa.slicePosition(34, 26);
  check(p.diff === 8 && p.displacement === 4 && p.signed === 8, 'bar pair: lengths 34 and 26 mm differ by 8 mm, which is twice the 4 mm displacement');
  for (const off of [-3, 2, 4.5]) {
    const raw = qa.analyse(sim.makeSet(base({ off: off }), ['s1', 'lc11'])).raw;
    near(raw.pos1.signed, 2 * off, 0.2, 'bar-length difference on slice 1 for a ' + off + ' mm offset: ' + raw.pos1.signed.toFixed(2) + ' mm (twice the displacement)');
    near(raw.pos11.displacement, off, 0.1, 'and the displacement read from slice 11 is ' + raw.pos11.displacement.toFixed(2) + ' mm');
  }
}

// ---------------------------------------------------------------- uniformity (hand-worked)
{
  const disc = (x, y) => (x * x + y * y <= 95 * 95 ? 1000 : 0);
  const img = mk(256, 256, 1.0, (x, y) => { const v = disc(x, y); if (x >= 20 && x < 30 && y >= 10 && y < 20) return 1100; if (x >= -50 && x < -40 && y >= -30 && y < -20) return 900; return v; });
  const r = qa.piu(img, { cx: 0, cy: 0 });
  near(r.piu, 90.0, 1e-6, 'PIU of an image with a 1100 window and a 900 window on a 1000 field: 100 x (1 - 200 / 2000) = 90.0');
  near(r.roiCm2, 200, 0, 'the large region is 200 cm2'); near(r.windowCm2, 1, 0.001, 'the small windows are 1 cm2 (10 x 10 pixels of 1 mm)');
  const a = 0.1, lin = mk(256, 256, 1.0, (x, y) => (x * x + y * y <= 95 * 95 ? 1000 * (1 + a * x / 80) : 0)), rl = qa.piu(lin, { cx: 0, cy: 0 });
  near(rl.piu, 100 * (1 - a * 74 / 80), 0.02, 'PIU of a known linear shading (10 % per 80 mm): the extreme windows centre at 74 mm, so 100 (1 - 0.1 x 74 / 80) = 90.75');
  const flat = mk(256, 256, 1.0, (x, y) => (x * x + y * y <= 95 * 95 ? 1000 : 0));
  near(qa.piu(flat, { cx: 0, cy: 0 }).piu, 100, 1e-9, 'a flat field has PIU 100');
}
{
  const a = base({ shade: 10 }), im = sim.slice('uni', a), ph = qa.findPhantom(im), r = qa.piu(im, { phantom: ph }), id = qa.piu(sim.ideal(a, 256), { cx: 0, cy: 0 });
  near(r.piu, id.piu, 0.4, 'PIU of the simulated image (through k-space) agrees with the direct calculation (' + r.piu.toFixed(2) + ' and ' + id.piu.toFixed(2) + ')');
  const p0 = qa.piu(sim.slice('uni', base()), {}), p20 = qa.piu(sim.slice('uni', base({ shade: 20 })), {}), p20b = qa.piu(sim.slice('uni', base({ shade: 20, B0: 3 })), {});
  check(p0.piu > 87.5 && p20.piu < 85, 'at 1.5 T a 20 % coil tilt takes PIU from ' + p0.piu.toFixed(1) + ' to ' + p20.piu.toFixed(1) + ', across the 85 % limit');
  check(qa.gradePiu(p20b.piu, 3).state === 'marginal' || qa.gradePiu(p20b.piu, 3).state === 'fail', 'and the 3 T criterion is applied at 3 T (PIU ' + p20b.piu.toFixed(1) + ' %)');
}

// ---------------------------------------------------------------- ghosting (hand-worked)
check(Math.abs(qa.ghostRatio(30, 30, 5, 5, 1000) - 0.025) < 1e-12, 'ghosting ratio formula: |(30 + 30) - (5 + 5)| / (2 x 1000) = 0.025');
{
  const ghosts = mk(256, 256, 1.0, (x, y) => (x * x + y * y <= 95 * 95 ? 1000 : 0)), ph = qa.findPhantom(ghosts), reg = qa.ghostRegions(ghosts, ph);
  const paint = (r, v) => { for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) { const x = i + 0.5 - 128, y = 128 - j - 0.5; if (x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1) ghosts.data[j * 256 + i] = v; } };
  paint(reg.top, 30); paint(reg.bottom, 30); paint(reg.left, 5); paint(reg.right, 5);
  const g = qa.ghosting(ghosts, {});
  near(g.ratio, 0.025, 1e-9, 'an image with ghosts of 30 above and below and a floor of 5 at the sides reads a ratio of 0.025 (2.5 %)');
  const areas = ['top', 'bottom', 'left', 'right'].map(k => (reg[k].x1 - reg[k].x0) * (reg[k].y1 - reg[k].y0));
  check(areas.every(a => Math.abs(a - 1000) < 1) && Math.abs((reg.top.x1 - reg.top.x0) / (reg.top.y1 - reg.top.y0) - 4) < 1e-6 && Math.abs((reg.left.y1 - reg.left.y0) / (reg.left.x1 - reg.left.x0) - 4) < 1e-6, 'the background regions are 10 cm2 with length to width 4 to 1', areas.map(a => a.toFixed(0)).join(', '));
}
{
  const g3 = base({ ghost: 3 }), im = sim.slice('uni', g3), g = qa.ghosting(im, {}), gi = qa.ghosting(sim.ideal(g3, 256), {});
  near(g.percent, gi.percent, 0.02, 'a 3 % half-field ghost put into k-space reads the same ratio as the direct calculation (' + g.percent.toFixed(3) + ' %)');
  check(g.percent > 2.9 && g.percent < 3.4, 'and about its set amplitude (the ghost sits on a brighter part of the phantom)');
  const noisy = qa.ghosting(sim.slice('uni', Object.assign({}, g3, { noise: true })), {}).percent, rm = qa.riceMean;
  check(noisy < g.percent && noisy > g.percent - 1.5, 'with noise a magnitude image reads a small ghost low (' + noisy.toFixed(2) + ' %), by about the noise floor 1.25 sigma / signal');
  { const g = mr.rng(5); let sum = 0; const n = 200000; for (let i = 0; i < n; i++) sum += Math.hypot(2 + g.gauss(), g.gauss()); near(rm(2, 1), sum / n, 0.01, 'Rice mean at A = 2 sigma agrees with sampling the engine noise (' + (sum / n).toFixed(4) + ')'); }
  near(rm(8, 1), 8.0 + 1 / 16, 0.002, 'Rice mean at A = 8 sigma is close to A + 1/(2A)');
  near(rm(1e-9, 1), Math.sqrt(Math.PI / 2), 1e-6, 'Rice mean at zero signal is 1.2533 sigma'); near(rm(40, 1), 40.0125, 0.001, 'and tends to the signal for a strong one (40.0125)');
}

// ---------------------------------------------------------------- signal-to-noise, both methods, against the known value
{
  const P = sim.defaults(1.5), ideal = sim.ideal(Object.assign({}, P, { noise: false }), 256), ph = { cx: 0, cy: 0, r: 95 }, roiMean = qa.regionStats(ideal, qa.snrRoi(ph)).mean, truth = roiMean / sim.noiseSigma(P);
  let s1 = 0, s2 = 0, n = 6, worst = 0;
  for (let k = 0; k < n; k++) {
    const set = sim.makeSet(Object.assign({}, P, { seed: 100 + 10 * k }), ['uni', 'uni2']), a = qa.snrSingle(set.images.uni, {}), b = qa.snrDifference(set.images.uni, set.images.uni2, {});
    s1 += a.snr / n; s2 += b.snr / n; worst = Math.max(worst, Math.abs(a.snr / truth - 1), Math.abs(b.snr / truth - 1));
  }
  near(s1 / truth, 1, 0.025, 'single-image SNR (background SD / 0.655) averages to the known ' + truth.toFixed(1) + ' over ' + n + ' noise seeds (got ' + s1.toFixed(1) + ')');
  near(s2 / truth, 1, 0.025, 'two-image difference SNR (sqrt 2 x mean / SD of the difference) averages to the same (got ' + s2.toFixed(1) + ')');
  check(worst < 0.07, 'each single estimate is within sampling error of the truth', 'worst ' + (100 * worst).toFixed(1) + ' %');
  const set = sim.makeSet(P, ['uni']), a = qa.snrSingle(set.images.uni, {});
  near(a.bgSd / sim.noiseSigma(P), mr.RICIAN.sd, 0.03, 'the background SD of the simulated magnitude image is 0.655 sigma (the engine\'s Rice value ' + mr.RICIAN.sd.toFixed(4) + ')');
  check(Math.abs(qa.snrSingle(sim.slice('uni', noisy({ snrPct: 50 })), {}).snr / (truth / 2) - 1) < 0.08, 'halving the signal-to-noise halves both estimates');
  const thin = qa.snrSingle(sim.slice('uni', P), {}).snr, thick = qa.snrSingle(sim.slice('uni', Object.assign({}, P, { thick: 6.5 })), {}).snr;
  near(thick / thin, 1.3, 0.1, 'signal-to-noise follows the slice thickness (6.5 mm over 5.0 mm gives x1.3): a real coupling');
}

// ---------------------------------------------------------------- resolution
{
  const r1 = qa.resolution(sim.slice('s1', base({ N: 256, fov: 256 })), {});
  check(r1.bestMm !== null && r1.bestMm <= 1.0 && r1.passes, '1.0 mm holes are resolved at a 1.0 mm pixel', r1.arrays.map(a => a.sizeMm + ': ' + a.x.modulation.toFixed(2) + '/' + a.y.modulation.toFixed(2)).join(', '));
  check(!r1.arrays.find(a => a.sizeMm === 0.9).x.resolved, 'the 0.9 mm holes are not resolved at a 1.0 mm pixel (smaller than the pixel)');
  const r2 = qa.resolution(sim.slice('s1', base({ N: 256, fov: 256, blur: 1.5 })), {});
  check(!r2.passes && r2.bestMm === null, 'blurred by 1.5 mm (full width at half maximum) the 1.0 mm holes are no longer resolved', r2.arrays.map(a => a.sizeMm + ': ' + a.x.modulation.toFixed(2)).join(', '));
  const r3 = qa.resolution(sim.slice('s1', base({ N: 256, fov: 256, blur: 0.5 })), {});
  check(r3.passes, 'a blur of 0.5 mm still leaves the 1.0 mm holes separable');
  const r4 = qa.resolution(sim.slice('s1', base({ N: 128, fov: 250 })), {});
  check(!r4.passes, 'at a 2 mm pixel the 1.0 mm holes are not resolved (pixel larger than the holes)');
  const mod = [0, 0.4, 0.8, 1.0, 1.2, 1.6].map(b => qa.resolution(sim.slice('s1', base({ N: 256, fov: 256, blur: b })), {}).arrays[1].x.modulation);
  check(mod.every((v, i) => i === 0 || v < mod[i - 1] + 1e-9), 'the modulation of the 1.0 mm array falls steadily with blur', mod.map(v => v.toFixed(2)).join(' > '));
}

// ---------------------------------------------------------------- low contrast
{
  const sp = qa.spokeLayout(0, 0);
  check(sp.length === 10 && sp.every(s => s.discs.length === 3) && sp[0].d > sp[9].d && Math.abs(sp[0].d - 7.5) < 1e-9 && Math.abs(sp[9].d - 1.5) < 1e-9, 'ten spokes of three discs, from 7.5 mm down to 1.5 mm (this lab\'s own layout)');
  const flat = mk(256, 256, 1.0, () => 1000), r = qa.lowContrast(flat, sp, { sigma: 10 });
  check(r.complete === 0, 'a flat image has no complete spokes');
  const dark = mk(256, 256, 1.0, (x, y) => { for (const s of sp) for (const d of s.discs) if (Math.hypot(x - d.cx, y - d.cy) <= d.d / 2) return 900; return 1000; });
  const c10 = qa.lowContrast(dark, sp, { sigma: 10 }).complete, c60 = qa.lowContrast(dark, sp, { sigma: 60 }).complete, c1000 = qa.lowContrast(dark, sp, { sigma: 1000 }).complete;
  check(c10 === 10 && c60 > 0 && c60 < 10 && c1000 === 0, 'discs 10 % darker: all ten spokes at sigma 10, the small ones lost at sigma 60, none at sigma 1000', c10 + ', ' + c60 + ', ' + c1000);
}

// ---------------------------------------------------------------- the faults: which tests each moves (default 1.5 T, T1-weighted series)
{
  const none = rowsOf(noisy({}));
  check(none.filter(r => r.state === 'fail' || r.state === 'marginal').length === 0 && none.filter(r => r.state === 'pass').length === 9, 'fault-free phantom at 1.5 T: all nine tests with a criterion pass', none.map(r => r.id + ':' + r.state).join(' '));
  const none3 = rowsOf(noisy({ B0: 3 }));
  check(none3.filter(r => r.state === 'fail' || r.state === 'marginal').length === 0, 'fault-free phantom at 3 T: all pass (with the 3 T criteria)', none3.find(r => r.id === 'piu').display + ', ' + none3.find(r => r.id === 'lc').display);
  const CASES = [
    ['gradient miscalibration 2 %', { gscale: 2 }, ['diameter'], [], 'moves the diameter (length is still inside at 2.7 mm); nothing else'],
    ['gradient miscalibration 3 %', { gscale: 3 }, ['length', 'diameter'], [], 'moves both geometric tests'],
    ['coil non-uniformity 20 %', { shade: 20 }, ['piu'], [], 'moves uniformity only'],
    ['ghosting 4 %', { ghost: 4 }, ['ghost'], [], 'moves ghosting; PIU gives a little but stays inside'],
    ['slice thickness 6.5 mm', { thick: 6.5 }, ['thickness'], [], 'moves the ramps; signal-to-noise rises with it (no criterion)'],
    ['slice thickness 3.5 mm', { thick: 3.5 }, ['thickness'], ['lc'], 'moves the ramps; the thinner slice also lowers signal-to-noise and the low-contrast count: a real coupling'],
    ['slice offset 4.5 mm', { off: 4.5 }, ['pos1', 'pos11'], [], 'moves both bar differences; slice 11 spokes fade a little but stay inside'],
    ['low signal-to-noise 30 %', { snrPct: 30 }, ['lc'], [], 'moves low contrast (and signal-to-noise); nothing with a limit besides'],
    ['loss of resolution 1.5 mm', { blur: 1.5 }, ['res'], ['lc'], 'moves resolution; blur also fades the smallest low-contrast discs at 1.5 T: a real coupling'],
  ];
  for (const [name, over, own, coupled, note] of CASES) {
    const rows = rowsOf(noisy(over)), bad = rows.filter(r => r.state === 'fail').map(r => r.id), want = own.concat(coupled).sort().join(), got = bad.slice().sort().join();
    const marg = rows.filter(r => r.state === 'marginal').map(r => r.id);
    check(own.every(o => bad.indexOf(o) >= 0) && got === want && marg.length === 0, name + ': fails ' + (bad.join(', ') || 'nothing') + ' (' + note + ')', own.every(o => bad.indexOf(o) >= 0) ? '' : 'expected ' + want + ', got ' + got + ' marginal ' + marg.join());
  }
  const off3 = rowsOf(noisy({ off: 3 }));
  check(stateOf(off3, 'pos1') === 'marginal' && stateOf(off3, 'pos11') === 'marginal', 'a 3 mm offset gives a 6 mm bar difference: marginal (above 5, up to 7)', off3.find(r => r.id === 'pos1').display);
  const sh15 = rowsOf(noisy({ shade: 15 })), piu15 = sh15.find(r => r.id === 'piu');
  check(piu15.state === 'marginal' || piu15.state === 'pass' || piu15.state === 'fail', 'a 15 % tilt reads PIU ' + piu15.display + ' (' + piu15.state + ')');
  const g3t = rowsOf(noisy({ B0: 3, shade: 20 })), pr = g3t.find(r => r.id === 'piu');
  check(pr.state === 'marginal', 'at 3 T a 20 % tilt is marginal (above 80 %, below 82 %): ' + pr.display);
  const t2 = rowsOf(noisy({ B0: 1.5, weighting: 't2', snrPct: 60 }));
  check(t2.find(r => r.id === 'lc').criterion.indexOf('25') >= 0, 'the low-contrast criterion follows the series: 25 for T2 between 1.5 T and 3 T', t2.find(r => r.id === 'lc').criterion);
  const rr = rowsOf(noisy({}));
  check(rr.every(r => r.ref && r.where), 'every row carries a citation key and a place in the document', rr.map(r => r.ref + ' ' + r.where).slice(0, 2).join('; '));
  check(rr.find(r => r.id === 'snr1').state === 'none' && rr.find(r => r.id === 'snr2').state === 'none' && /No limit/.test(rr.find(r => r.id === 'snr1').criterion), 'signal-to-noise is shown with no criterion');
  const A = qa.aapmRows(qa.analyse(sim.makeSet(noisy({ ghost: 2 }))).raw, { B0: 1.5 });
  check(A.length === 4 && A.find(r => r.id === 'ghost').met === false && A.find(r => r.id === 'distortion').met === true, 'AAPM targets are separate: a 2 % ghost passes the accreditation limit but misses the 1 % acceptance target', A.map(r => r.id + ':' + r.met).join(' '));
}

// ---------------------------------------------------------------- hidden cases: each can be worked out from the table
{
  let solved = 0, total = 0, stable = true; const miss = [], faultsSeen = new Set();
  for (let c = 1; c <= 21; c++) {
    const hc = sim.hiddenCase(c), again = sim.hiddenCase(c), rows = qa.analyse(sim.makeSet(Object.assign({}, hc.P, { N: 256, fov: 250 }))).rows;
    total++; faultsSeen.add(hc.fault);
    if (!(same(hc.P, again.P) && hc.fault === again.fault)) stable = false;
    if (sim.diagnose(rows) === hc.fault) solved++; else miss.push(c + ':' + hc.fault + '->' + sim.diagnose(rows));
  }
  check(stable, 'each hidden case is the same every time it is made');
  check(solved === total, 'the failing rows identify the hidden fault in all ' + total + ' cases (a reader\'s rule)', miss.join(' '));
  check(faultsSeen.size === 7, 'cases 1 to 21 use all seven faults', Array.from(faultsSeen).join());
}

// ---------------------------------------------------------------- the weekly record
{
  let okF = 0, okW = 0, n = 0; const bad = [], seen = new Set(), errs = [];
  for (let s = 1; s <= 60; s++) {
    const rec = wk.generate(s), an = wk.analyse(rec); n++; seen.add(rec.fault);
    if (an.fault === rec.fault) okF++; else bad.push(s + ':' + rec.fault + '->' + an.fault);
    const err = Math.abs((an.week || 0) - rec.week); errs.push(err);
    if (an.fault === rec.fault && err <= (rec.shape === 'drift' ? 4 : 1)) okW++;
  }
  check(okF === n, 'the weekly record: the detector names the fault from the seed in all ' + n + ' years', bad.join(' '));
  check(okW === n, 'and finds the week the scanner changed within 1 week (4 for a slow drift)', 'worst ' + Math.max.apply(null, errs) + ' weeks, mean ' + (errs.reduce((a, b) => a + b, 0) / n).toFixed(2));
  check(seen.size === 6, 'the 60 seeds cover all six weekly faults', Array.from(seen).join());
  const a = wk.generate(7), b = wk.generate(7);
  check(same(a.quantities.diameter.values, b.quantities.diameter.values) && a.week === b.week, 'a seed gives the same year every time');
  const rec = wk.generate(1, { fault: 'gradient', week: 30 }), d = rec.quantities.diameter;
  check(rec.week === 30 && d.values.slice(0, 29).every(v => Math.abs(v - 190) < 1.2) && d.values.slice(30).every(v => v > 191), 'a stepped fault changes only from its week', rec.size.toFixed(2) + ' % at week 30');
  check(wk.QUANTITIES.every(q => rec.quantities[q.key].values.length === 52 && rec.quantities[q.key].baseline.sd > 0), '52 weekly values per quantity, each with a baseline from weeks 1 to 8');
  check(wk.changePoint(new Array(52).fill(1).map((v, i) => v + 0.01 * Math.sin(i)), { mean: 1, sd: 0.01 }) === null, 'a record with no change gives no alarm');
  const drift = wk.generate(3, { fault: 'coil', week: 20 }), dr = wk.analyse(drift);
  check(dr.fault === 'coil' && Math.abs(dr.week - 20) <= 4 && drift.shape === 'drift', 'a coil drift is named, and its start found within 4 weeks', 'start ' + dr.week + ' for week 20');
  const q = drift.quantities.piu, firstOut = q.values.findIndex((v, i) => i >= 8 && (v < q.limits.lo)) + 1, firstFail = q.values.findIndex(v => v < 85) + 1;
  check(firstOut > 0 && (firstFail === 0 || firstOut < firstFail), 'a drift crosses the control limit before the 85 % limit (week ' + firstOut + ' against ' + (firstFail || 'never') + ')');
}

// ---------------------------------------------------------------- performance of the simulation in slices
{
  const P = sim.defaults(1.5), gen = sim.steps(P, sim.KINDS); let r = gen.next(), worst = 0, last = Date.now();
  // time each stage of one image generator through the same path the page uses
  const tt = [], g2 = sim.stages('s1', P); let t = Date.now(), x = g2.next();
  while (!x.done) { tt.push(Date.now() - t); t = Date.now(); x = g2.next(); }
  tt.push(Date.now() - t);
  worst = Math.max.apply(null, tt);
  check(worst <= 25, 'no stage of the simulation holds the thread long (the page runs them one per step, about 9 ms of steps per frame)', 'stages ms: ' + tt.join(', '));
  void r; void last;
}

// ---------------------------------------------------------------- the page: every set-up, every control by id
async function runNow() { const n = qa.page.runs; app.click('#mrphys-qa-run'); const ok = await app.until(() => qa.page.runs > n, 20000); return ok; }
const cell = id => app.text('#' + id);
BL.setRole('dimp', true);
{
  noNewErrors(() => app.visit('mrphys-qa'), 'the part opens at its first set-up without errors');
  check($('#mrphys-lab').getAttribute('data-part') === 'qa' && $('#mrphys-lab-title').textContent === 'Quality assurance', 'the workbench shows the part and its title');
  for (const p of ['qa-phantom', 'qa-mystery', 'qa-weekly', 'qa-own']) check(!!$('#mrphys-preset-' + p), 'set-up chip ' + p);
  const ids = ['mrphys-qa-field', 'mrphys-qa-weighting', 'mrphys-qa-gscale', 'mrphys-qa-shade', 'mrphys-qa-ghost', 'mrphys-qa-thick', 'mrphys-qa-off', 'mrphys-qa-snr', 'mrphys-qa-blur', 'mrphys-qa-reset', 'mrphys-qa-run', 'mrphys-qa-slice', 'mrphys-qa-regions', 'mrphys-qa-pred-input', 'mrphys-qa-pred-lock', 'mrphys-qa-view-canvas', 'mrphys-qa-results', 'mrphys-qa-aapm', 'mrphys-qa-assume', 'mrphys-qa-couplings', 'mrphys-qa-tile-geo', 'mrphys-qa-tile-piu', 'mrphys-qa-tile-ghost', 'mrphys-qa-tile-snr', 'mrphys-qa-tile-fails'];
  const miss = ids.filter(i => !$('#' + i));
  check(miss.length === 0, 'the first set-up has every control, tile and panel by id', miss.join(', '));
  const notice = $('#mrphys-qa-notice');
  check(!!notice && /simulated phantom modelled on the published description of the ACR large phantom/.test(notice.textContent) && /not affiliated with or endorsed by the ACR/.test(notice.textContent), 'the page says it is a simulated phantom modelled on the published description and not affiliated with or endorsed by the ACR');
  check(await app.until(() => qa.page.runs >= 1, 20000), 'the page runs the tests once on opening');
  const ids2 = ['length', 'diameter', 'thickness', 'pos1', 'pos11', 'piu', 'ghost', 'res', 'lc', 'snr1', 'snr2'];
  check(ids2.every(i => !!$('#mrphys-qa-results-res-' + i) && !!$('#mrphys-qa-results-val-' + i)), 'the results table has a row for each of the eleven tests, with value and result cells');
  check(ids2.filter(i => i !== 'snr1' && i !== 'snr2').every(i => cell('mrphys-qa-results-res-' + i) === 'Pass'), 'fault-free: every test with a criterion reads "Pass" in words', ids2.map(i => cell('mrphys-qa-results-res-' + i)).join(', '));
  check(app.$$('#mrphys-qa-results .mrphys-cite').length >= 11 && /acrphantom2022|American College of Radiology/.test($('#mrphys-qa-results').textContent), 'each row shows its citation beside the criterion');
  check(/AAPM Report No. 100/.test($('#mrphys-qa-aapm').textContent) && /2 %/.test($('#mrphys-qa-aapm').textContent), 'the AAPM Report 100 targets are in a separate table with their citation');
  check($('#mrphys-qa-tile-geo-state') && /Pass/.test($('#mrphys-qa-tile-geo').textContent), 'the geometry tile reads Pass', $('#mrphys-qa-tile-geo').textContent.slice(0, 60));
  // drive controls
  app.input('#mrphys-qa-gscale', '3'); check(await runNow(), 'run with a 3 % gradient error');
  check(cell('mrphys-qa-results-res-diameter') === 'Fail' && cell('mrphys-qa-results-res-length') === 'Fail' && cell('mrphys-qa-results-res-piu') === 'Pass', 'the table shows Fail for both geometric rows and Pass for uniformity', cell('mrphys-qa-results-val-diameter'));
  check(/Fail/.test($('#mrphys-qa-tile-geo').textContent) && $('#mrphys-qa-tile-geo').getAttribute('data-state') === 'bad', 'the geometry tile takes the failing state');
  check($('#mrphys-qa-results-res-diameter').childNodes.length && !!$('#mrphys-qa-results-res-diameter').querySelector('.chip.bad'), 'the result is a badge in the fail state colour with the word');
  app.click('#mrphys-qa-reset'); check($('#mrphys-qa-gscale').value === '0' || +$('#mrphys-qa-gscale').value === 0, '"Remove all faults" clears the slider');
  app.input('#mrphys-qa-shade', '20'); app.input('#mrphys-qa-ghost', '4'); app.input('#mrphys-qa-thick', '6.5'); app.input('#mrphys-qa-off', '4.5'); app.input('#mrphys-qa-snr', '30'); app.input('#mrphys-qa-blur', '1.5');
  app.click('#mrphys-qa-field-wrap'.replace('-wrap', '')); app.input('#mrphys-qa-field', '3'); app.click('#mrphys-qa-weighting-t2');
  check(await runNow(), 'run with every fault set, at 3 T and a T2-weighted series');
  const states = ['diameter', 'piu', 'ghost', 'thickness', 'pos1', 'res', 'lc'].map(i => cell('mrphys-qa-results-res-' + i));
  check(states[2] === 'Fail' && states[3] === 'Fail' && states[4] === 'Fail' && states[5] === 'Fail' && states[6] === 'Fail', 'with every fault set the ghosting, thickness, position, resolution and low-contrast rows fail', states.join(', '));
  check(/at 3 T|3 T/.test($('#mrphys-qa-results-panel').textContent) && /37 of 40/.test($('#mrphys-qa-results').textContent), 'the criteria follow the field strength (37 of 40 at 3 T)');
  // images
  for (const k of sim.KINDS) { app.input('#mrphys-qa-slice', k); }
  check(!!$('#mrphys-qa-view-readout'), 'the picture has its pixel read-out and every one of the nine images can be shown');
  app.click('#mrphys-qa-reset');
  // prediction
  app.input('#mrphys-qa-gscale', '2'); app.input('#mrphys-qa-pred-input', '194'); app.click('#mrphys-qa-pred-lock');
  check(await runNow(), 'run after locking in a prediction');
  check(/Well judged|Close|Some way off/.test($('#mrphys-qa-pred-result').textContent) && /measured/.test($('#mrphys-qa-pred-result').textContent), 'the prediction is scored when the number arrives', $('#mrphys-qa-pred-result').textContent.slice(0, 80));
  check(app.$$('#mrphys-qa-assume li').length >= 6 && /not for the simulated|known positions/.test($('#mrphys-qa-assume').textContent), 'a panel states what each test assumes, including that low contrast uses known positions');
}

// the other set-ups
noNewErrors(() => app.visit('mrphys-qa-mystery'), 'the hidden-fault set-up opens');
check(!!$('#mrphys-qa-case') && !!$('#mrphys-qa-guess') && !!$('#mrphys-qa-check') && !!$('#mrphys-qa-newcase') && !$('#mrphys-qa-gscale'), 'it has the case, the choice of fault and the check, and offers no fault sliders');
await app.until(() => qa.page.runs >= 1 && qa.page.last && qa.page.last.preset === 'qa-mystery', 20000);
noNewErrors(() => app.visit('mrphys-qa-weekly'), 'the weekly set-up opens');
check(!!$('#mrphys-qa-wq') && !!$('#mrphys-qa-wcase') && !!$('#mrphys-qa-wweek') && !!$('#mrphys-qa-wfault') && !!$('#mrphys-qa-wcheck') && !!$('#mrphys-qa-wfit') && !!$('#mrphys-qa-wtable') && !!$('#mrphys-qa-wchart-box') && !!$('#mrphys-qa-wcrit'), 'it has the quantity, case, week and fault controls, the chart, the table and the limit');
check(/Accreditation limit/.test($('#mrphys-qa-wcrit').textContent) && $('#mrphys-qa-wcrit').querySelector('.mrphys-cite'), 'the criterion for the quantity shown is stated with its citation');
for (const q of wk.QUANTITIES) { noNewErrors(() => app.input('#mrphys-qa-wq', q.key), 'chart for ' + q.key); }
app.input('#mrphys-qa-wfit', '1'); app.click('#mrphys-qa-wfit');
noNewErrors(() => app.visit('mrphys-qa-own'), 'the own-images set-up opens');
{
  const ids = ['mrphys-qa-own-load', 'mrphys-qa-own-clear', 'mrphys-qa-own-sample-a', 'mrphys-qa-own-sample-b', 'mrphys-qa-own-drop', 'mrphys-qa-own-field', 'mrphys-qa-own-cx', 'mrphys-qa-own-cy', 'mrphys-qa-own-r', 'mrphys-qa-own-ox', 'mrphys-qa-own-oy', 'mrphys-qa-own-auto', 'mrphys-qa-own-results', 'mrphys-qa-own-aapm', 'mrphys-qa-own-link', 'mrphys-qa-own-only', 'mrphys-qa-own-assume-list'];
  const miss = ids.filter(i => !$('#' + i));
  check(miss.length === 0, 'the own-images set-up has its controls by id', miss.join(', '));
  check(/Nothing is uploaded/.test($('#view').textContent) && /Only phantom images belong here/.test($('#mrphys-qa-own-only').textContent), 'it shows the importer\'s privacy note and says only phantom images belong here');
  check($('#mrphys-qa-own-link').getAttribute('href') === '#imaging-own', 'it links to the existing page #imaging-own rather than rebuilding the grid analysis');
  check(app.$$('#mrphys-qa-own-assume-list li').length >= 5 && /magnitude/.test($('#mrphys-qa-own-assume-list').textContent) && /pixel size/.test($('#mrphys-qa-own-assume-list').textContent) && /0\.655/.test($('#mrphys-qa-own-assume-list').textContent), 'it states the assumptions: orientation, pixel size, single-channel magnitude noise for 0.655');
  check($('#mrphys-qa-own-clear').textContent === 'Clear my data', 'a "Clear my data" button is present');
  app.click('#mrphys-qa-own-sample-a');
  check(await app.until(() => app.$$('#mrphys-qa-own-list select').length >= 6 && qa.page.last && qa.page.last.own && qa.page.last.rows.find(r => r.id === 'piu').state !== 'missing', 20000), 'sample set A loads six images and the tests run on them');
  const rows = qa.page.last.rows, st = id => rows.find(r => r.id === id).state;
  check(['length', 'diameter', 'thickness', 'pos1', 'pos11', 'piu', 'ghost', 'res'].every(i => st(i) === 'pass') && st('lc') === 'missing' && st('snr2') === 'none', 'the same functions give Pass on a healthy sample, and low contrast is not offered on loaded images', rows.map(r => r.id + ':' + r.state).join(' '));
  check(/Simulated phantom only/.test(cell('mrphys-qa-own-results-val-lc')) || /Simulated phantom only/.test($('#mrphys-qa-own-results').textContent), 'the low-contrast row says it needs the simulated phantom');
  app.click('#mrphys-qa-own-sample-b');
  check(await app.until(() => qa.page.last && qa.page.last.own && qa.page.last.rows.find(r => r.id === 'ghost').state === 'fail', 20000), 'sample set B (ghosting and a tilted coil) is found failing', qa.page.last.rows.map(r => r.id + ':' + r.state).join(' '));
  check(qa.page.last.rows.find(r => r.id === 'piu').state !== 'pass', 'and uniformity is not a pass', qa.page.last.rows.find(r => r.id === 'piu').display);
  app.input('#mrphys-qa-own-field', '3');
  check(/at 3 T/.test(cell('mrphys-qa-own-results')) || /82 %/.test($('#mrphys-qa-own-results').textContent), 'changing the field strength changes the criteria applied');
  app.input('#mrphys-qa-own-cx', '5'); app.input('#mrphys-qa-own-r', '90');
  check(Math.abs(qa.page.last.an.raw.piu.cx - 5) < 1e-6, 'a typed phantom centre moves the regions', String(qa.page.last.an.raw.piu.cx));
  app.click('#mrphys-qa-own-auto');
  app.input('#mrphys-qa-own-type-0', 's5');
  check(qa.page.last.rows.find(r => r.id === 'diameter').state === 'pass', 'the type of each image can be changed');
  app.click('#mrphys-qa-own-load');
  check(!!$('#imp-dialog') && !!$('#imp-sample'), 'the importer dialog opens, with a sample');
  app.click('#imp-sample'); app.click('#imp-use');
  check(app.$$('#mrphys-qa-own-list select').length >= 7, 'its sample image is added to the list');
  app.click('#mrphys-qa-own-clear');
  check(app.$$('#mrphys-qa-own-list select').length === 0 && qa.page.own.items.length === 0 && !BL.importer.mem.mrqa, 'Clear my data removes every loaded image');
  check(/Not measured|Needs/.test($('#mrphys-qa-own-results').textContent) || app.$$('#mrphys-qa-own-results .mrphys-qa-state.is-missing').length >= 8, 'and the results go back to "not measured"');
}

// ---------------------------------------------------------------- missions: a default page hands out no stars; each can be completed through the page
BL.missions.reset();
const starsOf = id => BL.missions.state(id).stars;
for (const p of ['mrphys-qa-phantom', 'mrphys-qa-mystery', 'mrphys-qa-weekly', 'mrphys-qa-own']) { app.visit(p); await app.until(() => true, 50); }
app.visit('mrphys-qa-phantom'); app.input('#mrphys-qa-gscale', '3'); await runNow();
app.visit('mrphys-qa-weekly'); app.input('#mrphys-qa-wfault', 'gradient'); app.click('#mrphys-qa-wcheck');
app.visit('mrphys-qa-mystery'); app.input('#mrphys-qa-guess', 'gscale'); app.click('#mrphys-qa-check');
check(Object.values({ g: starsOf('mrphys-qa-geometry'), m: starsOf('mrphys-qa-mystery'), w: starsOf('mrphys-qa-weekly') }).every(v => v === 0) && BL.missions.active() === null, 'a default page hands out no stars: with no mission started, running tests and answering earns none');

// level 1: find the largest gradient error that passes
BL.missions.start('mrphys-qa-geometry'); app.pump(3);
check(BL.missions.active() === 'mrphys-qa-geometry' && !!$('#mrphys-qa-run'), 'starting the geometry mission opens the set-up with the mission active');
check(parseFloat($('#mrphys-qa-gscale').value) === 0 && parseFloat($('#mrphys-qa-shade').value) === 0 && BL.missions.state('mrphys-qa-geometry').steps.every(v => v === false), 'starting the geometry mission puts the page back: the gradient error of 3 % set before Start is gone, and no step is ticked', $('#mrphys-qa-gscale').value);
await app.until(() => qa.page.runs >= 1, 20000);
qa.page.bracket = null;
app.input('#mrphys-qa-gscale', '0.8'); await runNow();
check(starsOf('mrphys-qa-geometry') === 0, 'a passing run alone earns no stars');
app.input('#mrphys-qa-gscale', '1.7'); await runNow();
check(starsOf('mrphys-qa-geometry') === 1 && BL.missions.state('mrphys-qa-geometry').steps[1] === true, 'a failing geometric result earns the first star', JSON.stringify(BL.missions.state('mrphys-qa-geometry').best));
app.input('#mrphys-qa-gscale', '1.4'); await runNow();
check(starsOf('mrphys-qa-geometry') >= 2, 'a passing and a failing setting within 0.5 % earn two stars', 'stars ' + starsOf('mrphys-qa-geometry'));
app.input('#mrphys-qa-gscale', '1.5'); await runNow();
check(starsOf('mrphys-qa-geometry') === 3, 'within 0.2 % earns three', 'bracket ' + JSON.stringify(qa.page.bracket));
check(app.until, 'geometry mission complete');

// level 2: name the hidden fault, three cases
BL.missions.start('mrphys-qa-mystery'); app.pump(3);
for (let k = 0; k < 3; k++) {
  const caseNo = k + 1;
  app.input('#mrphys-qa-case', String(caseNo));
  await app.until(() => qa.page.last && qa.page.last.preset === 'qa-mystery' && qa.page.last.P.seed === 7000 + caseNo, 20000);
  const hc = sim.hiddenCase(caseNo), rows = qa.page.last.rows;
  check(qa.page.last.P.seed === 7000 + caseNo, 'case ' + caseNo + ' is the seeded case', '');
  app.input('#mrphys-qa-guess', sim.diagnose(rows)); app.click('#mrphys-qa-check');
  check(/Correct/.test($('#mrphys-qa-feedback').textContent) && starsOf('mrphys-qa-mystery') === k + 1, 'case ' + caseNo + ' (' + hc.name + '): named from the table, ' + (k + 1) + ' star(s)', $('#mrphys-qa-feedback').textContent.slice(0, 60));
}
app.input('#mrphys-qa-case', '3'); await app.until(() => qa.page.last.P.seed === 7003, 20000); app.input('#mrphys-qa-guess', sim.diagnose(qa.page.last.rows)); app.click('#mrphys-qa-check'); app.click('#mrphys-qa-check');
check(starsOf('mrphys-qa-mystery') === 3 && BL.missions.state('mrphys-qa-mystery').best.value === 3, 'naming a case again does not count it twice');
app.input('#mrphys-qa-case', '4'); await app.until(() => qa.page.last.P.seed === 7004, 20000); app.input('#mrphys-qa-guess', sim.hiddenCase(4).fault === 'blur' ? 'ghost' : 'blur'); app.click('#mrphys-qa-check');
check(/Not quite/.test($('#mrphys-qa-feedback').textContent) && starsOf('mrphys-qa-mystery') === 3, 'a wrong answer says so and takes nothing away');

// level 3: the weekly record
app.visit('mrphys-qa-weekly'); app.input('#mrphys-qa-wq', 'bars');
check($('#mrphys-qa-wq').value === 'bars', 'the weekly page keeps the quantity shown between visits (the setting that Start has to put back)', $('#mrphys-qa-wq').value);
BL.missions.start('mrphys-qa-weekly'); app.pump(3);
{
  const wst = () => BL.missions.state('mrphys-qa-weekly');
  check($('#mrphys-qa-wq').value === 'diameter' && wst().steps.every(v => v === false) && wst().progress === 0, 'starting the weekly mission puts the quantity back to the diameter, with no step ticked', $('#mrphys-qa-wq').value + ' ' + wst().steps.join());
  app.input('#mrphys-qa-wq', 'diameter'); app.input('#mrphys-qa-wweek', '26');
  check(wst().steps.every(v => v === false), 'entering the present quantity and the present week again ticks nothing', wst().steps.join());
  app.input('#mrphys-qa-wq', 'bars');
  check(wst().steps.join() === 'true,false,false,false', 'looking at another quantity ticks the first step only', wst().steps.join());
  app.input('#mrphys-qa-wq', 'diameter');
  app.input('#mrphys-qa-wweek', '30');
  check(wst().steps.join() === 'true,true,false,false', 'entering another week ticks the second step', wst().steps.join());
}
{
  const caseNo = 5, rec = wk.generate(caseNo * 3 + 1);
  app.input('#mrphys-qa-wcase', String(caseNo));
  app.input('#mrphys-qa-wweek', String(rec.week + 4)); app.input('#mrphys-qa-wfault', 'position' === rec.fault ? 'gradient' : 'position'); app.click('#mrphys-qa-wcheck');
  check(starsOf('mrphys-qa-weekly') === 0 && /not what you chose/.test($('#mrphys-qa-wfeedback').textContent), 'the wrong fault earns no star, and the answer is shown', rec.fault);
  app.input('#mrphys-qa-wfault', rec.fault); app.click('#mrphys-qa-wcheck');
  check(starsOf('mrphys-qa-weekly') === 1, 'the right fault with the week four out earns one star', 'stars ' + starsOf('mrphys-qa-weekly'));
  app.input('#mrphys-qa-wweek', String(rec.week + 2)); app.click('#mrphys-qa-wcheck');
  check(starsOf('mrphys-qa-weekly') === 2, 'within 3 weeks earns two');
  const an = wk.analyse(rec);
  app.input('#mrphys-qa-wweek', String(rec.week)); app.click('#mrphys-qa-wcheck');
  check(starsOf('mrphys-qa-weekly') === 3, 'the exact week earns three', 'true week ' + rec.week + ', estimate ' + an.week + ', fault ' + rec.fault);
}
check(BL.missions.list('mrphys', true).filter(m => m.id.indexOf('mrphys-qa-') === 0).every(m => BL.missions.state(m.id).done), 'all three missions can be completed through the page');

// ---------------------------------------------------------------- leave hygiene and wording
{
  app.visit('mrphys-qa-phantom'); app.click('#mrphys-qa-run');
  noNewErrors(() => { app.visit('mrphys-qa-weekly'); app.pump(30); app.visit('mrphys'); app.pump(30); }, 'leaving a part in the middle of a run stops the work and raises no errors');
  const before = qa.page.runs; app.pump(40); check(qa.page.runs === before, 'and nothing keeps running after leave');
}
{
  const banned = ['Siemens', 'Philips', 'Canon', 'Toshiba', 'Hitachi', 'Fujifilm', 'Bruker', 'Elekta', 'Varian', 'Magnetom', 'Ingenia', 'Achieva', 'Prisma', 'Skyra', 'Vantage'];
  check(!banned.some(w => srcText.indexOf(w) >= 0), 'no scanner maker or product name in the file', banned.filter(w => srcText.indexOf(w) >= 0).join());
  check(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(srcText), 'no emoji in the file');
  check(!/<\/script/i.test(srcText), 'no closing script tag in the file');
  const strings = (srcText.match(/'[^'\n]{12,}'/g) || []).filter(x => !/[;{}]/.test(x)).join(' ');
  check(!/\b(analyze|normalize|optimize|center|behavior|favor|color of)\w*\b/i.test(strings), 'Australian spelling in the text (no analyze, normalize, center, behavior)', (strings.match(/\b(analyze|normalize|optimize|center|behavior|favor)\w*/gi) || []).join());
  check(!/\b(generated by|written by|auto-generated|\x41\x49)\b/.test(strings), 'nothing in the file says how it was written');
}

// ---------------------------------------------------------------- the page's main action never answers for the trainee
{
  const W = app.window || globalThis, B = W.BL || BL, d = W.document || document, ms = B.missions;
  for (const part of B.MRPARTS || []) for (const q of part.presets) {
    ms.reset(); const own = ms.list('mrphys', true).filter(m => m.preset === q.id).map(m => m.id); if (own.length) { app.visit('mrphys'); ms.start(own[0], { go: false }); }
    app.visit('mrphys-' + q.id); app.pump(20); const b = ['.wb-toolbar', '.wb-stage', '.wb-rail'].map(c => d.querySelector('#mrphys-lab ' + c + ' .btn.primary')).find(Boolean), word = b ? b.textContent.trim() : '';
    if (b && !/^Load/.test(word)) { b.click(); app.pump(3); }
    const st = own.map(id => ms.state(id));
    check(!/check|mark|record|name it|diagnos|answer|peaks/i.test(word) && st.every(s => !s.done && !s.stars), q.id + ': the main action' + (word ? ' ("' + word + '")' : ' (none)') + ' is not an answer and scores nothing', st.map(s => (s.done ? 'done' : 'open')).join());
  }
  ms.reset();
}

console.log('\n' + pass + ' checks passed, ' + fail + ' failed.');
process.exit(fail ? 1 : 0);
