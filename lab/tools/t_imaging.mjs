// Tests for src/mods/imaging.js (MR, PET and image guidance). Run from the lab folder: node tools/t_imaging.mjs
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/imaging.js'], quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, I = BL.imaging;
let fails = 0;
const check = (name, ok, detail) => { if (!ok) fails++; console.log((ok ? 'ok    ' : 'FAIL  ') + name + (detail ? '  [' + detail + ']' : '')); };
const rnd = (() => { let s = 12345; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; })();

// ---------- FFT ----------
{
  const nx = 16, ny = 16, re = Float64Array.from({ length: nx * ny }, () => rnd()), im = new Float64Array(nx * ny), re0 = Float64Array.from(re);
  let e0 = 0; for (let i = 0; i < re.length; i++) e0 += re[i] * re[i];
  I.fft2(re, im, nx, ny, false);
  let e1 = 0; for (let i = 0; i < re.length; i++) e1 += re[i] * re[i] + im[i] * im[i];
  check('Parseval: energy kept by the unitary FFT', Math.abs(e1 / e0 - 1) < 1e-12, 'ratio ' + (e1 / e0).toFixed(14));
  I.fft2(re, im, nx, ny, true);
  let m = 0; for (let i = 0; i < re.length; i++) m = Math.max(m, Math.abs(re[i] - re0[i]), Math.abs(im[i]));
  check('FFT round trip of a 16 x 16 image', m < 1e-12, 'max error ' + m.toExponential(2));
}
{
  const nx = 8, ny = 4, re = Float64Array.from({ length: nx * ny }, () => rnd() - 0.5), im = Float64Array.from({ length: nx * ny }, () => rnd() - 0.5);
  const d = I.dft2(re, im, nx, ny, false), r2 = Float64Array.from(re), i2 = Float64Array.from(im);
  I.fft2(r2, i2, nx, ny, false);
  let m = 0; for (let i = 0; i < nx * ny; i++) m = Math.max(m, Math.abs(r2[i] - d.re[i]), Math.abs(i2[i] - d.im[i]));
  check('FFT matches the direct DFT (8 x 4, complex input)', m < 1e-12, 'max difference ' + m.toExponential(2));
  const di = I.dft2(re, im, nx, ny, true), r3 = Float64Array.from(re), i3 = Float64Array.from(im);
  I.fft2(r3, i3, nx, ny, true);
  m = 0; for (let i = 0; i < nx * ny; i++) m = Math.max(m, Math.abs(r3[i] - di.re[i]), Math.abs(i3[i] - di.im[i]));
  check('Inverse FFT matches the direct inverse DFT', m < 1e-12, 'max difference ' + m.toExponential(2));
  let threw = false; try { I.fft2(new Float64Array(12), new Float64Array(12), 6, 2, false); } catch (e) { threw = true; }
  check('FFT refuses a size that is not a power of two', threw);
}

