/* MR physics lab, part 6: Fast imaging. Turbo spin echo (echo train, effective TE, T2 weighting of k-space and the blur it makes),
   echo planar imaging (phase-encode bandwidth, displacement of an off-resonant region, T2* blur, the half-field-of-view ghost) and a
   scan-time calculator. Registers itself in BL.MRPARTS (see the header of mrphys.js).
   Set-ups: fast-tse, fast-epi, fast-time. Missions: mrphys-fast-centre, mrphys-fast-ghost, mrphys-fast-race.

   PURE FUNCTIONS, BL.mr.fast (ms, Hz, pixels; the image matrix is a power of two so the engine's FFT applies)
     EPI_READ_FRACTION = 0.8   share of the echo spacing used by the flat read-out (typical, a teaching value)
     linesAcquired(ny, R, pf)  -> ceil(ny pf / R)
     scanInfo(o)  o = { TR, ny, nex = 1, etl = 1, R = 1, pf = 1, nz = 1 (3D partitions), slices = 1, sliceMs = 0 }
                  -> { lines, shots (per partition), slicesPerTR, concatenations, ms }
                  time = TR x shots x nz x nex x concatenations, shots = ceil(lines / etl), which is TR x lines x averages / etl when
                  etl divides the lines. A 2D examination of several slices packs slicesPerTR = floor(TR / sliceMs) slices into each TR
                  (at least 1) and repeats the examination concatenations = ceil(slices / slicesPerTR) times. 3D (nz > 1) has no packing.
     scanTime(o) -> scanInfo(o).ms.     sliceMs(kind, o) -> the time one slice occupies in a TR (typical overheads).
     snrFactor(o, g = 1) = sqrt(nex pf / R) sqrt(NY_REF / ny) sqrt(NZ_REF / nz) / g: signal-to-noise relative to a 128-line single-average
                  full-Fourier scan with no acceleration, at a fixed field of view. The voxel shrinks as 1 / lines and the samples grow as
                  lines, so SNR goes as 1 / sqrt(lines). The last factor applies to 3D only (nz > 1, NZ_REF = 64 partitions) and holds the
                  slab thickness fixed: more partitions are thinner voxels, SNR goes as 1 / sqrt(nz). (g is 1 here; part 5 has a g map.)
     tseOrder(ny, etl, nCentre) -> { echoOf (echo number 1..etl per phase-encode line, row index), shots, blocks, centreLine, centreEcho }
                  k-space is cut into blocks of `shots` lines. The block holding the centre line gets echo nCentre, and the blocks further
                  out get the echoes nearest to it in time (nCentre + 1, nCentre - 1, nCentre + 2, ...), so the weighting is as smooth as it can be.
     effectiveTE(ny, etl, esp, nCentre) = (echo that fills the centre line) esp: echo n comes at n esp after the excitation.
     tseWeights(order, esp, T2) -> Float64Array(ny): exp(-n esp / T2) for the echo n that fills each line (T2 = Infinity gives 1).
     tsePsf(ny, etl, esp, T2, nCentre) -> { psf (BL.mr.psf), fwhm (pixels), fwhm0 (unblurred), ratio, order }
     weightedImageJob(ph, amp, weightOf, { transform }) -> job { step() -> true when finished; kre, kim; mag (Float32Array), image }
                  one k-space per tissue (amp[key] over its pixels), each line weighted by weightOf(key)[line], summed, then one inverse
                  transform. step() does one transform, so a page runs it through ctx.work.   weightedImage(...) runs the job to the end.
     tseImageJob(ph, set, { TR, etl, esp, nCentre }) and idealSpinEchoImage(ph, set, TR, TE) (the same slice with no blur).
     epiBandwidthPE(ny, esp, R = 1) = 1000 R / (ny esp) Hz per pixel along the phase-encode direction
     epiShiftPixels(offHz, ny, esp, R = 1) = offHz / bandwidth = offHz ny esp / (1000 R)   (positive off-resonance moves signal towards
                  higher row numbers in this program: the convention of the blip direction)
     epiTrainMs(ny, esp, R, pf) = lines acquired x esp
     offResonanceMap(ph, B0, ppm, o) -> Float32Array Hz: a Gaussian field error near the sinuses, peak ppm x larmor(B0)
     epiShiftMap(offMap, ny, esp, R) -> pixels;  epiDistort(img, nx, ny, shiftMap) -> Float64Array (forward mapping along the rows with
                  linear sharing between the two nearest rows, so the total signal is kept and pile-up appears where the shift changes)
     epiWeights(ny, esp, T2s, R) -> Float64Array(ny): exp(-|line - centre| esp / (R T2*)), the T2* weighting of k-space;  epiPsf(...)
     epiJob(ph, amp, t2s, { shiftMap, esp, R }) -> a weightedImageJob with the distortion and the T2* weights.
     ghostJob(k, nx, ny, { epsPx, phiDeg }) -> job { step(); total, main, ghost (complex images), ratio (rms ghost / rms main) }
                  odd lines (line - ny/2 odd) get the phase phi + 2 pi eps (kx index) / nx. Writing (1 + e) / 2 and (1 - e) / 2 for the even and odd
                  shares, the data are main + ghost, where the ghost is the object filtered by (1 - e) / 2 and moved by ny / 2 lines (half the
                  field of view). ratio = |tan(phi / 2)| when eps = 0 and 0 when both errors are 0.
     epiDwellUs(esp, nx) = EPI_READ_FRACTION esp 1000 / nx;  timingToPixels(us, esp, nx) = us / dwell
     current()    the state and results of the page that is open (for tests)
*/
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt;
  BL.mr = BL.mr || {};
  const F = BL.mr.fast = BL.mr.fast || {};
  const ID = 'mrphys-fast';
  const NY_REF = 128;
  F.EPI_READ_FRACTION = 0.8;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  // ================================================================ scan time
  F.linesAcquired = (ny, R, pf) => Math.ceil(ny * (pf === undefined ? 1 : pf) / (R || 1) - 1e-9);
  F.scanInfo = function (o) {
    const R = o.R || 1, pf = o.pf === undefined ? 1 : o.pf, etl = Math.max(1, o.etl || 1), nz = Math.max(1, o.nz || 1), nex = o.nex || 1;
    const lines = F.linesAcquired(o.ny, R, pf), shots = Math.ceil(lines / etl - 1e-9);
    let per = 1, conc = 1;
    if (nz === 1 && (o.slices || 1) > 1 && o.sliceMs > 0) { per = Math.max(1, Math.floor(o.TR / o.sliceMs)); conc = Math.ceil((o.slices || 1) / per); }
    return { lines: lines, shots: shots, slicesPerTR: per, concatenations: conc, ms: o.TR * shots * nz * nex * conc };
  };
  F.scanTime = o => F.scanInfo(o).ms;
  F.sliceMs = function (kind, o) {
    o = o || {};
    if (kind === 'se') return (o.TE || 20) + 15;
    if (kind === 'tse') return (o.etl || 1) * (o.esp || 10) + 15;
    if (kind === 'epi') return (o.etl || 1) * (o.esp || 0.6) + 20;
    return (o.TE || 3) + 10;
  };
  // At a fixed field of view the voxel shrinks as 1 / lines while the samples grow as lines, so SNR goes as sqrt(NY_REF / lines).
  // 3D: the slab thickness is held fixed, so more partitions are thinner voxels: SNR goes as sqrt(NZ_REF / nz) (2D has no factor).
  F.NZ_REF = 64;
  F.snrFactor = (o, g) => Math.sqrt((o.nex || 1) * (o.pf === undefined ? 1 : o.pf) / (o.R || 1)) * Math.sqrt(NY_REF / o.ny) * ((o.nz || 1) > 1 ? Math.sqrt(F.NZ_REF / o.nz) : 1) / (g || 1);

  // ================================================================ turbo spin echo
  F.tseOrder = function (ny, etl, nCentre) {
    etl = Math.max(1, Math.round(etl));
    const shots = Math.ceil(ny / etl), blocks = Math.ceil(ny / shots), c = ny >> 1, bc = Math.min(blocks - 1, Math.floor(c / shots));
    const nc = clamp(Math.round(nCentre || 1), 1, blocks), echoes = [nc], bl = [bc];
    for (let d = 1; echoes.length < blocks; d++) { if (nc + d <= blocks) echoes.push(nc + d); if (nc - d >= 1) echoes.push(nc - d); }
    for (let d = 1; bl.length < blocks; d++) { if (bc + d < blocks) bl.push(bc + d); if (bc - d >= 0) bl.push(bc - d); }
    const eb = new Int16Array(blocks), echoOf = new Int16Array(ny);
    for (let i = 0; i < blocks; i++) eb[bl[i]] = echoes[i];
    for (let j = 0; j < ny; j++) echoOf[j] = eb[Math.min(blocks - 1, Math.floor(j / shots))];
    return { echoOf: echoOf, shots: shots, blocks: blocks, centreLine: c, centreEcho: echoOf[c], etl: etl };
  };
  F.effectiveTE = (ny, etl, esp, nCentre) => F.tseOrder(ny, etl, nCentre).centreEcho * esp;
  F.tseWeights = function (order, esp, T2) {
    const w = new Float64Array(order.echoOf.length);
    for (let j = 0; j < w.length; j++) w[j] = isFinite(T2) ? Math.exp(-order.echoOf[j] * esp / T2) : 1;
    return w;
  };
  F.tsePsf = function (ny, etl, esp, T2, nCentre) {
    const order = F.tseOrder(ny, etl, nCentre), w = F.tseWeights(order, esp, T2), ones = new Float64Array(ny).fill(1);
    const psf = BL.mr.psf(w, { pad: ny * 4 }), ref = BL.mr.psf(ones, { pad: ny * 4 });
    return { psf: psf, fwhm: psf.fwhm, fwhm0: ref.fwhm, ratio: psf.fwhm / ref.fwhm, order: order };
  };
  F.weightedImageJob = function (ph, amp, weightOf, o) {
    o = o || {};
    const nx = ph.nx, ny = ph.ny, N = nx * ny, keys = [];
    ph.keys.forEach((k, l) => { if (l > 0 && amp[k] > 0) keys.push([k, l]); });
    const kre = new Float64Array(N), kim = new Float64Array(N);
    let i = 0;
    const job = { kre: kre, kim: kim, done: false, mag: null, image: null, progress: 0, total: keys.length + 1 };
    job.step = function () {
      if (job.done) return true;
      if (i < keys.length) {
        const k = keys[i][0], l = keys[i][1], a = amp[k], ind = new Float64Array(N);
        i++;
        for (let p = 0; p < N; p++) if (ph.labels[p] === l) ind[p] = a;
        const K = BL.mr.toKspace(o.transform ? o.transform(ind, k) : ind, nx, ny), w = weightOf(k);
        for (let j = 0; j < ny; j++) { const wj = w[j]; if (!wj) continue; for (let x = 0; x < nx; x++) { const q = j * nx + x; kre[q] += K.re[q] * wj; kim[q] += K.im[q] * wj; } }
        job.progress = i / job.total;
        return false;
      }
      const im = BL.mr.toImage({ re: kre, im: kim }, nx, ny), out = new Float32Array(N);
      for (let p = 0; p < N; p++) out[p] = Math.hypot(im.re[p], im.im[p]);
      job.image = im; job.mag = out; job.done = true; job.progress = 1;
      return true;
    };
    return job;
  };
  F.runJob = function (job) { let guard = 0; while (!job.step() && guard++ < 1000) { /* one transform per step */ } return job; };
  const tseAmp = (set, TR) => { const a = {}; for (const k of Object.keys(set)) a[k] = set[k].pd * (1 - Math.exp(-TR / set[k].t1)); return a; };
  F.tseImageJob = function (ph, set, o) {
    const order = F.tseOrder(ph.ny, o.etl, o.nCentre), amp = tseAmp(set, o.TR), ws = {};
    for (const k of Object.keys(set)) ws[k] = F.tseWeights(order, o.esp, set[k].t2);
    const job = F.weightedImageJob(ph, amp, k => ws[k]);
    job.order = order;
    return job;
  };
  F.idealSpinEchoImage = function (ph, set, TR, TE) {
    const a = tseAmp(set, TR);
    return BL.mr.render(ph, k => (a[k] === undefined ? 0 : a[k] * Math.exp(-TE / set[k].t2)));
  };

  // ================================================================ echo planar imaging
  F.epiBandwidthPE = (ny, esp, R) => 1000 * (R || 1) / (ny * esp);
  F.epiShiftPixels = (offHz, ny, esp, R) => offHz * ny * esp / (1000 * (R || 1));
  F.epiTrainMs = (ny, esp, R, pf) => F.linesAcquired(ny, R, pf) * esp;
  F.offResonanceMap = function (ph, B0, ppm, o) {
    o = o || {};
    const nx = ph.nx, ny = ph.ny, out = new Float32Array(nx * ny), u0 = o.u === undefined ? 0 : o.u, v0 = o.v === undefined ? 0.8 : o.v, sg = o.sigma || 0.16, peak = ppm * BL.mr.larmor(B0);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const u = 2 * (i + 0.5) / nx - 1, v = 1 - 2 * (j + 0.5) / ny, r2 = (u - u0) * (u - u0) + (v - v0) * (v - v0);
      out[j * nx + i] = peak * Math.exp(-r2 / (2 * sg * sg));
    }
    return out;
  };
  F.epiShiftMap = function (offMap, ny, esp, R) {
    const out = new Float32Array(offMap.length);
    for (let i = 0; i < out.length; i++) out[i] = F.epiShiftPixels(offMap[i], ny, esp, R);
    return out;
  };
  F.epiDistort = function (img, nx, ny, shift) {
    const out = new Float64Array(nx * ny);
    for (let j = 0; j < ny; j++) for (let x = 0; x < nx; x++) {
      const v = img[j * nx + x];
      if (!v) continue;
      const t = j + shift[j * nx + x], i0 = Math.floor(t), f = t - i0;
      if (i0 >= 0 && i0 < ny) out[i0 * nx + x] += v * (1 - f);
      if (i0 + 1 >= 0 && i0 + 1 < ny && f > 0) out[(i0 + 1) * nx + x] += v * f;
    }
    return out;
  };
  F.epiWeights = function (ny, esp, T2s, R) {
    const w = new Float64Array(ny), c = ny >> 1;
    for (let j = 0; j < ny; j++) w[j] = isFinite(T2s) ? Math.exp(-Math.abs(j - c) * esp / ((R || 1) * T2s)) : 1;
    return w;
  };
  F.epiPsf = function (ny, esp, T2s, R) {
    const psf = BL.mr.psf(F.epiWeights(ny, esp, T2s, R), { pad: ny * 4 }), ref = BL.mr.psf(new Float64Array(ny).fill(1), { pad: ny * 4 });
    return { psf: psf, fwhm: psf.fwhm, fwhm0: ref.fwhm, ratio: psf.fwhm / ref.fwhm };
  };
  F.epiJob = function (ph, amp, t2s, o) {
    const ws = {};
    for (const k of Object.keys(amp)) ws[k] = F.epiWeights(ph.ny, o.esp, t2s[k], o.R);
    return F.weightedImageJob(ph, amp, k => ws[k], { transform: ind => F.epiDistort(ind, ph.nx, ph.ny, o.shiftMap) });
  };
  F.epiDwellUs = (esp, nx) => F.EPI_READ_FRACTION * esp * 1000 / nx;
  F.timingToPixels = (us, esp, nx) => us / F.epiDwellUs(esp, nx);
  // the odd-line phase error: returns the k-space of the total, the main share and the ghost share (each as a step of a job)
  F.ghostJob = function (k, nx, ny, o) {
    o = o || {};
    const eps = o.epsPx || 0, phi = (o.phiDeg || 0) * Math.PI / 180, c = ny >> 1, N = nx * ny;
    const th = new Float64Array(nx); for (let i = 0; i < nx; i++) th[i] = phi + 2 * Math.PI * eps * (i - (nx >> 1)) / nx;
    const build = which => {
      const re = new Float64Array(N), im = new Float64Array(N);
      for (let j = 0; j < ny; j++) {
        const odd = ((j - c) & 1) !== 0, sgn = odd ? -1 : 1;
        for (let i = 0; i < nx; i++) {
          const q = j * nx + i, cr = Math.cos(th[i]), ci = Math.sin(th[i]), kr = k.re[q], ki = k.im[q];
          let fr, fi;
          if (which === 'total') { fr = odd ? cr : 1; fi = odd ? ci : 0; }
          else if (which === 'main') { fr = (1 + cr) / 2; fi = ci / 2; }
          else { fr = sgn * (1 - cr) / 2; fi = sgn * (-ci) / 2; }
          re[q] = kr * fr - ki * fi; im[q] = kr * fi + ki * fr;
        }
      }
      return { re: re, im: im };
    };
    const order = ['total', 'main', 'ghost'];
    let n = 0;
    const job = { done: false, total: null, main: null, ghost: null, ratio: NaN, progress: 0 };
    job.step = function () {
      if (job.done) return true;
      const w = order[n++];
      job[w] = BL.mr.toImage(build(w), nx, ny);
      job.progress = n / 3;
      if (n === 3) {
        let sm = 0, sg = 0;
        for (let p = 0; p < N; p++) { sm += job.main.re[p] * job.main.re[p] + job.main.im[p] * job.main.im[p]; sg += job.ghost.re[p] * job.ghost.re[p] + job.ghost.im[p] * job.ghost.im[p]; }
        job.ratio = sm > 0 ? Math.sqrt(sg / sm) : 0; job.done = true; return true;
      }
      return false;
    };
    return job;
  };
  const magOf = im => { const out = new Float32Array(im.re.length); for (let i = 0; i < out.length; i++) out[i] = Math.hypot(im.re[i], im.im[i]); return out; };
  F.magnitudeOf = magOf;

  F.SETUPS = {
    tse: { B0: 1.5, TR: 4000, etl: 16, esp: 10, nCentre: 1, nex: 2, tissue: 'gm' },
    epi: { B0: 1.5, ppm: 1.5, esp: 0.6, R: 1, TE: 70, errUs: 6, errDeg: 15, corUs: 0, corDeg: 0 },
    time: { kind: 'tse', R: 1, pf: 1 },
  };
  F.KINDS = {
    se: { name: 'Spin echo', TR: 500, ny: 256, nex: 1, etl: 1, nz: 1, slices: 20, esp: 10, TE: 20 },
    tse: { name: 'Turbo spin echo', TR: 4000, ny: 256, nex: 2, etl: 16, nz: 1, slices: 20, esp: 10, TE: 100, nc: 10 },
    gre: { name: 'Gradient echo', TR: 8, ny: 256, nex: 1, etl: 1, nz: 1, slices: 1, esp: 10, TE: 3 },
    epi: { name: 'Echo planar', TR: 3000, ny: 128, nex: 1, etl: 128, nz: 1, slices: 30, esp: 0.6, TE: 70 },
    gre3d: { name: '3D gradient echo', TR: 6, ny: 256, nex: 1, etl: 1, nz: 160, slices: 1, esp: 10, TE: 3 },
  };
  let CUR = null;
  F.current = () => (CUR ? Object.assign({}, CUR) : null);

  // ================================================================ missions
  const MIS = [
    { id: 'mrphys-fast-centre', title: 'Set the effective TE of a turbo scan', level: 1, preset: 'fast-tse',
      goal: 'Choose the echo that fills the centre of k-space so that the effective TE is 100 ms, then bring the scan under 60 seconds without letting grey matter blur by more than a quarter.',
      steps: ['Raise the centre echo', 'Bring the effective TE within 5 ms of 100 ms', 'Bring the scan under 60 seconds'],
      hint: 'Echo n arrives n x echo spacing after the excitation, so the centre echo number times the spacing is the effective TE. Scan time falls as the echo train grows, but a long train blurs.',
      learn: 'The echo that fills the middle of k-space sets the contrast, whatever the other echoes do. The outer echoes decay more, which lowers the weight of high spatial frequencies and widens the point-spread function.',
      stars: ['Effective TE within 5 ms of 100 ms', 'Also a scan under 60 seconds', 'Also grey matter blur within 1.25 times the unblurred width'] },
    { id: 'mrphys-fast-ghost', title: 'Calibrate away the half-field ghost', level: 2, preset: 'fast-epi',
      goal: 'The echo-planar image has a ghost half a field of view from the object. Set the timing and phase corrections so that the ghost falls under 5 % of the image.',
      steps: ['Find the ghost in the image', 'Move one correction and watch it', 'Remove the residual error'],
      hint: 'The ghost grows with the difference between the odd and even lines. Try the timing correction first, then the phase correction.',
      learn: 'Odd and even lines are read in opposite directions, so any timing or phase mismatch makes half of k-space differ from the other half. That is a modulation at the highest phase frequency, which puts a copy of the object half a field of view away.',
      stars: ['Ghost under 5 %', 'Under 2 %', 'Under 0.5 %'] },
    { id: 'mrphys-fast-race', title: 'Race the scan clock', level: 3, preset: 'fast-time',
      goal: 'A T2-weighted turbo spin echo of twenty slices takes over two minutes. Bring it under 90 seconds with an effective TE of 90 to 110 ms and an echo train of at most 200 ms.',
      steps: ['Bring the scan under two minutes', 'Get under 90 seconds with the effective TE still 90 to 110 ms', 'Meet all three limits, with the echo train within 200 ms'],
      hint: 'Echo train length, averages, parallel imaging and partial Fourier all cut the time, each at a price. A shorter echo spacing allows a longer train in the same 200 ms.',
      learn: 'Scan time is a budget: every saving spends something, whether signal-to-noise (fewer samples), blur (a longer train) or contrast (a moved effective TE).',
      stars: ['Under 90 s with the contrast and train limits', 'Also at least 60 % of the starting signal-to-noise', 'Under 60 s with at least 60 % of the signal-to-noise'] },
  ];
  for (const m of MIS) { try { BL.addMission(Object.assign({ section: 'mrphys' }, m)); } catch (e) { console.error(e); } }

  // ================================================================ the part
  (BL.MRPARTS = BL.MRPARTS || []).push({
    id: 'fast', order: 6, title: 'Fast imaging', tab: 'Fast imaging',
    blurb: 'Turbo spin echo and echo planar imaging: how one excitation can fill many lines of k-space, and what that costs in blur, distortion and ghosts.',
    purpose: 'Fill k-space faster and see the bill: T2 decay along a turbo echo train blurs the image and sets the effective TE; echo planar imaging has very low bandwidth in the phase direction, so off-resonant regions move and odd and even lines make a ghost. A scan-time calculator ties the levers together.',
    limits: 'The turbo model uses ideal refocusing pulses, so the echo n of a tissue is exp(-n x spacing / T2) with no stimulated echoes and no magnetisation transfer; k-space is cut into blocks with the nearest echoes next to the centre block, and the image is the sum of one k-space per tissue (a linear model). The echo planar model has one Gaussian field error, a distortion by forward mapping along the phase direction, a T2* weighting of k-space around TE, and an odd and even line error made of a constant phase and a linear phase; it ignores eddy-current terms, partial Fourier and ramp sampling. Tissue T2 and T2* values are typical teaching values except where the tissue table cites its source. The calculator ignores gradient limits, dead time and the specific absorption rate, which in practice cap the echo train; parallel imaging is counted with a noise amplification of 1.',
    about() {
      return [
        h('p', {}, 'In a turbo spin echo one excitation is followed by a train of refocusing pulses, and each echo gets its own phase-encode step. With echo spacing ESP, the n-th echo arrives at n ESP and has decayed by exp(-n ESP / T2). The echo that fills the line through the centre of k-space sets the contrast, and is called the effective TE. Scan time = TR x phase-encode lines x averages / echo train length.'),
        h('p', {}, 'Because the outer lines carry later echoes that have decayed more, k-space is multiplied by a decaying weight. The Fourier transform of that weight is the point-spread function, and its width in pixels is the blur. Tissues with short T2 blur more than fluid, which barely decays over the train.'),
        h('p', {}, 'Echo planar imaging reads all the lines after one excitation, with an echo spacing of about half a millisecond. The phase-encode direction has a bandwidth per pixel of 1 / (lines x ESP), about ten to twenty hertz for 128 lines at the default spacing (the tile shows the value for the current settings), so a region that is off resonance by df hertz moves df x lines x ESP pixels. Parallel imaging reduces the lines read and so the displacement. Alternate lines are read in opposite directions, and a mismatch between them modulates k-space at the highest phase frequency, which copies the object half a field of view away.'),
      ];
    },
    presets: [
      { id: 'fast-tse', title: 'Turbo spin echo', hint: 'Echo train, effective TE and blur' },
      { id: 'fast-epi', title: 'Echo planar imaging', hint: 'Displacement, T2* blur and the half-field ghost' },
      { id: 'fast-time', title: 'Scan-time calculator', hint: 'Compare sequences and race the clock' },
    ],
    enter: function (wb, presetId, ctx) {
      const key = (presetId || 'fast-tse').replace(/^fast-/, '');
      if (key === 'epi') return enterEpi(wb, ctx);
      if (key === 'time') return enterTime(wb, ctx);
      return enterTse(wb, ctx);
    },
  });

  // shared page helpers
  function helpers(wb, ctx) {
    const ui = BL.ui, M = BL.mrphys;
    const mkSlider = (id, label, unit, min, max, step, val, fn, extra) => ui.slider(Object.assign({ id: ID + '-' + id, label: label, unit: unit, min: min, max: max, step: step, value: val, onChange: fn }, extra || {}));
    const mkTile = (T, id, label, unit, help) => { T[id] = ui.tile({ id: ID + '-t-' + id, label: label, unit: unit || '', help: help }); wb.tiles.appendChild(T[id]); return T[id]; };
    let job = null;
    // run a job step by step through ctx.work (a new job stops the old one)
    const run = (jb, onDone) => { if (job) job.stop(); job = ctx.work(() => jb.step(), { onDone: onDone, budget: 9 }); return job; };
    ctx.onLeave(() => { if (job) job.stop(); CUR = null; });
    return { ui: ui, M: M, mkSlider: mkSlider, mkTile: mkTile, run: run };
  }
  const mmss = ms => { const s = ms / 1000; return s >= 120 ? Math.floor(s / 60) + ' min ' + String(Math.round(s % 60)).padStart(2, '0') + ' s' : fmt.sig(s, 3) + ' s'; };
  F.timeText = mmss;
  const imgPair = (host, M, ctx, a, b) => {
    const pair = h('div', { class: 'mrphys-fast-pair' });
    host.appendChild(pair);
    const va = ctx.own(M.imageView(pair, a)), vb = ctx.own(M.imageView(pair, b));
    return { va: va, vb: vb, pair: pair };
  };
  const peakOf = a => { let m = 0; for (let i = 0; i < a.length; i++) if (a[i] > m) m = a[i]; return m || 1; };

  // ================================================================ turbo spin echo page
  function enterTse(wb, ctx) {
    const H = helpers(wb, ctx), ui = H.ui, M = H.M, MS = BL.missions;
    const S = Object.assign({}, F.SETUPS.tse), T = {};
    const ph = BL.mr.phantom('head', 128), NY = ph.ny;
    const { va, vb } = imgPair(wb.stage, M, ctx, { id: ID + '-img', label: 'Turbo spin echo image', unit: 'a.u.', maxH: 400 }, { id: ID + '-imgdiff', label: 'Difference from the ideal spin echo image', unit: 'a.u.', maxH: 400 });
    const capA = h('div', { class: 'mrphys-fast-cap', id: ID + '-cap-a' }, 'Turbo spin echo image'), capB = h('div', { class: 'mrphys-fast-cap', id: ID + '-cap-b' }, 'Difference from an ideal spin echo at the same effective TE (x4)');
    va.el.insertBefore(capA, va.el.firstChild); vb.el.insertBefore(capB, vb.el.firstChild);
    const status = h('div', { class: 'wb-stage-foot', id: ID + '-status', role: 'status' }, 'Computing the image');
    wb.stageEl.appendChild(status);
    const ctl = {};
    ctl.b0 = ui.seg({ id: ID + '-b0', label: 'Field strength', value: S.B0 === 3 ? 'b3' : 'b15', items: [['b15', '1.5 T'], ['b3', '3 T']], onChange: v => { S.B0 = v === 'b3' ? 3 : 1.5; update(true); } });
    ctl.tr = H.mkSlider('tr', 'Repetition time, TR', 'ms', 500, 12000, 50, S.TR, v => { S.TR = v; update(true); }, { log: true });
    ctl.etl = ui.select({ id: ID + '-etl', label: 'Echo train length', items: [1, 2, 4, 8, 16, 32, 64].map(v => [v, String(v)]), value: S.etl, numeric: true, onChange: v => { S.etl = v; update(true); } });
    ctl.esp = H.mkSlider('esp', 'Echo spacing', 'ms', 4, 30, 0.5, S.esp, v => { S.esp = v; update(true); });
    ctl.nc = H.mkSlider('nc', 'Echo that fills the centre of k-space', '', 1, 64, 1, S.nCentre, v => { S.nCentre = v; update(true); });
    const setNcMax = () => { const mx = Math.min(S.etl, NY); ctl.nc.range.max = String(mx); ctl.nc.set(clamp(S.nCentre, 1, mx), false); };
    ctl.nex = ui.stepper({ id: ID + '-nex', label: 'Averages', min: 1, max: 8, step: 1, value: S.nex, onChange: v => { S.nex = v; update(true); } });
    const names = {}; for (const r of BL.mr.tissues(1.5)) names[r.key] = r.name;
    ctl.tissue = ui.select({ id: ID + '-tissue', label: 'Tissue for the point-spread function', items: BL.mr.TISSUE_KEYS.map(k => [k, names[k]]), value: S.tissue, onChange: v => { S.tissue = v; update(false); } });
    for (const g of [ui.group('Sequence', [ctl.b0, ctl.tr, ctl.etl, ctl.esp, ctl.nc, ctl.nex]), ui.group('Look at', [ctl.tissue]), ui.group('Display', [va.controls({ idPrefix: ID + '-win' })], { collapsible: true, open: false })]) wb.rail.appendChild(g);
    wb.toolbar.appendChild(ui.button({ id: ID + '-reset', label: 'Reset set-up', icon: 'reset', kind: 'quiet', onClick: () => { Object.assign(S, F.SETUPS.tse); ctl.b0.set('b15', false); ctl.tr.set(S.TR, false); ctl.etl.set(S.etl, false); ctl.esp.set(S.esp, false); ctl.nc.set(S.nCentre, false); ctl.nex.set(S.nex, false); ctl.tissue.set(S.tissue, false); pred.reset(); update(false); } }));
    const mkT = (id, label, unit, help) => H.mkTile(T, id, label, unit, help);
    mkT('te', 'Effective TE', 'ms', 'The echo time of the echo that fills the line through the centre of k-space.');
    mkT('time', 'Scan time (one slice)', '', 'TR x phase-encode lines x averages / echo train length.');
    mkT('train', 'Echo train duration', 'ms');
    mkT('fwhm', 'Point-spread width', 'pixels', 'Full width at half maximum along the phase-encode direction. An unblurred image has the width of the sampling alone.');
    mkT('sig', 'Centre-line signal of the tissue', 'a.u.');

    // charts and the point-spread function
    const decayBox = h('div', { id: ID + '-decay' }), psfBox = h('div', { id: ID + '-psf' });
    const chDecay = ctx.own(new BL.Chart(decayBox, { aspect: 0.5, maxH: 320, minH: 220 })), chPsf = ctx.own(new BL.Chart(psfBox, { aspect: 0.5, maxH: 320, minH: 220 }));
    const sd = ctx.own(M.seqDiagram(null, { id: ID + '-seq', label: 'Turbo spin echo timing' }));
    const pred = ui.predict({ id: ID + '-pred', prompt: 'How long will this scan take for one slice? Use TR x lines x averages / echo train length, with the lines set by the 128-line image.', unit: 's', tolerance: 0.05, relative: true, label: 'Predict the scan time' });
    const predShow = ui.button({ id: ID + '-pred-show', label: 'Show the scan time', size: 'small', kind: 'primary', onClick: () => { pred.reveal(F.scanTime({ TR: S.TR, ny: NY, nex: S.nex, etl: S.etl }) / 1000); } });
    wb.panels.appendChild(ui.panel('Predict', [pred.el, predShow], { id: ID + '-pred-panel' }));
    wb.panels.appendChild(ui.panel('Signal along the echo train', decayBox, { id: ID + '-decay-panel', help: 'Each tissue decays as exp(-t / T2) along the train. The line marks the echo that fills the centre of k-space.' }));
    wb.panels.appendChild(ui.panel('Point-spread function', psfBox, { id: ID + '-psf-panel', help: 'The response of the image to a single point, along the phase-encode direction. A wider peak is a blurrier image.' }));
    wb.panels.appendChild(ui.panel('Sequence timing', sd.el, { id: ID + '-seq-panel' }));

    let version = 0, set = null, order = null;
    const startTE = F.tseOrder(NY, S.etl, S.nCentre).centreEcho * S.esp;       // the effective TE the page opens with
    function update(user) {
      const B0 = S.B0; set = {}; for (const r of BL.mr.tissues(B0)) set[r.key] = r;
      S.nCentre = clamp(S.nCentre, 1, Math.min(S.etl, NY)); setNcMax();
      order = F.tseOrder(NY, S.etl, S.nCentre);
      const te = order.centreEcho * S.esp, tr = S.TR, info = F.scanInfo({ TR: tr, ny: NY, nex: S.nex, etl: S.etl }), t = set[S.tissue];
      const psf = F.tsePsf(NY, S.etl, S.esp, t.t2, S.nCentre);
      T.te.update({ value: te, sub: 'echo ' + order.centreEcho + ' of ' + S.etl + ' x ' + fmt.sig(S.esp, 3) + ' ms' });
      T.time.update({ value: mmss(info.ms), sub: fmt.sig(tr, 4) + ' ms x ' + info.shots + ' shots x ' + S.nex + (S.etl > 1 ? '; ' + fmt.sig(NY / info.shots, 3) + ' times faster than spin echo' : '') });
      T.train.update({ value: S.etl * S.esp, sub: S.etl + ' echoes' });
      T.fwhm.update({ value: psf.fwhm, sub: fmt.sig(psf.ratio, 3) + ' times the unblurred width (' + fmt.sig(psf.fwhm0, 3) + ' pixels) for ' + t.name.toLowerCase() });
      T.sig.update({ value: tseAmp(set, tr)[S.tissue] * Math.exp(-te / t.t2), sub: 'equals the spin echo signal at TE = ' + fmt.sig(te, 3) + ' ms' });
      // echo-train decay chart
      const shown = ['wm', 'gm', 'csf', 'lesion'], tmax = S.etl * S.esp, pts = k => { const a = []; for (let n = 0; n <= 60; n++) { const x = tmax * n / 60; a.push([x, Math.exp(-x / set[k].t2)]); } return a; };
      chDecay.set({ x: { label: 'Time after the excitation', unit: 'ms', min: 0, max: Math.max(tmax, 10) }, y: { label: 'Relative signal', unit: '', min: 0, max: 1 },
        series: shown.map((k, i) => ({ name: set[k].name, color: '--s' + (i + 1), pts: pts(k), width: 2 })), marks: [{ x: te, label: 'effective TE' }], legendAlways: true,
        label: 'T2 decay along the echo train for four tissues, effective TE ' + fmt.sig(te, 3) + ' ms' });
      // psf chart: the engine's psf is on a padded grid (N samples for NY pixels); x in pixels
      const N = psf.psf.n, ppts = [], rppts = [], ref = BL.mr.psf(new Float64Array(NY).fill(1), { pad: NY * 4 });
      for (let i = 0; i < N; i++) { const x = (i - N / 2) * NY / N; if (Math.abs(x) <= 8) { ppts.push([x, psf.psf.mag[i] * psf.psf.peak / ref.peak]); rppts.push([x, ref.mag[i]]); } }
      chPsf.set({ x: { label: 'Position along the phase-encode direction', unit: 'pixels', min: -8, max: 8 }, y: { label: 'Response (peak of the unblurred = 1)', unit: '' },
        series: [{ name: 'Turbo spin echo, ' + t.name.toLowerCase(), color: '--s1', pts: ppts, width: 2 }, { name: 'Unblurred', color: '--s2', pts: rppts, width: 2, dash: [5, 4] }], legendAlways: true,
        label: 'Point-spread function along the phase-encode direction; width ' + fmt.sig(psf.fwhm, 3) + ' pixels against ' + fmt.sig(psf.fwhm0, 3) + ' unblurred' });
      // sequence diagram: up to six echoes drawn
      const m = Math.min(S.etl, 6), esp = S.esp, items = [{ row: 'rf', t0: 0, t1: esp * 0.18, kind: 'sinc', amp: 0.7, key: 'rf90', label: '90°' }], duration = (m + 0.6) * esp;
      for (let n = 1; n <= m; n++) {
        items.push({ row: 'rf', t0: (n - 0.5) * esp - esp * 0.09, t1: (n - 0.5) * esp + esp * 0.09, kind: 'sinc', amp: 1, key: 'rf180', label: n === 1 ? '180° train' : '' });
        items.push({ row: 'gpe', t0: (n - 0.5) * esp + esp * 0.12, t1: (n - 0.5) * esp + esp * 0.3, kind: 'table', amp: 0.6, steps: 5, key: 'pe' });
        items.push({ row: 'sig', t0: n * esp - esp * 0.22, t1: n * esp + esp * 0.22, kind: 'echo', amp: 0.8 * Math.exp(-n * esp / t.t2) + 0.12, key: n === order.centreEcho ? 'centre' : 'echo', label: n === order.centreEcho ? 'Centre echo' : '' });
      }
      sd.set({ duration: duration, items: items, spans: [{ t0: 0, t1: Math.min(duration - 0.3 * esp, order.centreEcho <= m ? order.centreEcho * esp : m * esp), label: 'effective TE' + (order.centreEcho > m ? ' (off the right edge, ' + fmt.sig(te, 3) + ' ms)' : '') }], axis: false, note: 'First ' + m + ' of ' + S.etl + ' echoes' });
      sd.highlight(order.centreEcho <= m ? ['centre'] : []);
      // the image: the sum of one k-space per tissue, over a few frames
      const my = ++version; status.textContent = 'Computing the image'; status.hidden = false;
      const job = F.tseImageJob(ph, set, { TR: tr, etl: S.etl, esp: S.esp, nCentre: S.nCentre });
      CUR = { S: S, set: set, order: order, te: te, info: info, psf: psf, image: null, ideal: null, done: false };
      H.run(job, () => {
        if (my !== version) return;
        const ideal = F.idealSpinEchoImage(ph, set, tr, te), peak = peakOf(ideal), diff = new Float32Array(ideal.length);
        for (let i = 0; i < diff.length; i++) diff[i] = 4 * (job.mag[i] - ideal[i]);
        va.set({ data: job.mag, nx: NY, ny: NY, dx: ph.dx }); va.setWindow(0, peak * 1.1);
        vb.set({ data: diff, nx: NY, ny: NY, dx: ph.dx }); vb.setWindow(-peak * 0.5, peak * 0.5);
        CUR.image = job.mag; CUR.ideal = ideal; CUR.diff = diff; CUR.done = true; status.hidden = true;
        if (user) checkMissions();
      });
    }
    function checkMissions() {
      if (!MS || !MS.active) return;
      const id = MS.active();
      if (id !== 'mrphys-fast-centre' || !CUR) return;
      const te = CUR.te, tOk = Math.abs(te - 100) <= 5, time = CUR.info.ms, g = F.tsePsf(NY, S.etl, S.esp, CUR.set.gm.t2, S.nCentre);
      // What the trainee now has to do: the page opens with the centre echo at 1 (effective TE 10 ms) and a scan of 64 s, so the centre
      // echo has to be raised, the effective TE has to reach 100 ms (it used to tick "read the tile" whatever it said), and the scan has
      // to be shortened below 60 s; none is met by the start. Progress is the share of the way from the starting effective TE to 100 ms
      // (0 at the start, and falling again if the trainee overshoots).
      if (S.nCentre > 1) MS.step(id, 0);
      if (tOk) MS.step(id, 1);
      if (time < 60000) MS.step(id, 2);
      if (tOk) MS.complete(id, { stars: time < 60000 ? (g.ratio <= 1.25 ? 3 : 2) : 1, value: te, unit: 'ms', note: 'Effective TE; scan ' + mmss(time) + ', grey matter blur ' + fmt.sig(g.ratio, 3) + ' times' });
      else MS.progress(id, clamp(1 - Math.abs(te - 100) / Math.abs(100 - startTE), 0, 1), 'effective TE ' + fmt.sig(te, 3) + ' ms');
    }
    setNcMax(); update(false);
    return function leave() { CUR = null; };
  }

  // ================================================================ echo planar page
  function enterEpi(wb, ctx) {
    const H = helpers(wb, ctx), ui = H.ui, M = H.M, MS = BL.missions;
    const S = Object.assign({}, F.SETUPS.epi), T = {};
    const ph = BL.mr.phantom('head', 128), NX = ph.nx, NY = ph.ny;
    const { va, vb } = imgPair(wb.stage, M, ctx, { id: ID + '-img', label: 'Echo planar image', unit: 'a.u.', maxH: 400 }, { id: ID + '-imgref', label: 'Reference image with no field error, blur or ghost', unit: 'a.u.', maxH: 400 });
    const capA = h('div', { class: 'mrphys-fast-cap', id: ID + '-cap-a' }, 'Echo planar image'), capB = h('div', { class: 'mrphys-fast-cap', id: ID + '-cap-b' }, 'Reference: no field error, blur or ghost');
    va.el.insertBefore(capA, va.el.firstChild); vb.el.insertBefore(capB, vb.el.firstChild);
    const status = h('div', { class: 'wb-stage-foot', id: ID + '-status', role: 'status' }, 'Computing the image');
    wb.stageEl.appendChild(status);
    const ctl = {};
    ctl.b0 = ui.seg({ id: ID + '-b0', label: 'Field strength', value: S.B0 === 3 ? 'b3' : 'b15', items: [['b15', '1.5 T'], ['b3', '3 T']], onChange: v => { S.B0 = v === 'b3' ? 3 : 1.5; update(true, 'full'); } });
    ctl.ppm = H.mkSlider('ppm', 'Field error near the sinuses', 'ppm', 0, 4, 0.1, S.ppm, v => { S.ppm = v; update(true, 'full'); });
    ctl.esp = H.mkSlider('esp', 'Echo spacing', 'ms', 0.3, 1.2, 0.05, S.esp, v => { S.esp = v; update(true, 'full'); });
    ctl.R = ui.seg({ id: ID + '-r', label: 'Parallel imaging factor', value: String(S.R), items: [['1', '1'], ['2', '2'], ['3', '3'], ['4', '4']], onChange: v => { S.R = +v; update(true, 'full'); } });
    ctl.te = H.mkSlider('te', 'Echo time, TE', 'ms', 20, 120, 1, S.TE, v => { S.TE = v; update(true, 'full'); });
    ctl.errUs = H.mkSlider('err-us', 'Timing error between odd and even lines', 'us', 0, 40, 0.5, S.errUs, v => { S.errUs = v; update(true, 'ghost'); });
    ctl.errDeg = H.mkSlider('err-deg', 'Phase error between odd and even lines', 'degrees', 0, 90, 1, S.errDeg, v => { S.errDeg = v; update(true, 'ghost'); });
    ctl.corUs = H.mkSlider('cor-us', 'Timing correction', 'us', 0, 40, 0.5, S.corUs, v => { S.corUs = v; update(true, 'ghost'); });
    ctl.corDeg = H.mkSlider('cor-deg', 'Phase correction', 'degrees', 0, 90, 1, S.corDeg, v => { S.corDeg = v; update(true, 'ghost'); });
    for (const g of [ui.group('Read-out and field', [ctl.b0, ctl.ppm, ctl.esp, ctl.R, ctl.te]), ui.group('Cause of the ghost (the scanner)', [ctl.errUs, ctl.errDeg], { collapsible: true, open: false }), ui.group('Correction applied (the calibration)', [ctl.corUs, ctl.corDeg]), ui.group('Display', [va.controls({ idPrefix: ID + '-win' })], { collapsible: true, open: false })]) wb.rail.appendChild(g);
    wb.toolbar.appendChild(ui.button({ id: ID + '-reset', label: 'Reset set-up', icon: 'reset', kind: 'quiet', onClick: () => { Object.assign(S, F.SETUPS.epi); ctl.b0.set('b15', false); ctl.ppm.set(S.ppm, false); ctl.esp.set(S.esp, false); ctl.R.set('1', false); ctl.te.set(S.TE, false); ctl.errUs.set(S.errUs, false); ctl.errDeg.set(S.errDeg, false); ctl.corUs.set(0, false); ctl.corDeg.set(0, false); pred.reset(); update(false, 'full'); } }));
    const mkT = (id, label, unit, help) => H.mkTile(T, id, label, unit, help);
    mkT('bw', 'Bandwidth per pixel, phase direction', 'Hz', '1 / (lines x echo spacing), multiplied by the parallel imaging factor.');
    mkT('shift', 'Displacement at the field error', 'pixels', 'The peak off-resonance divided by the bandwidth per pixel.');
    mkT('off', 'Peak off-resonance', 'Hz', 'The field error in ppm times the Larmor frequency at this field strength.');
    mkT('train', 'Echo train duration', 'ms');
    mkT('blur', 'T2* blur, white matter', 'pixels', 'Width of the point-spread function along the phase direction.');
    mkT('ghost', 'Ghost level', '%', 'The rms of the ghost relative to the rms of the main image.');
    mkT('where', 'Ghost position', 'pixels', 'Half the field of view from the object.');
    const pred = ui.predict({ id: ID + '-pred', prompt: 'How many pixels does the most off-resonant region move along the phase-encode direction with the settings now?', unit: 'pixels', tolerance: 0.5, label: 'Predict the displacement' });
    const predShow = ui.button({ id: ID + '-pred-show', label: 'Show the displacement', size: 'small', kind: 'primary', onClick: () => { pred.reveal(F.epiShiftPixels(CUR ? CUR.peakHz : 0, NY, S.esp, S.R)); } });
    wb.panels.appendChild(ui.panel('Predict', [pred.el, predShow], { id: ID + '-pred-panel' }));
    const shiftBox = h('div', { id: ID + '-shift-chart' }), chShift = ctx.own(new BL.Chart(shiftBox, { aspect: 0.5, maxH: 320, minH: 220 }));
    wb.panels.appendChild(ui.panel('Displacement against field error', shiftBox, { id: ID + '-shift-panel', help: 'Displacement in pixels = off-resonance x lines x echo spacing / parallel imaging factor. The mark is the field error now.' }));
    const dwellP = h('p', { id: ID + '-dwell', class: 'mrphys-fast-note' });
    wb.panels.appendChild(ui.panel('The odd and even line error', [h('p', { text: 'The read-out gradient runs one way on odd lines and the other on even lines. A timing error of t microseconds shifts the odd lines by t / dwell pixels along the read direction, which is a phase ramp across k-space; a constant phase error adds to it. The residual after the correction is what makes the ghost.' }), dwellP], { id: ID + '-ghost-panel' }));

    let version = 0, K = null, Kvalid = false;
    function amps(set) { const a = {}; for (const k of Object.keys(set)) a[k] = set[k].pd * (1 - Math.exp(-2500 / set[k].t1)) * Math.exp(-S.TE / set[k].t2); return a; }
    function update(user, what) {
      const B0 = S.B0, set = {}; for (const r of BL.mr.tissues(B0)) set[r.key] = r;
      const off = F.offResonanceMap(ph, B0, S.ppm), peakHz = S.ppm * BL.mr.larmor(B0), bw = F.epiBandwidthPE(NY, S.esp, S.R), shift = F.epiShiftPixels(peakHz, NY, S.esp, S.R);
      const epsRes = F.timingToPixels(S.errUs - S.corUs, S.esp, NX), phiRes = S.errDeg - S.corDeg, A = amps(set);
      const psfWM = F.epiPsf(NY, S.esp, set.wm.t2s, S.R);
      T.bw.update({ value: bw, sub: 'for ' + NY + ' lines, spacing ' + fmt.sig(S.esp, 3) + ' ms' + (S.R > 1 ? ', factor ' + S.R : '') });
      T.off.update({ value: peakHz, sub: fmt.sig(S.ppm, 2) + ' ppm at ' + S.B0 + ' T' });
      T.shift.update({ value: shift, sub: 'peak off-resonance over the bandwidth per pixel' });
      T.train.update({ value: F.epiTrainMs(NY, S.esp, S.R, 1), sub: F.linesAcquired(NY, S.R, 1) + ' lines read' });
      T.blur.update({ value: psfWM.fwhm, sub: fmt.sig(psfWM.ratio, 3) + ' times the unblurred width; T2* ' + fmt.sig(set.wm.t2s, 3) + ' ms (typical)' });
      T.where.update({ value: NY / 2, sub: fmt.sig(NY / 2 * ph.dx, 3) + ' mm: half of the ' + fmt.sig(ph.fov, 3) + ' mm field of view' });
      dwellP.textContent = 'Read dwell time ' + fmt.sig(F.epiDwellUs(S.esp, NX), 3) + ' us (a typical read-out fraction of ' + F.EPI_READ_FRACTION + ' of the spacing, over ' + NX + ' points). Residual timing error ' + fmt.sig(S.errUs - S.corUs, 3) + ' us = ' + fmt.sig(epsRes, 3) + ' pixel shift of the odd lines; residual phase error ' + fmt.sig(phiRes, 3) + ' degrees.';
      // chart: displacement against field error, one line per parallel imaging factor
      const pp = [], max = 4; const mkS = R => { const a = []; for (let i = 0; i <= 20; i++) { const ppm = max * i / 20; a.push([ppm, F.epiShiftPixels(ppm * BL.mr.larmor(B0), NY, S.esp, R)]); } return a; };
      chShift.set({ x: { label: 'Field error', unit: 'ppm', min: 0, max: max }, y: { label: 'Displacement', unit: 'pixels', min: 0 }, series: [1, 2, 3, 4].map((R, i) => ({ name: 'Parallel imaging factor ' + R, color: '--s' + (i + 1), pts: mkS(R), width: 2 })),
        marks: [{ x: S.ppm, label: 'now' }], legendAlways: true, label: 'Displacement in pixels against field error for four parallel imaging factors at ' + S.B0 + ' T' });
      const my = ++version, ghostOnly = what === 'ghost' && K && Kvalid;
      if (!ghostOnly) Kvalid = false;
      status.textContent = 'Computing the image'; status.hidden = false;
      CUR = { S: S, peakHz: peakHz, shift: shift, bw: bw, ghostRatio: NaN, image: null, ref: null, done: false, psfWM: psfWM, epsRes: epsRes, phiRes: phiRes };
      const finishGhost = () => {
        const gj = F.ghostJob(K, NX, NY, { epsPx: epsRes, phiDeg: phiRes });
        H.run(gj, () => {
          if (my !== version) return;
          const mag = F.magnitudeOf(gj.total), ref = BL.mr.render(ph, k => (A[k] === undefined ? 0 : A[k])), peak = peakOf(ref);
          va.set({ data: mag, nx: NX, ny: NY, dx: ph.dx }); va.setWindow(0, peak * 1.1);
          vb.set({ data: ref, nx: NX, ny: NY, dx: ph.dx }); vb.setWindow(0, peak * 1.1);
          CUR.image = mag; CUR.ref = ref; CUR.ghostRatio = gj.ratio; CUR.done = true; status.hidden = true;
          T.ghost.update({ value: 100 * gj.ratio, sub: 'ghost at line offset ' + NY / 2 + ' (half the field of view)', state: gj.ratio < 0.02 ? 'good' : gj.ratio < 0.05 ? 'warn' : 'bad' });
          if (user) checkMissions();
        });
      };
      if (ghostOnly) { finishGhost(); return; }
      const t2s = {}; for (const k of Object.keys(set)) t2s[k] = set[k].t2s;
      const tj = F.epiJob(ph, A, t2s, { shiftMap: F.epiShiftMap(off, NY, S.esp, S.R), esp: S.esp, R: S.R });
      H.run(tj, () => { if (my !== version) return; K = { re: tj.kre, im: tj.kim }; Kvalid = true; finishGhost(); });
    }
    function checkMissions() {
      if (!MS || !MS.active) return;
      const id = MS.active();
      if (id !== 'mrphys-fast-ghost' || !CUR || !CUR.done) return;
      const g = CUR.ghostRatio;
      MS.step(id, 0); if (S.corUs !== 0 || S.corDeg !== 0) MS.step(id, 1);
      if (S.errUs + S.errDeg > 0) {
        MS.progress(id, clamp(1 - g / 0.2, 0, 1), 'ghost ' + fmt.sig(100 * g, 2) + ' %');
        if (g <= 0.05) { MS.step(id, 2); MS.complete(id, { stars: g <= 0.005 ? 3 : g <= 0.02 ? 2 : 1, value: 100 * g, unit: '%', note: 'Ghost level after the correction' }); }
      }
    }
    update(false, 'full');
    return function leave() { CUR = null; };
  }

  // ================================================================ scan-time calculator page
  function enterTime(wb, ctx) {
    const H = helpers(wb, ctx), ui = H.ui, M = H.M, MS = BL.missions;
    const S = Object.assign({}, F.SETUPS.time, F.KINDS.tse), T = {};
    const start = Object.assign({}, S);
    let startMs = null;                                              // the scan time the page opens with (the first update)
    const ph = BL.mr.phantom('head', 128), img = BL.mr.render(ph, { wm: 0.7, gm: 0.8, csf: 1, fat: 0.9, muscle: 0.6, lesion: 0.85 });
    const kv = ctx.own(M.kspaceView(wb.stage, { id: ID + '-k', label: 'k-space lines acquired', maxH: 380 }));
    kv.set(BL.mr.toKspace(img, 128, 128), 128, 128);
    const capK = h('p', { class: 'mrphys-fast-note', id: ID + '-k-note' });
    wb.stage.appendChild(capK);
    const ctl = {}, KE = Object.keys(F.KINDS);
    ctl.kind = ui.select({ id: ID + '-kind', label: 'Sequence', items: KE.map(k => [k, F.KINDS[k].name]), value: S.kind, onChange: v => { applyKind(v); update(true); } });
    const sl = (id, label, unit, min, max, step, key, extra) => (ctl[id] = H.mkSlider('c-' + id, label, unit, min, max, step, S[key], v => { S[key] = v; update(true); }, extra));
    sl('tr', 'Repetition time, TR', 'ms', 3, 12000, 1, 'TR', { log: true });
    ctl.ny = ui.select({ id: ID + '-c-ny', label: 'Phase-encode lines', items: [64, 128, 192, 256, 320, 384].map(v => [v, String(v)]), value: S.ny, numeric: true, onChange: v => { S.ny = v; update(true); } });
    ctl.nex = ui.stepper({ id: ID + '-c-nex', label: 'Averages', min: 1, max: 8, step: 1, value: S.nex, onChange: v => { S.nex = v; update(true); } });
    ctl.etl = ui.select({ id: ID + '-c-etl', label: 'Echo train length (lines per excitation)', items: [1, 2, 4, 8, 16, 32, 64, 128].map(v => [v, String(v)]), value: S.etl, numeric: true, onChange: v => { S.etl = v; update(true); } });
    ctl.esp = H.mkSlider('c-esp', 'Echo spacing', 'ms', 0.3, 30, 0.1, S.esp, v => { S.esp = v; update(true); });
    ctl.nc = H.mkSlider('c-nc', 'Echo that fills the centre of k-space', '', 1, 128, 1, S.nc || 1, v => { S.nc = v; update(true); });
    ctl.R = ui.seg({ id: ID + '-c-r', label: 'Parallel imaging factor', value: String(S.R), items: [['1', '1'], ['2', '2'], ['3', '3'], ['4', '4']], onChange: v => { S.R = +v; update(true); } });
    ctl.pf = ui.seg({ id: ID + '-c-pf', label: 'Partial Fourier fraction', value: String(S.pf), items: [['1', '1'], ['0.75', '0.75'], ['0.625', '0.625'], ['0.5', '0.5']], onChange: v => { S.pf = +v; update(true); } });
    ctl.slices = ui.stepper({ id: ID + '-c-slices', label: '2D slices', min: 1, max: 60, step: 1, value: S.slices, onChange: v => { S.slices = v; update(true); } });
    ctl.nz = ui.stepper({ id: ID + '-c-nz', label: '3D partitions (1 for 2D)', min: 1, max: 256, step: 1, value: S.nz, onChange: v => { S.nz = v; update(true); } });
    for (const g of [ui.group('Sequence', [ctl.kind, ctl.tr, ctl.etl, ctl.esp, ctl.nc]), ui.group('Matrix and coverage', [ctl.ny, ctl.nex, ctl.slices, ctl.nz]), ui.group('Acceleration', [ctl.R, ctl.pf]), ui.group('Display', [kv.controls({ idPrefix: ID + '-win' })], { collapsible: true, open: false })]) wb.rail.appendChild(g);
    wb.toolbar.appendChild(ui.button({ id: ID + '-reset', label: 'Reset set-up', icon: 'reset', kind: 'quiet', onClick: () => { Object.assign(S, F.SETUPS.time, F.KINDS.tse); applyKind('tse', true); ctl.R.set('1', false); ctl.pf.set('1', false); pred.reset(); update(false); } }));
    const mkT = (id, label, unit, help) => H.mkTile(T, id, label, unit, help);
    mkT('time', 'Scan time', '', 'TR x shots x partitions x averages x repeats for the slices that do not fit in one TR.');
    mkT('lines', 'Lines acquired', '', 'The matrix lines times the partial Fourier fraction, divided by the parallel imaging factor, rounded up.');
    mkT('shots', 'Excitations per partition', '', 'Lines acquired / echo train length, rounded up.');
    mkT('snr', 'Signal-to-noise against the start', '', 'sqrt(averages x partial Fourier fraction / parallel imaging factor) x sqrt(128 / lines), relative to the set-up you began with, at a fixed field of view: more lines mean smaller voxels, and signal-to-noise falls as 1 / sqrt(lines). For a 3D scan the slab thickness is held fixed, so more partitions mean thinner voxels and a further factor of 1 / sqrt(partitions). The noise amplification of parallel imaging is taken as 1.');
    mkT('te', 'Effective TE', 'ms');
    mkT('train', 'Echo train duration', 'ms');
    const pred = ui.predict({ id: ID + '-pred', prompt: 'What will the scan time be with the settings you have now?', unit: 's', tolerance: 0.05, relative: true, label: 'Predict the scan time' });
    const predShow = ui.button({ id: ID + '-pred-show', label: 'Show the scan time', size: 'small', kind: 'primary', onClick: () => pred.reveal(F.scanTime(opts()) / 1000) });
    wb.panels.appendChild(ui.panel('Predict', [pred.el, predShow], { id: ID + '-pred-panel' }));
    const cmp = ui.table({ id: ID + '-cmp', caption: 'Scan time of each sequence', showCaption: false, dense: true, columns: [{ key: 'name', label: 'Sequence' }, { key: 'lines', label: 'Lines', num: true }, { key: 'etl', label: 'Lines per excitation', num: true }, { key: 'time', label: 'Scan time', num: true }, { key: 'sec', label: 'Seconds', num: true, cellId: r => ID + '-cmp-' + r.key }], rows: [] });
    wb.panels.appendChild(ui.panel('The five sequences with these acceleration settings', [cmp, h('p', { class: 'mrphys-fast-note', text: 'Each row uses the typical repetition time, matrix, averages and echo train of its own sequence, with the acceleration and partial Fourier you set here.' })], { id: ID + '-cmp-panel', span: 'all' }));
    const etlBox = h('div', { id: ID + '-etl-chart' }), chEtl = ctx.own(new BL.Chart(etlBox, { aspect: 0.5, maxH: 320, minH: 220 }));
    wb.panels.appendChild(ui.panel('Scan time against echo train length', etlBox, { id: ID + '-etl-panel' }));
    const limitsP = h('p', { id: ID + '-limits-now', role: 'status' });
    wb.panels.appendChild(ui.panel('Limits of the race', [limitsP], { id: ID + '-race-panel' }));

    function applyKind(k, noFire) {
      Object.assign(S, F.KINDS[k], { kind: k }); S.nc = F.KINDS[k].nc || 1;
      for (const [id, v] of [['tr', S.TR], ['esp', S.esp], ['nc', S.nc]]) ctl[id].set(v, false);
      ctl.ny.set(S.ny, false); ctl.nex.set(S.nex, false); ctl.etl.set(S.etl, false); ctl.slices.set(S.slices, false); ctl.nz.set(S.nz, false); ctl.kind.set(k, false);
    }
    const opts = (o2) => { const o = Object.assign({}, S, o2 || {}); o.sliceMs = o.nz > 1 ? 0 : F.sliceMs(o.kind, { TE: o.TE, etl: o.etl, esp: o.esp }); return o; };
    function update(user) {
      const o = opts(), info = F.scanInfo(o), ref = opts({}), tseLike = S.kind === 'tse', nc = clamp(S.nc || 1, 1, Math.min(S.etl, 128));
      const te = tseLike ? nc * S.esp : S.TE, train = S.etl * (S.kind === 'epi' || tseLike ? S.esp : 0);
      const snr = F.snrFactor(o) / F.snrFactor(start);
      if (startMs === null) startMs = info.ms;
      T.time.update({ value: mmss(info.ms), sub: fmt.sig(S.TR, 4) + ' ms x ' + info.shots + ' shots' + (S.nz > 1 ? ' x ' + S.nz + ' partitions' : '') + ' x ' + S.nex + (info.concatenations > 1 ? ' x ' + info.concatenations + ' repeats (' + S.slices + ' slices, ' + info.slicesPerTR + ' fit in one TR)' : '') });
      T.lines.update({ value: info.lines, sub: S.ny + ' x ' + S.pf + ' / ' + S.R });
      T.shots.update({ value: info.shots, sub: info.lines + ' lines / ' + S.etl });
      T.snr.update({ value: snr, sub: snr < 0.6 ? 'below 60 % of the start' : 'against the start' });
      T.te.update({ value: te, sub: tseLike ? 'echo ' + nc + ' x ' + fmt.sig(S.esp, 3) + ' ms' : 'the echo time set by the sequence' });
      T.train.update({ value: train, sub: train ? S.etl + ' echoes' : 'not a train' });
      ctl.nc.hidden = !tseLike; ctl.esp.hidden = !(tseLike || S.kind === 'epi');
      // the k-space picture: the 128-line grid with the same fractions
      const mask = BL.mr.lineMask(128, { R: S.R, partial: S.pf, acs: S.R > 1 ? 0.08 : 0 });
      kv.mask(mask); kv.rows([]);
      let on = 0; for (let i = 0; i < 128; i++) if (mask[i]) on++;
      capK.textContent = 'Dimmed lines are not acquired. The picture uses a 128-line grid with the acceleration and partial Fourier you set: ' + on + ' of 128 lines (' + fmt.sig(100 * on / 128, 3) + ' %), plus a small central block when R is above 1.';
      // comparison table
      cmp.setRows(KE.map(k => { const d = Object.assign({}, F.KINDS[k], { R: S.R, pf: S.pf, kind: k }), oo = Object.assign({}, d, { sliceMs: d.nz > 1 ? 0 : F.sliceMs(k, d) }), inf = F.scanInfo(oo); return { key: k, name: d.name, lines: inf.lines, etl: d.etl, time: mmss(inf.ms), sec: inf.ms / 1000 }; }));
      // chart: time against echo train length for the current protocol
      const pts = []; for (const e of [1, 2, 4, 8, 16, 32, 64, 128]) pts.push([e, F.scanTime(opts({ etl: e })) / 1000]);
      chEtl.set({ x: { label: 'Echo train length', unit: 'echoes', min: 1, max: 128, log: true }, y: { label: 'Scan time', unit: 's', min: 0 }, series: [{ name: F.KINDS[S.kind].name + ' with your settings', color: '--s1', pts: pts, width: 2, markers: true }], marks: [{ x: S.etl, label: 'now' }], legendAlways: true,
        label: 'Scan time against echo train length at TR ' + fmt.sig(S.TR, 4) + ' ms with ' + S.ny + ' lines' });
      const lim = race(info, te, train, snr);
      limitsP.textContent = lim.text;
      CUR = { S: S, info: info, te: te, train: train, snr: snr, race: lim };
      if (user) checkMissions(lim);
    }
    function race(info, te, train, snr) {
      const okT = info.ms <= 90000, okTE = S.kind === 'tse' && te >= 90 && te <= 110, okTrain = train <= 200;
      const text = (S.kind === 'tse' ? '' : 'The race is for the turbo spin echo. ') + 'Under 90 s: ' + (okT ? 'yes' : 'no') + ' (' + mmss(info.ms) + '). Effective TE 90 to 110 ms: ' + (okTE ? 'yes' : 'no') + ' (' + fmt.sig(te, 3) + ' ms). Echo train at most 200 ms: ' + (okTrain ? 'yes' : 'no') + ' (' + fmt.sig(train, 3) + ' ms). Signal-to-noise ' + fmt.sig(100 * snr, 3) + ' % of the start.';
      return { okT: okT, okTE: okTE, okTrain: okTrain, text: text, ms: info.ms, snr: snr };
    }
    function checkMissions(lim) {
      if (!MS || !MS.active) return;
      const id = MS.active();
      if (id !== 'mrphys-fast-race') return;
      // What the trainee now has to do: the page opens at 128 s with the effective TE (100 ms) and the echo train (160 ms) already in range,
      // so those two limits and "check the tile" credited steps on their own. Now each step needs the scan to be shorter than it started:
      // under two minutes, then under 90 s with the effective TE still in range, then all three limits. Progress is the share of the way
      // from the starting scan time to 90 s (0 at the start), cut to 70 % for each limit that is out of range.
      if (S.kind === 'tse' && lim.ms < 120000) MS.step(id, 0);
      if (lim.okT && lim.okTE) MS.step(id, 1);
      if (lim.okT && lim.okTE && lim.okTrain) MS.step(id, 2);
      MS.progress(id, clamp((startMs - lim.ms) / Math.max(startMs - 90000, 1), 0, 1) * (lim.okTE ? 1 : 0.7) * (lim.okTrain ? 1 : 0.7), mmss(lim.ms));
      if (lim.okT && lim.okTE && lim.okTrain) MS.complete(id, { stars: lim.ms <= 60000 && lim.snr >= 0.6 ? 3 : lim.snr >= 0.6 ? 2 : 1, value: lim.ms / 1000, unit: 's', note: 'Scan time with effective TE ' + fmt.sig(CUR.te, 3) + ' ms and ' + fmt.sig(100 * lim.snr, 3) + ' % of the starting signal-to-noise' });
    }
    update(false);
    return function leave() { CUR = null; };
  }

  BL.addStyle('mrphys_fast',
    '.mrphys-fast-pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--sp-3,12px)}' +
    '@media (max-width:640px){.mrphys-fast-pair{grid-template-columns:minmax(0,1fr)}}' +
    '.mrphys-fast-cap{font-size:var(--t-xs,12px);color:var(--screen-dim);padding:6px 8px 0}' +
    '.mrphys-fast-note{font-size:var(--t-s,13px);color:var(--ink-2);margin:var(--sp-2,8px) 0 0}');
})();