// ---------- MR signal equations ----------
{
  const pd = 0.8, t1 = 900, t2 = 100, s = I.seSignal(pd, t1, t2, 60000, 0.01);
  check('Spin echo tends to proton density for long TR and short TE', Math.abs(s / pd - 1) < 1e-3, 'S/PD = ' + (s / pd).toFixed(6));
  let best = 0, bestA = 0;
  for (let a = 0.05; a <= 90; a += 0.05) { const v = I.greSignal(1, 900, 50, 25, 4, a); if (v > best) { best = v; bestA = a; } }
  const ea = I.ernst(25, 900);
  check('Ernst angle maximises the spoiled gradient-echo signal', Math.abs(bestA - ea) < 0.1, 'scan maximum ' + bestA.toFixed(2) + ' deg, Ernst ' + ea.toFixed(2) + ' deg (TR 25, T1 900)');
  best = 0; bestA = 0;
  for (let a = 0.05; a <= 90; a += 0.05) { const v = I.greSignal(1, 4000, 50, 8, 2, a); if (v > best) { best = v; bestA = a; } }
  check('Ernst angle again, long T1 and short TR', Math.abs(bestA - I.ernst(8, 4000)) < 0.1, bestA.toFixed(2) + ' vs ' + I.ernst(8, 4000).toFixed(2));
  const ti = I.nullTI(4000, 9000), sn = I.irSignal(1, 4000, 2000, 9000, 0, ti);
  check('Inversion recovery is zero at the null time', sn < 1e-9, 'TI = ' + ti.toFixed(0) + ' ms, S = ' + sn.toExponential(1));
  check('Null time is about 0.69 T1 for a long TR', Math.abs(I.nullTI(1000, 1e6) / 1000 - Math.LN2) < 1e-6);
  check('Short TR, short TE gives T1 weighting: fat > white matter > grey matter > CSF',
    (() => { const P = BL.imaging.DEFAULTS['1.5'], f = k => I.seSignal(P[k].pd, P[k].t1, P[k].t2, 500, 15); return f('fat') > f('wm') && f('wm') > f('gm') && f('gm') > f('csf'); })());
  check('Long TR, long TE gives T2 weighting: CSF > lesion > grey matter > white matter',
    (() => { const P = BL.imaging.DEFAULTS['1.5'], f = k => I.seSignal(P[k].pd, P[k].t1, P[k].t2, 4000, 100); return f('csf') > f('lesion') && f('lesion') > f('gm') && f('gm') > f('wm'); })());
  const P15 = I.DEFAULTS['1.5'], P3 = I.DEFAULTS['3'];
  check('T1 is longer at 3 T than at 1.5 T for brain tissue', P3.wm.t1 > P15.wm.t1 && P3.gm.t1 > P15.gm.t1);
}

// ---------- geometry ----------
{
  check('Fat-water shift is about 223 Hz at 1.5 T and 447 Hz at 3 T', Math.abs(I.chemShiftHz(1.5) - 223.5) < 1 && Math.abs(I.chemShiftHz(3) - 447.1) < 1.5, I.chemShiftHz(1.5).toFixed(1) + ' and ' + I.chemShiftHz(3).toFixed(1) + ' Hz');
  const g = I.gradientFromBW(200, 256, 240), dB = 1e-6 * 1.5 * 1e6;           // 1 ppm of 1.5 T in microtesla
  const dx = dB * 1e-6 / (g * 1e-3), dx2 = I.shiftMm(I.ppmToHz(1, 1.5), 200, 240, 256);
  check('Displacement = field error / gradient agrees with frequency / (bandwidth per pixel)', Math.abs(dx * 1000 - dx2) < 1e-6, 'G = ' + g.toFixed(3) + ' mT/m, shift ' + dx2.toFixed(4) + ' mm');
  check('Doubling bandwidth halves every shift', Math.abs(I.shiftMm(300, 400, 300, 256) * 2 - I.shiftMm(300, 200, 300, 256)) < 1e-12);
  const f = I.sphereField(30, 0, 10, 9, false), f2 = I.sphereField(60, 0, 10, 9, false);
  check('Susceptibility field falls as 1 / distance cubed', Math.abs(f / f2 - 8) < 1e-9, 'ratio ' + (f / f2).toFixed(4));
}

// ---------- k-space ----------
{
  const n = 64, ph = I.phantom('head', n), mi = I.mrImage(ph, 'se', I.DEFAULTS['1.5'], { tr: 500, te: 15 });
  let mx = 0; for (const v of mi.img) mx = Math.max(mx, v);
  const img = mi.img.map(v => v / mx);
  const none = I.kspaceEdit(img, n, 'none', {});
  let m = 0; for (let i = 0; i < img.length; i++) m = Math.max(m, Math.abs(none.image[i] - img[i]));
  check('k-space with no change returns the image', m < 1e-10, 'max difference ' + m.toExponential(2));
  const edge = I.kspaceEdit(img, n, 'edge', { size: 8 });
  let over = 0; for (let i = 0; i < img.length; i++) over = Math.max(over, edge.image[i] - img[i]);
  check('Truncating k-space overshoots at sharp edges (Gibbs ringing)', over > 0.05, 'largest overshoot ' + over.toFixed(3) + ' of the peak');
  const hole = I.kspaceEdit(img, n, 'hole', { size: 6 });
  let sum0 = 0, sum1 = 0; for (let i = 0; i < img.length; i++) { sum0 += img[i]; sum1 += hole.image[i]; }
  check('Removing the k-space centre removes the broad contrast', sum1 < 0.5 * sum0, 'mean image value ' + (sum1 / sum0).toFixed(3) + ' of the original');
  const under = I.kspaceEdit(img, n, 'under', { size: 2 });
  let corner = 0; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (Math.hypot(x - n / 2, y - n / 2) > 0.62 * n / 2 && img[y * n + x] < 1e-3) corner += under.image[y * n + x];
  check('Skipping every second line folds the image back (aliasing)', corner > 0.2, 'signal outside the head ' + corner.toFixed(2));
  const sp = I.kspaceEdit(img, n, 'spike', { amp: 1 });
  let d2 = 0; for (let i = 0; i < img.length; i++) d2 += Math.pow(sp.image[i] - img[i], 2);
  check('A k-space spike changes the whole image', Math.sqrt(d2 / img.length) > 0.005, 'rms ' + Math.sqrt(d2 / img.length).toFixed(4));
  const gh = I.kspaceEdit(img, n, 'ghost', { size: 3, period: 2 });
  let bg = 0, bg0 = 0; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (img[y * n + x] < 1e-3) { bg += gh.image[y * n + x]; bg0 += none.image[y * n + x]; }
  check('Periodic motion puts signal in empty background (ghosts)', bg > bg0 + 5, 'background sum ' + bg.toFixed(1) + ' against ' + bg0.toFixed(1));
  const ref = { fov: 240, nx: 256, ny: 256, slice: 3, nex: 1, bw: 200 };
  check('Signal-to-noise: halving the pixel size in both directions costs a factor 2.83', Math.abs(I.relSNR({ fov: 240, nx: 512, ny: 512, slice: 3, nex: 1, bw: 200 }, ref) - 1 / (4 / Math.SQRT2)) < 1e-9);
  check('Signal-to-noise: four averages double it, quadrupling bandwidth halves it', Math.abs(I.relSNR({ fov: 240, nx: 256, ny: 256, slice: 3, nex: 4, bw: 200 }, ref) - 2) < 1e-9 && Math.abs(I.relSNR({ fov: 240, nx: 256, ny: 256, slice: 3, nex: 1, bw: 800 }, ref) - 0.5) < 1e-9);
}

// ---------- PET ----------
{
  const kg = 70, dose = 370;                              // MBq; uniform water-like body, all activity retained
  const conc = dose * 1000 / (kg * 1000);                  // kBq per mL
  check('SUV of a uniform body with all activity retained is 1', Math.abs(I.suv(conc, dose, kg, 0, 109.77) - 1) < 1e-12, 'SUV = ' + I.suv(conc, dose, kg, 0, 109.77));
  const dec = I.decayFactor(60, 109.77);
  check('SUV of a uniform decayed body is 1 once the dose is decayed to the scan time', Math.abs(I.suv(conc * dec, dose, kg, 60, 109.77) - 1) < 1e-12, 'decay factor ' + dec.toFixed(4));
  check('Decay factor after one half-life is 0.5', Math.abs(I.decayFactor(109.77, 109.77) - 0.5) < 1e-12);
  check('Lean body mass of a 70 kg, 175 cm man (James) is 56.5 kg', Math.abs(I.leanMass('m', 70, 175) - (1.10 * 70 - 128 * Math.pow(70 / 175, 2))) < 1e-9, I.leanMass('m', 70, 175).toFixed(2));
  check('Recovery coefficient tends to 1 for a large sphere', I.recovery(60, 6) > 0.99999 && I.recovery(100, 6) > 0.999999, 'D = 10 FWHM: ' + I.recovery(60, 6).toFixed(8));
  check('Recovery coefficient is small for a tiny sphere and rises with size',
    I.recovery(2, 8) < 0.05 && I.recovery(4, 8) < I.recovery(8, 8) && I.recovery(8, 8) < I.recovery(16, 8), [2, 4, 8, 16].map(d => I.recovery(d, 8).toFixed(3)).join(' '));
  const R = 7, s = 6 / 2.354820045, pk = I.sphereProfile(2 * R, 6, [0])[0];
  check('Closed form of the recovery agrees with the numerical blur of the sphere', Math.abs(pk - I.recovery(2 * R, 6)) < 1e-4, pk.toFixed(5) + ' against ' + I.recovery(2 * R, 6).toFixed(5));
  const rc2 = I.recovery(12, 6), rc13 = I.recovery(7.8, 6), rc05 = I.recovery(3, 6);
  check('Recovery values quoted in the text: 0.86 at D = 2 FWHM, 0.5 at about 1.3 FWHM, below 0.1 at half an FWHM', Math.abs(rc2 - 0.86) < 0.01 && Math.abs(rc13 - 0.5) < 0.03 && rc05 < 0.1, 'D/FWHM 2: ' + rc2.toFixed(3) + ', 1.3: ' + rc13.toFixed(3) + ', 0.5: ' + rc05.toFixed(3));
  const dBig = I.thresholdDiameter(60, 6, 0.5, 8, true);
  check('A 50 % threshold above background finds the edge of a large sphere', Math.abs(dBig / 60 - 1) < 0.03, 'measured ' + dBig.toFixed(1) + ' mm for 60 mm');
  const dSm = I.thresholdDiameter(10, 8, 0.4, 5, false);
  check('A 40 % of maximum outline of a small sphere is biased', Math.abs(dSm / 10 - 1) > 0.1, 'measured ' + dSm.toFixed(1) + ' mm for 10 mm');
  check('A threshold below background runs away', I.thresholdDiameter(10, 8, 0.4, 1.5, false) === Infinity);
  let bestA = 0, best = 0; for (let a = 1; a < 800; a += 1) { const r = I.necr(a, { ax: 200, sf: 0.3, ad: 600, k: 1 }); if (r.necr > best) { best = r.necr; bestA = a; } }
  check('NECR has a maximum at a finite activity', bestA > 20 && bestA < 790, 'peak at ' + bestA);
  const r1 = I.necr(50, { ax: 200, sf: 0.3, ad: 1e12, k: 1 }), r2 = I.necr(100, { ax: 200, sf: 0.3, ad: 1e12, k: 1 });
  // the lesson's worked numbers: a scatter fraction is S / (T + S)
  const w1 = I.necr(300, { ad: 1e12, ax: 600, sf: 0.25, k: 1 }).necr, w2 = I.necr(300, { ad: 1e12, ax: 600, sf: 0.25, k: 2 }).necr;
  check('NECR gives the worked numbers of the lesson, 163.6 and 128.6', Math.abs(w1 - 163.6) < 0.1 && Math.abs(w2 - 128.6) < 0.1, w1.toFixed(1) + ' and ' + w2.toFixed(1));
  check('Trues grow linearly and randoms as the square of activity', Math.abs(r2.T / r1.T - 2) < 1e-9 && Math.abs(r2.R / r1.R - 4) < 1e-9);
}

// ---------- x-ray contrast ----------
{
  const w511 = I.muLin('water', 511);
  check('Water attenuation at 511 keV is about 0.096 per cm (NIST)', Math.abs(w511 - 0.0959) < 0.001, w511.toFixed(4));
  const ck = I.subjectContrast('bone', 'soft', 60, 1), cm = I.subjectContrast('bone', 'soft', 2000, 1);
  check('Bone in soft tissue: contrast at 60 keV is many times that at 2 MeV', ck / cm > 8, '60 keV ' + (100 * ck).toFixed(1) + ' %, 2 MeV ' + (100 * cm).toFixed(1) + ' %, ratio ' + (ck / cm).toFixed(1));
  check('Lung is less attenuating than soft tissue (negative contrast)', I.subjectContrast('lung', 'soft', 60, 1) < 0);
  const spec = I.kvSpectrum(120, 2.5), pc = I.polyProjection(spec, 30) / 30, ps = I.polyProjection(spec, 3) / 3;
  check('A polychromatic beam hardens: attenuation per cm is smaller on a longer path', pc < ps, '30 cm ' + pc.toFixed(4) + ', 3 cm ' + ps.toFixed(4) + ' per cm');
}

// ---------- registration ----------
{
  const n = 64, im = I.regImages('pelvis', n, 0), id = { dx: 0, dy: 0, th: 0 };
  const mis = [], ssd = [], ncc = [], shifts = [];
  for (let s = -10; s <= 10; s += 1) { const g = I.resample(im.mr, n, [{ dx: s, dy: 0, th: 0 }]), m = I.similarity(im.ct, g); shifts.push(s); mis.push(m.mi); ssd.push(m.ssd); ncc.push(m.ncc); }
  const arg = (a, sign) => shifts[a.indexOf(sign > 0 ? Math.max(...a) : Math.min(...a))];
  check('Mutual information of the CT-like and MR-like images is highest at zero shift', arg(mis, 1) === 0, 'peak at ' + arg(mis, 1) + ' px, MI(0) = ' + mis[10].toFixed(3) + ' bits, MI(10) = ' + mis[20].toFixed(3));
  console.log('      (for comparison across modalities: smallest squared difference at ' + arg(ssd, -1) + ' px, largest correlation at ' + arg(ncc, 1) + ' px)');
  const ct2 = Float64Array.from(im.ct), a2 = [], b2 = [];
  for (let s = -10; s <= 10; s += 1) { const g = I.resample(im.ct, n, [{ dx: s, dy: 0, th: 0 }]); a2.push(I.mutualInformation(im.ct, g, 24)); b2.push(I.ssd(im.ct, g)); }
  check('Same-modality control: MI highest and squared difference lowest at zero shift', a2.indexOf(Math.max(...a2)) === 10 && b2.indexOf(Math.min(...b2)) === 10);
  check('Mutual information falls with rotation as well', I.mutualInformation(im.ct, im.mr, 24) > I.mutualInformation(im.ct, I.resample(im.mr, n, [{ dx: 0, dy: 0, th: 10 }]), 24));
  const rand = Float64Array.from({ length: n * n }, () => rnd());
  check('Mutual information of unrelated images is near zero', I.mutualInformation(im.ct, rand, 24) < 0.25 * I.mutualInformation(im.ct, im.mr, 24), I.mutualInformation(im.ct, rand, 24).toFixed(3) + ' bits');
  check('Mutual information of an image with itself is its entropy and exceeds the CT-MR value', I.mutualInformation(im.ct, im.ct, 24) > I.mutualInformation(im.ct, im.mr, 24));
  check('Resampling by the identity returns the image', (() => { const g = I.resample(im.mr, n, [id]); let m = 0; for (let i = 0; i < g.length; i++) m = Math.max(m, Math.abs(g[i] - im.mr[i])); return m < 1e-12; })());
  check('Target registration error: one fiducial, target at the centroid, equals FLE', Math.abs(I.treEstimate(1.5, 1, 50, 0) - 1.5) < 1e-12);
  check('Target registration error: 4 times as many fiducials halves it, and it grows with distance', Math.abs(I.treEstimate(1, 16, 50, 30) * 2 - I.treEstimate(1, 4, 50, 30)) < 1e-12 && I.treEstimate(1, 6, 50, 100) > I.treEstimate(1, 6, 50, 20));
}

// ---------- ultrasound ----------
{
  const zf = I.impedance(0.92, 1450), zm = I.impedance(1.07, 1580), za = I.impedance(0.0012, 343), zb = I.impedance(1.9, 3500);
  const r = I.reflectionCoeff(zf, zm), ra = I.reflectionCoeff(zm, za), rb = I.reflectionCoeff(zm, zb);
  check('Fat to muscle reflects a few per cent; muscle to air reflects almost everything', r > 0.002 && r < 0.03 && ra > 0.998, 'fat-muscle ' + (100 * r).toFixed(2) + ' %, muscle-air ' + (100 * ra).toFixed(3) + ' %, muscle-bone ' + (100 * rb).toFixed(1) + ' %');
  check('Reflection is symmetric and zero for equal impedance', Math.abs(I.reflectionCoeff(1.3, 1.7) - I.reflectionCoeff(1.7, 1.3)) < 1e-15 && I.reflectionCoeff(1.5, 1.5) === 0);
  check('30 mm of fat at 1450 m/s against 1540 m/s displaces by 1.86 mm', Math.abs(I.usDepthError(30, 1450, 1540) - 1.862) < 0.001, I.usDepthError(30, 1450, 1540).toFixed(3));
  check('A faster layer gives an error of the opposite sign', I.usDepthError(30, 1580, 1540) < 0);
}

// ---------- the page ----------
{
  const presets = BL.PRESETS.imaging.map(p => p.id), want = ['contrast', 'kspace', 'distortion', 'safety', 'pet', 'pve', 'contrastenergy', 'registration', 'ultrasound'];
  check('All nine presets are registered', want.every(w => presets.includes(w)), presets.join(' '));
  let bad = 0;
  for (const p of want) { const b = app.errors.length; try { app.visit('imaging-' + p); app.pump(2); } catch (e) { bad++; console.log('   threw on ' + p + ': ' + e.message); } if (app.errors.length > b) { bad++; console.log(app.errors.slice(b)); } }
  check('Every preset opens without an error', bad === 0);
  app.visit('imaging');
  const tabs = ['contrast', 'kspace', 'geo', 'safety', 'pet', 'xray', 'reg', 'us'];
  let tb = 0;
  for (const t of tabs) { try { app.click('#imaging-tab-' + t); app.pump(2); } catch (e) { tb++; console.log('   tab ' + t + ' threw: ' + (e.stack || e).toString().split('\n').slice(0, 4).join(' | ')); } }
  check('All eight tabs open from the tab bar', tb === 0 && app.errors.length === 0);
  // contrast tab interactions
  app.visit('imaging-contrast');
  app.click('#mr-p-flair'); app.pump(2);
  const sigText = () => app.text('#mr-csf-t1');
  const ti = +app.document.getElementById('mr-ti').value;
  check('FLAIR preset sets TI to the CSF null time', Math.abs(ti - I.nullTI(4000, 9000)) <= 10, 'TI = ' + ti + ' ms against ' + I.nullTI(4000, 9000).toFixed(0));
  app.click('#mr-p-t2w'); app.input('#mr-te', '60'); app.pump(2); app.click('#mr-field-3'); app.pump(2); app.click('#mr-phantom-pelvis'); app.pump(2);
  app.click('#mr-seq-gre'); app.input('#mr-flip', '45'); app.click('#mr-sweep-te'); app.pump(2);
  check('MR contrast tab survives phantom, field, sequence and sweep changes', app.errors.length === 0);
  // the region opens inside one tissue on both phantoms, and its read-out names that tissue
  const region = () => app.text('#mr-t-region').replace(/\s+/g, ' ');
  BL.store.set('imaging', {}); app.visit('imaging-contrast'); const inHead = region(); app.click('#mr-phantom-pelvis'); app.pump(2); const inPelvis = region();
  check('The region opens in white matter in the head and in muscle in the pelvis, and says so', /White matter, SD 0,/.test(inHead) && /Muscle or soft tissue, SD 0,/.test(inPelvis), inHead + ' | ' + inPelvis);
  // the main button of each topic does what its label says, and its label follows
  const main = id => app.text('#' + id), was = main('mr-act'); app.click('#mr-act'); app.pump(1);
  check('Contrast: the main button shows FLAIR, its typical setting is the pressed one, and the button then offers the way back', /Show FLAIR/.test(was) && /Back to T1-weighted/.test(main('mr-act')) && app.$('#mr-p-flair').getAttribute('aria-pressed') === 'true' && app.$('#mr-p-t1w').getAttribute('aria-pressed') === 'false', was + ' -> ' + main('mr-act'));
  const acts = [['imaging-kspace', 'ks-act'], ['imaging-distortion', 'geo-act'], ['imaging-pet', 'pet-act'], ['imaging-pve', 'pve-act'], ['imaging-contrastenergy', 'xr-act'], ['imaging-ultrasound', 'us-act']], dull = [];
  for (const [r, b] of acts) { app.visit(r); const t0 = app.text('#imaging-strip'); app.click('#' + b); app.pump(2); if (app.text('#imaging-strip') === t0 || !app.$('#' + b).classList.contains('primary')) dull.push(b); }
  for (const [p, b] of [['suv', 'suv-act'], ['ac', 'ac-act']]) { app.visit('imaging-pet'); app.click('#pet-sub-' + p); const t0 = app.text('#imaging-strip'); app.click('#' + b); app.pump(2); if (app.text('#imaging-strip') === t0) dull.push(b); }
  check('The main button of every other topic with a picture changes its read-outs', !dull.length, dull.join(' '));
  app.visit('imaging-kspace'); for (const m of ['hole', 'edge', 'under', 'spike', 'ghost']) { app.click('#ks-mode-' + m); app.pump(1); } app.input('#ks-noise', '10'); app.input('#ks-fov', '300'); app.pump(1);
  check('k-space tab survives every mode and the calculator', app.errors.length === 0);
  app.visit('imaging-distortion'); app.input('#geo-bw', '50'); app.click('#geo-show-bgs'); app.click('#geo-orient-sagittal'); app.input('#geo-bone', '5'); app.pump(1);
  check('Geometry tab survives changes', app.errors.length === 0);
  app.visit('imaging-safety'); for (const k of ['ArrowDown', 'ArrowDown', 'ArrowDown']) app.fire(app.$('#saf-q0').querySelector('[aria-checked="true"]') || '#saf-q0-a', 'keydown', { key: k });
  check('Reading the answers with the arrow keys hands none in', /Answered 0 of/.test(app.text('#saf-score')) && !!app.$('#saf-q0').querySelector('[aria-checked="true"]'), app.text('#saf-score'));
  app.click('#saf-check-2'); check('Nothing is handed in before an answer is chosen', /Answered 0 of/.test(app.text('#saf-score')));
  app.click('#saf-q0-b'); app.click('#saf-check-0'); app.click('#saf-q1-a'); app.click('#saf-check-1'); app.pump(1);
  check('Safety scenarios record answers', /Answered 2 of/.test(app.text('#saf-score')), app.text('#saf-score'));
  app.visit('imaging-pet'); app.click('#pet-sub-suv'); app.input('#suv-dose', '300'); app.click('#pet-sub-pve'); app.input('#pve-d', '20'); app.click('#pet-sub-ac'); app.input('#ac-lung', '10'); app.click('#pet-sub-events'); app.input('#pet-dt', '300'); app.pump(1);
  check('PET tab survives every sub-page', app.errors.length === 0);
  app.visit('imaging-contrastenergy'); app.input('#xr-kev', '80'); app.click('#xr-pair-lung'); app.input('#xr-diam', '35'); app.click('#xr-lin'); app.pump(1);
  check('X-ray tab survives changes', app.errors.length === 0);
  app.visit('imaging-registration'); app.input('#reg-dx', '3'); app.click('#reg-mi');
  // the search runs in slices, so the page is given frames until its sentence stands
  const said = m => { const e = app.document.getElementById('reg-msg'); return !!e && e.textContent.indexOf('Search by ' + m) === 0; };
  await app.until(() => said('mutual information'), 60000); const msgMI = app.text('#reg-msg');
  app.click('#reg-new'); app.click('#reg-ssd'); await app.until(() => said('squared difference'), 60000); const msgSSD = app.text('#reg-msg'); app.click('#reg-solve'); app.pump(1);
  console.log('      ' + msgMI); console.log('      ' + msgSSD);
  check('Registration tab survives a search and a new offset', app.errors.length === 0);
  check('Both searches end with their sentence, and the one by mutual information ends near the correct shift', /finished after \d+ evaluations/.test(msgSSD) && +(/ended ([\d.]+) mm/.exec(msgMI) || [0, 99])[1] < 4, msgMI);
  // a change during a search ends it: its sentence never comes, and the next search starts
  app.click('#reg-zero'); app.click('#reg-mi'); app.pump(1); app.click('#reg-new'); const after = app.document.getElementById('reg-dx').value; await app.until(() => said('mutual information'), 1500);
  check('A new offset during a search ends the search without a result', !said('mutual information') && app.document.getElementById('reg-dx').value === after && !app.$('#imaging [aria-busy="true"]'), app.text('#reg-msg'));
  app.click('#reg-mi'); app.pump(1); app.input('#reg-dy', '4'); app.click('#reg-ncc'); await app.until(() => said('correlation'), 60000);
  check('A search started straight after a cancelled one runs to its own end', said('correlation'), app.text('#reg-msg'));
  app.visit('imaging-ultrasound'); app.input('#us-t', '50'); app.pump(1);
  check('Ultrasound tab survives changes', app.errors.length === 0);
  app.visit('home');
  check('Leaving the page leaves no error', app.errors.length === 0 && app.consoleErrors.length === 0, app.consoleErrors.slice(0, 2).join(' | '));
}

console.log(fails ? '\n' + fails + ' check(s) FAILED' : '\nall checks passed');
process.exit(fails ? 1 : 0);
