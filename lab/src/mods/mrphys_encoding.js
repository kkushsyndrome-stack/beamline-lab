/* MR physics lab, part 3: Spatial encoding. A slice is cut by a radio-frequency pulse played in a gradient, the position along the
   read direction is written into frequency, and the position along the phase direction is written into a phase that changes from one
   repetition to the next. The page builds a 2D image in that order: slice, read, phase, then an image assembled line by line.

   Pure calculations live in BL.mr.encoding (units as in the engine: time ms, frequency Hz, gradient mT/m, position mm, angle degrees;
   GAMMA_BAR in MHz/T is numerically Hz per (mT/m x mm)). Nothing here is read from the engine at load; every call reads BL.mr.* at run time.

   SLICE
     sliceThickness(bwHz, G)  = bw / (GAMMA_BAR G) mm.   sliceOffset(dfHz, G) = df / (GAMMA_BAR G) mm.   sliceFrequency(zMm, G) Hz.
     rfBandwidth(thickMm, G) Hz.   gradientForSlice(thickMm, bwHz) mT/m.
     RF_KINDS: sinc (truncated), hann (sinc with a Hann window), gauss, rect.   rfBandwidthOf(kind, durMs, lobes) -> Hz: the width of the
       pass band (full width at half height of the profile for a Gaussian and a block pulse).
     envFn(kind, lobes) -> s in 0..1 -> amplitude.   envelope(kind, n, { lobes }) -> Float64Array of n samples at the middle of each piece.
     sliceProfileFT(kind, durMs, G, { lobes, zmax, nz }) -> { z, mag (relative to the centre of the pass band), fwhmMm, dz }: the small-flip
       profile, the magnitude of the Fourier transform of the envelope read at f = GAMMA_BAR G z.
     sliceProfileBloch(kind, durMs, G, flip, { lobes, zmax, nz, steps, rephase, offsetHz }) -> { z, mag, mx, my, mz, fwhmMm, net, coherence, peak }: the
       engine's Bloch simulation of the same pulse (no relaxation) with positions along the gradient; rephase is the area of the lobe after the
       pulse in units of half the select-gradient area (1 is the usual rule), played at -rephase G for durMs / 2.
     profileCompare(kind, durMs, G, flips, o) -> [{ flip, fwhmFT, fwhmBloch, diffPct }].
     rephaseSignal(kind, frac, lobes) -> the small-flip signal left after a rephasing lobe of area frac (relative to frac = 1): the pulse
       envelope read where the gradient area still to come equals the lobe's area, env(1 - frac / 2) / env(1 / 2).
   READ
     readFOV(bwHz, G) mm.  bandwidthPerPixel(bwHz, n) Hz.  readGradient(bwHz, fovMm) mT/m.  readoutTime(bwHz, n) ms.
     fatShiftHz(B0).  fatShiftPixels(B0, bwPerPixelHz).  fatShiftMm(B0, G).  relativeNoise(bwHz, refHz) = sqrt(bw / ref).
     readSignal(segs, { G, bw, n }) -> { t (ms), re, im }: the exact signal of a 1D object of constant pieces segs = [{ x0, x1, rho, df }]
       (mm, density, resonance offset Hz) sampled n times at the dwell time 1 / bw.
     readRecon(sig, { G, bw, n }) -> { x (mm), re, im, mag, dx, fov }: the inverse Fourier transform of that signal.   readTruth(segs, o).
   PHASE
     phaseFOV(dG, durMs) = 1000 / (GAMMA_BAR dG dur) mm.   phaseStep(fovMm, durMs) mT/m.   phaseOf(yMm, G, durMs) degrees.
     pixelSize(fov, n).  scanTime(lines, TRms, nex) s.
   IMAGE
     acquireGrid(master, fovX, fovY, nx, ny) -> Float32Array: the object sampled on an nx x ny grid with the given fields of view; what lies
       outside a field of view folds back (the repeat at every field of view that sampling in k-space implies).
     reconLines(k, nx, ny, order, count) -> { re, im, mag, mask }: the image from the first count lines of the order.
     objectExtent(master) -> { x, y } mm.
*/
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt;
  BL.mr = BL.mr || {};
  const E = BL.mr.encoding = BL.mr.encoding || {};
  const PI = Math.PI;
  const gb = () => BL.mr.GAMMA_BAR;

  // ================================================================ slice
  E.sliceThickness = (bwHz, G) => bwHz / (gb() * G);
  E.sliceOffset = (dfHz, G) => dfHz / (gb() * G);
  E.sliceFrequency = (zMm, G) => gb() * G * zMm;
  E.rfBandwidth = (thickMm, G) => gb() * G * thickMm;
  E.gradientForSlice = (thickMm, bwHz) => bwHz / (gb() * thickMm);
  E.RF_KINDS = ['sinc', 'hann', 'gauss', 'rect'];
  E.RF_NAMES = { sinc: 'Truncated sinc', hann: 'Windowed sinc', gauss: 'Gaussian', rect: 'Rectangular block' };
  // the width of a block pulse's profile at half height, in units of 1 / duration: solve sin(pi x) / (pi x) = 1/2 and double it
  const RECT_FWHM = (function () { let a = 0, b = 1; for (let i = 0; i < 60; i++) { const m = (a + b) / 2; if (Math.sin(PI * m) / (PI * m) > 0.5) a = m; else b = m; } return 2 * a; })();
  E.rfBandwidthOf = function (kind, durMs, lobes) {
    if (kind === 'gauss') return 1000 * 6 * 2 * Math.sqrt(2 * Math.LN2) / (2 * PI * durMs);     // envelope exp(-18 (s - 1/2)^2): sigma_t = dur / 6
    if (kind === 'rect') return 1000 * RECT_FWHM / durMs;
    return 2000 * (lobes || 2) / durMs;                                                       // sinc: pass band 2 L / dur
  };
  E.envFn = function (kind, lobes) {
    const L = lobes || 2;
    if (kind === 'gauss') return s => Math.exp(-0.5 * Math.pow(3 * (2 * s - 1), 2));
    if (kind === 'rect') return () => 1;
    const win = kind === 'hann' ? s => 0.5 * (1 + Math.cos(PI * (2 * s - 1))) : () => 1;
    return s => { const x = L * (2 * s - 1); return (Math.abs(x) < 1e-12 ? 1 : Math.sin(PI * x) / (PI * x)) * win(s); };
  };
  E.envelope = function (kind, n, o) {
    const f = E.envFn(kind, o && o.lobes), out = new Float64Array(n);
    for (let k = 0; k < n; k++) out[k] = f((k + 0.5) / n);
    return out;
  };
  const zGrid = (zmax, nz) => { const z = new Float64Array(nz); for (let j = 0; j < nz; j++) z[j] = zmax * (2 * (j + 0.5) / nz - 1); return z; };
  E.sliceProfileFT = function (kind, durMs, G, o) {
    o = o || {};
    const zmax = o.zmax || 40, nz = o.nz || 256, n = o.n || 128, z = zGrid(zmax, nz), env = E.envelope(kind, n, o), mag = new Float64Array(nz);
    let centre = 0; for (let k = 0; k < n; k++) centre += env[k];
    const dt = durMs / n;
    for (let j = 0; j < nz; j++) {
      const w = 2 * PI * gb() * G * z[j] * dt / 1000;
      let re = 0, im = 0;
      for (let k = 0; k < n; k++) { const a = w * (k + 0.5); re += env[k] * Math.cos(a); im -= env[k] * Math.sin(a); }
      mag[j] = Math.hypot(re, im) / centre;
    }
    const dz = 2 * zmax / nz;
    return { z: z, mag: mag, dz: dz, fwhmMm: BL.mr.fwhm(mag) * dz };
  };
  E.sliceProfileBloch = function (kind, durMs, G, flip, o) {
    o = o || {};
    const zmax = o.zmax || 40, nz = o.nz || 256, mr = BL.mr, z = zGrid(zmax, nz);
    const ens = mr.ensemble({ n: 1, nx: nz, width: 2 * zmax, t1: Infinity, t2: Infinity, df: -(+o.offsetHz || 0) });       // a pulse offset by +f is the same as every spin offset by -f
    const ev = [{ type: 'rf', flip: flip, dur: durMs, shape: kind === 'hann' ? 'sinc' : kind, lobes: o.lobes || 2, window: kind === 'hann' ? 'hann' : undefined, G: G, steps: o.steps || 128 }];
    const rp = o.rephase === undefined ? 0 : +o.rephase;
    if (rp > 0) ev.push({ type: 'wait', dur: durMs / 2, G: -rp * G });
    mr.runner(ens, ev, { dt: durMs, record: false }).toEnd();
    const mag = new Float64Array(nz);
    let sx = 0, sy = 0, sa = 0, peak = 0;
    for (let j = 0; j < nz; j++) { mag[j] = Math.hypot(ens.mx[j], ens.my[j]); sx += ens.mx[j]; sy += ens.my[j]; sa += mag[j]; if (mag[j] > peak) peak = mag[j]; }
    const norm = new Float64Array(nz); for (let j = 0; j < nz; j++) norm[j] = peak > 0 ? mag[j] / peak : 0;
    const dz = 2 * zmax / nz;
    return { z: z, mag: norm, raw: mag, mx: ens.mx, my: ens.my, mz: ens.mz, peak: peak, dz: dz, fwhmMm: mr.fwhm(norm) * dz, net: Math.hypot(sx, sy) / nz, coherence: sa > 0 ? Math.hypot(sx, sy) / sa : 0 };
  };
  E.profileCompare = function (kind, durMs, G, flips, o) {
    const ft = E.sliceProfileFT(kind, durMs, G, o).fwhmMm;
    return (flips || [10, 90]).map(f => { const b = E.sliceProfileBloch(kind, durMs, G, f, Object.assign({}, o, { rephase: 0 })).fwhmMm; return { flip: f, fwhmFT: ft, fwhmBloch: b, diffPct: 100 * (b - ft) / ft }; });
  };
  E.rephaseSignal = function (kind, frac, lobes) { const f = E.envFn(kind, lobes); return f(Math.max(0, Math.min(1, 1 - frac / 2))) / f(0.5); };

  // ================================================================ read direction
  E.readFOV = (bwHz, G) => bwHz / (gb() * G);
  E.bandwidthPerPixel = (bwHz, n) => bwHz / n;
  E.readGradient = (bwHz, fovMm) => bwHz / (gb() * fovMm);
  E.readoutTime = (bwHz, n) => n * 1000 / bwHz;
  E.fatShiftHz = B0 => BL.mr.fatWaterHz(B0);
  E.fatShiftPixels = (B0, bwPerPixelHz) => BL.mr.fatWaterHz(B0) / bwPerPixelHz;
  E.fatShiftMm = (B0, G) => BL.mr.fatWaterHz(B0) / (gb() * G);
  E.relativeNoise = (bwHz, refHz) => Math.sqrt(bwHz / refHz);
  // signal of constant pieces: rho times the integral of exp(-2 pi i (a x + df) t) over x, with a = GAMMA_BAR G (Hz per mm) and t in seconds
  E.readSignal = function (segs, o) {
    const n = o.n, a = gb() * o.G, re = new Float64Array(n), im = new Float64Array(n), t = new Float64Array(n);
    for (let k = 0; k < n; k++) {
      const ts = (k - n / 2) / o.bw; t[k] = ts * 1000;
      let sr = 0, si = 0;
      for (const s of segs) {
        const df = s.df || 0, w = 2 * PI * a * ts, base = -2 * PI * df * ts;
        let ir, ii;                                                        // integral of exp(-i w x) from x0 to x1
        if (Math.abs(w) < 1e-12) { ir = s.x1 - s.x0; ii = 0; }
        else { ir = (Math.sin(w * s.x1) - Math.sin(w * s.x0)) / w; ii = (Math.cos(w * s.x1) - Math.cos(w * s.x0)) / w; }
        const c = Math.cos(base), sn = Math.sin(base);
        sr += s.rho * (ir * c - ii * sn); si += s.rho * (ir * sn + ii * c);
      }
      re[k] = sr; im[k] = si;
    }
    return { t: t, re: re, im: im };
  };
  E.readRecon = function (sig, o) {
    const mr = BL.mr, n = o.n, fov = E.readFOV(o.bw, o.G), dx = fov / n;
    const re = mr.ifftshift(Float64Array.from(sig.re), n), im = mr.ifftshift(Float64Array.from(sig.im), n);
    mr.ifft1(re, im);
    const rr = mr.fftshift(re, n), ri = mr.fftshift(im, n), mag = new Float64Array(n), x = new Float64Array(n);
    for (let m = 0; m < n; m++) { rr[m] /= dx; ri[m] /= dx; mag[m] = Math.hypot(rr[m], ri[m]); x[m] = (m - n / 2) * dx; }
    return { x: x, re: rr, im: ri, mag: mag, dx: dx, fov: fov };
  };
  E.readTruth = function (segs, o) {
    const n = o.n, fov = E.readFOV(o.bw, o.G), dx = fov / n, out = new Float64Array(n);
    for (let m = 0; m < n; m++) { const x = (m - n / 2) * dx; let v = 0; for (const s of segs) if (x >= s.x0 && x < s.x1) v += s.rho; out[m] = v; }
    return out;
  };

  // ================================================================ phase direction
  E.phaseFOV = (dG, durMs) => 1000 / (gb() * dG * durMs);
  E.phaseStep = (fovMm, durMs) => 1000 / (gb() * fovMm * durMs);
  E.phaseOf = (yMm, G, durMs) => 360 * gb() * G * yMm * durMs / 1000;
  E.pixelSize = (fov, n) => fov / n;
  E.scanTime = (lines, TRms, nex) => lines * TRms * (nex || 1) / 1000;

  // ================================================================ the object, sampled on a grid
  // master = { data (Float32Array, n x n, row 0 at the top), n, fov (mm) }: the object over its own field of view, zero outside.
  E.acquireGrid = function (master, fovX, fovY, nx, ny) {
    const M = master.n, m0 = master.fov / M, px = fovX / nx, py = fovY / ny, out = new Float32Array(nx * ny);
    const ssx = Math.max(1, Math.min(4, Math.round(px / m0))), ssy = Math.max(1, Math.min(4, Math.round(py / m0)));
    const ax = Math.max(0, Math.ceil((master.fov / 2 + fovX / 2) / fovX) - 1), ay = Math.max(0, Math.ceil((master.fov / 2 + fovY / 2) / fovY) - 1);
    const d = master.data, half = master.fov / 2;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      let s = 0;
      for (let b = 0; b < ssy; b++) {
        const y0 = (j + (b + 0.5) / ssy) * py - fovY / 2;
        for (let a = 0; a < ssx; a++) {
          const x0 = (i + (a + 0.5) / ssx) * px - fovX / 2;
          for (let q = -ay; q <= ay; q++) {
            const y = y0 + q * fovY; if (y < -half || y >= half) continue;
            const r = Math.floor((y + half) / m0) * M;
            for (let p = -ax; p <= ax; p++) { const x = x0 + p * fovX; if (x < -half || x >= half) continue; s += d[r + Math.floor((x + half) / m0)]; }
          }
        }
      }
      out[j * nx + i] = s / (ssx * ssy);
    }
    return out;
  };
  E.objectExtent = function (master) {
    const M = master.n, m0 = master.fov / M, d = master.data;
    let x0 = M, x1 = -1, y0 = M, y1 = -1;
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) if (d[j * M + i] > 0) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j; }
    return { x: (x1 - x0 + 1) * m0, y: (y1 - y0 + 1) * m0 };
  };
  E.reconLines = function (k, nx, ny, order, count) {
    const mr = BL.mr, mask = new Uint8Array(ny);
    for (let q = 0; q < Math.min(count, order.length); q++) mask[order[q]] = 1;
    const kk = mr.applyMask(k, nx, ny, mask), im = mr.toImage(kk, nx, ny);
    return { re: im.re, im: im.im, mag: mr.magnitude(im.re, im.im), mask: mask };
  };

  // ================================================================ the page: shared pieces
  const ID = 'mrphys-encoding';
  const MS = {
    step(id, i) { try { if (BL.missions && BL.missions.step) BL.missions.step(id, i); } catch (e) { /* a mission never breaks a page */ } },
    done(id, stars, value, unit, note) { try { if (BL.missions && BL.missions.complete) BL.missions.complete(id, { stars: stars, value: value, unit: unit, note: note }); } catch (e) { /* ignore */ } },
  };
  BL.addMission({ id: 'mrphys-encoding-slice3', section: 'mrphys', title: 'Cut a 3 mm slice', level: 1, preset: 'encoding-slice',
    goal: 'With the 4 ms pulse as it is, choose the slice-select gradient that gives a slice 3 mm thick, then move the slice 10 mm from the isocentre.',
    steps: ['Set the gradient for a 3 mm slice', 'Move the slice 10 mm along the gradient', 'Keep the slice phase-coherent after rephasing'],
    hint: 'Thickness is the RF bandwidth divided by the proton frequency shift per mm of gradient. The offset is a frequency, not a distance.',
    learn: 'A thinner slice needs a steeper gradient or a narrower pulse bandwidth, and a slice is moved by changing the pulse frequency, not the patient.',
    stars: ['Thickness within 0.1 mm of 3 mm', 'Slice centre within 1 mm of 10 mm', 'Phase coherence of at least 90 percent'] });
  BL.addMission({ id: 'mrphys-encoding-fatshift', section: 'mrphys', title: 'Squeeze the fat shift', level: 2, preset: 'encoding-read',
    goal: 'At 3 T, get the fat shift under one pixel while keeping the field of view between 220 and 260 mm. More bandwidth costs signal-to-noise: find the cheapest way.',
    steps: ['Choose 3 T', 'Raise the bandwidth and the gradient together', 'Get below half a pixel without a large noise penalty'],
    hint: 'The shift in pixels is the fat-water frequency difference divided by the bandwidth per pixel. A smaller matrix raises the bandwidth per pixel for the same total bandwidth.',
    learn: 'Chemical shift in pixels falls as bandwidth per pixel rises, but noise per pixel rises with the square root of the bandwidth.',
    stars: ['Under 1 pixel at 3 T with the field of view kept', 'Under half a pixel', 'Under half a pixel with at least 70 percent of the starting signal-to-noise'] });
  BL.addMission({ id: 'mrphys-encoding-trim', section: 'mrphys', title: 'Trim the field of view', level: 3, preset: 'encoding-phase',
    goal: 'The phase field of view is generous. Shrink it until the head just fits: no fold-over, and as little empty margin as you can leave.',
    steps: ['Raise the phase-encode step or its duration', 'Stop before the head folds', 'Leave a margin of 3 percent or less'],
    hint: 'The phase field of view is 1 / (proton frequency per mT/m x step x duration). Watch the right-hand image for the first sign of fold-over.',
    learn: 'A phase field of view smaller than the object folds it over; a much larger one wastes lines on empty space.',
    stars: ['Head fits, margin 15 percent or less', 'Margin 7.5 percent or less', 'Margin 3 percent or less'] });

  // the object: a head slice over 240 mm, built a row at a time (cached for the session)
  let MASTER = null;
  function withMaster(ctx, done) {
    if (MASTER) { done(MASTER); return null; }
    const mr = BL.mr, ph = mr.phantom('head', 8), sig = {}, M = 256, data = new Float32Array(M * M);
    let mx = 0;
    for (const t of mr.tissues(1.5)) { sig[t.key] = mr.se(t, 500, 20); if (sig[t.key] > mx) mx = sig[t.key]; }
    const val = ph.keys.map(k => (sig[k] || 0) / (mx || 1));
    let row = 0;
    return ctx.work(() => { for (let i = 0; i < M; i++) data[row * M + i] = val[ph.labelAt(2 * (i + 0.5) / M - 1, 1 - 2 * (row + 0.5) / M)]; row++; return row >= M; },
      { budget: 8, onDone() { MASTER = { data: data, n: M, fov: ph.fov }; done(MASTER); } });
  }
  const GBT = () => fmt.fix(BL.mr.GAMMA_BAR, 2) + ' MHz/T';
  const sliderOf = (id, label, min, max, step, value, unit, onChange, o) => BL.ui.slider(Object.assign({ id: id, label: label, min: min, max: max, step: step, value: value, unit: unit, onChange: onChange }, o));
  function chartIn(ctx, wb, id, title, o, panelOpts) {
    const box = h('div', { id: id + '-box' }), c = new BL.Chart(box, Object.assign({ aspect: 0.5, maxH: 300, minH: 190 }, o));
    ctx.own(c); wb.panels.appendChild(BL.ui.panel(title, box, Object.assign({ id: id }, panelOpts)));
    return c;
  }
  const tileOf = (wb, id, label, unit, o) => { const t = BL.ui.tile(Object.assign({ id: ID + '-tile-' + id, label: label, unit: unit || '' }, o)); wb.tiles.appendChild(t); return t; };
  function predictBlock(ctx, wb, id, prompt, unit, actual, o) {
    const p = BL.ui.predict(Object.assign({ id: ID + '-predict-' + id, prompt: prompt, unit: unit, relative: true, tolerance: 0.05 }, o));
    const btn = BL.ui.button({ id: ID + '-reveal-' + id, label: 'Show the answer', size: 'small', icon: 'eye', onClick: () => { p.reveal(actual()); } });
    wb.rail.appendChild(BL.ui.group('Predict first', [p.el, btn]));
    return p;
  }
  const duo = () => h('div', { class: 'mrphys-duo' });
  function seqPanel(ctx, wb, name, hi, o) {
    const sd = ctx.own(BL.mrphys.seqDiagram(null, { id: ID + '-seq', label: 'Pulse sequence: ' + name }));
    sd.set(BL.mrphys.seq.gradientEcho(Object.assign({ TE: 6, TR: 15 }, o))); sd.highlight(hi);
    wb.panels.appendChild(BL.ui.panel('The sequence, with ' + name + ' highlighted', sd.el, { id: ID + '-seqp', span: 'all' }));
    return sd;
  }

  // ================================================================ set-up 1: slice selection
  function drawSlice(c, s, st, info) {
    const dim = BL.css('--screen-dim') || '#8a97a8', acc = BL.css('--ss3') || '#4fd1c5', ZM = 100;
    c.save();
    c.beginPath(); for (let q = 0; q <= 72; q++) { const a = 2 * Math.PI * q / 72, p = s.toScreen(40 + 82 * Math.cos(a), 106 * Math.sin(a)); if (q) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); }
    c.closePath(); c.globalAlpha = 0.22; c.fillStyle = BL.mrphys.tissueColor('wm'); c.fill(); c.globalAlpha = 1; c.lineWidth = 1.5; c.strokeStyle = dim; c.stroke();
    // the frequency ramp: one strip per few millimetres, brighter where the proton frequency is higher
    for (let q = 0; q < 40; q++) {
      const a = s.toScreen(-140, -ZM + q * 2 * ZM / 40), b = s.toScreen(-124, -ZM + (q + 1) * 2 * ZM / 40);
      c.globalAlpha = 0.12 + 0.78 * q / 39; c.fillStyle = BL.css('--ss2') || '#f08a4b'; c.fillRect(a[0], Math.min(a[1], b[1]), b[0] - a[0], Math.abs(a[1] - b[1]) + 0.5);
    }
    c.globalAlpha = 1;
    for (const z of [-100, -50, 0, 50, 100]) { const p = s.toScreen(-143, z); s.text(String(z), p[0] - 3, p[1], { size: 11, align: 'right', baseline: 'middle', color: dim, halo: false }); }
    const zt = s.toScreen(-140, ZM + 14); s.text('Position along the gradient (mm)', zt[0], zt[1], { size: 12, color: dim, halo: false });
    // the slice: where the pulse frequency matches the proton frequency
    const top = info.zc + info.t / 2, bot = info.zc - info.t / 2, yT = s.toScreen(0, top)[1], yB = s.toScreen(0, bot)[1], mid = (yT + yB) / 2, hh = Math.max(Math.abs(yB - yT), 3), x0 = s.toScreen(-140, 0)[0], x1 = s.toScreen(148, 0)[0];
    c.globalAlpha = 0.38; c.fillStyle = acc; c.fillRect(x0, mid - hh / 2, x1 - x0, hh); c.globalAlpha = 1;
    c.strokeStyle = acc; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x0, mid - hh / 2); c.lineTo(x1, mid - hh / 2); c.moveTo(x0, mid + hh / 2); c.lineTo(x1, mid + hh / 2); c.stroke();
    c.setLineDash([4, 4]); c.strokeStyle = dim; c.lineWidth = 1; const y0 = s.toScreen(0, 0)[1]; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y0); c.stroke(); c.setLineDash([]);
    s.text('Isocentre', s.toScreen(-120, 0)[0], y0 - 5, { size: 11, color: dim });
    s.text('Slice: ' + fmt.sig(info.t, 3) + ' mm thick, centred ' + fmt.fix(info.zc, 1) + ' mm from the isocentre', x0, s.h - 26, { size: 12, color: BL.css('--screen-ink') || '#dfe7f3' });
    s.text('RF band: ' + fmt.sig(info.bw, 3) + ' Hz wide, ' + fmt.fix(info.df, 0) + ' Hz from the centre frequency', x0, s.h - 8, { size: 12, color: dim, halo: false });
    c.restore();
  }

  function enterSlice(wb, ctx) {
    const ui = BL.ui, mr = BL.mr, MID = 'mrphys-encoding-slice3';
    const st = { kind: 'sinc', lobes: 2, dur: 4, G: 10, df: 0, flip: 10, rephase: 1 };
    const cv = h('canvas', { id: ID + '-slice-canvas', role: 'img', 'aria-label': 'Slice selection: a gradient makes the proton frequency depend on position; the pulse band picks one slab' });
    const info = { t: 0, zc: 0, bw: 0, df: 0 };
    wb.stage.appendChild(h('div', { class: 'mrphys-pic' }, cv));
    const stage = ctx.own(ui.stage(cv, { world: { x0: -150, x1: 150, y0: -118, y1: 128 }, yUp: true, aspect: 0.62, minH: 220, maxH: 420, zoom: false, pad: 4, draw: (c, s) => drawSlice(c, s, st, info) }));
    const prof = chartIn(ctx, wb, ID + '-profile', 'Slice profile', { aspect: 0.5 });
    const envc = chartIn(ctx, wb, ID + '-env', 'The RF pulse envelope', { aspect: 0.4, maxH: 240 });
    const rep = chartIn(ctx, wb, ID + '-rephase', 'Signal left after the rephasing lobe (small flip angle)', { aspect: 0.4, maxH: 240 });
    const sd = seqPanel(ctx, wb, 'slice selection', ['rf90', 'ss', 'ssr']);
    const tThick = tileOf(wb, 'thick', 'Slice thickness', 'mm', { help: 'RF bandwidth / (gamma-bar x gradient), where gamma-bar is the proton frequency per tesla, ' + GBT() + '.' }), tBw = tileOf(wb, 'bw', 'RF bandwidth', 'Hz'), tPos = tileOf(wb, 'pos', 'Slice centre', 'mm', { help: 'Frequency offset of the pulse / (gamma-bar x gradient).' }),
      tFt = tileOf(wb, 'ft', 'Profile width from the pulse envelope', 'mm'), tBl = tileOf(wb, 'bloch', 'Profile width from the Bloch simulation', 'mm'),
      t90 = tileOf(wb, 'd90', 'Bloch against envelope at a 90 degree flip', '%'), tCoh = tileOf(wb, 'coh', 'Phase coherence across the slice', '%');
    const shape = ui.seg({ id: ID + '-rf', label: 'Pulse shape', items: E.RF_KINDS.map(k => [k, E.RF_NAMES[k]]), value: st.kind, onChange: v => { st.kind = v; lobes.setDisabled(v !== 'sinc' && v !== 'hann'); update(); } });
    const lobes = sliderOf(ID + '-lobes', 'Sinc lobes each side', 1, 4, 1, st.lobes, '', v => { st.lobes = v; update(); });
    const dur = sliderOf(ID + '-dur', 'Pulse duration', 1, 8, 0.25, st.dur, 'ms', v => { st.dur = v; update(); });
    const grad = sliderOf(ID + '-grad', 'Slice-select gradient', 1, 30, 0.05, st.G, 'mT/m', v => { st.G = v; update(); });
    const off = sliderOf(ID + '-offset', 'Pulse frequency offset', -6000, 6000, 10, st.df, 'Hz', v => { st.df = v; update(); });
    const flip = sliderOf(ID + '-flip', 'Flip angle for the Bloch check', 2, 90, 1, st.flip, 'degrees', v => { st.flip = v; update(); });
    const rp = sliderOf(ID + '-rephaseamt', 'Rephasing lobe area', 0, 2, 0.05, st.rephase, 'x half the select area', v => { st.rephase = v; update(); });
    lobes.setDisabled(false);
    wb.rail.appendChild(ui.group('Radio-frequency pulse', [shape, lobes, dur]));
    wb.rail.appendChild(ui.group('Gradient and slice position', [grad, off]));
    wb.rail.appendChild(ui.group('Cross-check and rephasing', [flip, rp]));
    const SC = { bw: 1500, G: 12 };
    predictBlock(ctx, wb, 'thick', 'A pulse with a bandwidth of ' + fmt.sig(SC.bw / 1000, 2) + ' kHz is played in a gradient of ' + SC.G + ' mT/m. What slice thickness does it cut?', 'mm', () => E.sliceThickness(SC.bw, SC.G));
    let cache = { key: '', v: null };
    function update(initial) {
      const bw = E.rfBandwidthOf(st.kind, st.dur, st.lobes), thick = E.sliceThickness(bw, st.G), zc = E.sliceOffset(st.df, st.G);
      const zmax = Math.max(20, Math.min(60, thick * 6)), o = { lobes: st.lobes, zmax: zmax, nz: 256 };
      const ft = E.sliceProfileFT(st.kind, st.dur, st.G, o), bl = E.sliceProfileBloch(st.kind, st.dur, st.G, st.flip, Object.assign({ rephase: st.rephase }, o));
      const blNoRp = bl;                                                    // the rephasing lobe is free precession: it changes the phase, not the size, of the signal
      const key = [st.kind, st.lobes, st.dur, st.G].join('|');
      if (cache.key !== key) cache = { key: key, v: E.profileCompare(st.kind, st.dur, st.G, [90], o)[0] };
      info.t = thick; info.zc = zc; info.bw = bw; info.df = st.df; stage.redraw();
      cv.setAttribute('aria-label', 'Slice selection: the slice is ' + fmt.sig(thick, 3) + ' mm thick and centred ' + fmt.fix(zc, 1) + ' mm from the isocentre; the RF band is ' + fmt.sig(bw, 3) + ' Hz wide.');
      const pts = (p, f) => { const a = []; for (let j = 0; j < p.z.length; j++) a.push([p.z[j] + zc, f ? f(j) : p.mag[j]]); return a; };
      prof.set({ x: { label: 'Position along the gradient', unit: 'mm' }, y: { label: 'Relative transverse magnetisation', min: 0, max: 1.25 },
        series: [{ name: 'Envelope transform (small flip angle)', color: '--s1', pts: pts(ft) }, { name: 'Bloch simulation, ' + st.flip + ' degree flip', color: '--s2', pts: pts(blNoRp), dash: [5, 3] }],
        marks: [{ x: zc - thick / 2, label: 'edge' }, { x: zc + thick / 2, label: 'edge' }], legendAlways: true, label: 'Slice profile: relative transverse magnetisation against position, from the pulse envelope transform and from a Bloch simulation.' });
      const ev = E.envelope(st.kind, 96, { lobes: st.lobes }), ep = []; for (let k = 0; k < ev.length; k++) ep.push([(k + 0.5) * st.dur / ev.length, ev[k]]);
      envc.set({ x: { label: 'Time', unit: 'ms' }, y: { label: 'Relative RF amplitude' }, series: [{ name: E.RF_NAMES[st.kind], color: '--s1', pts: ep }], label: 'The envelope of the RF pulse against time.' });
      const rpts = []; for (let q = 0; q <= 100; q++) { const f = 2 * q / 100; rpts.push([f, E.rephaseSignal(st.kind, f, st.lobes)]); }
      rep.set({ x: { label: 'Rephasing lobe area (1 = half the select area)', min: 0, max: 2 }, y: { label: 'Signal relative to the lobe area of 1' }, series: [{ name: 'Small-flip prediction', color: '--s1', pts: rpts }],
        marks: [{ x: st.rephase, label: 'now' }], label: 'Signal after the rephasing lobe against the lobe area: the pulse envelope read backwards from its end.' });
      tThick.update({ value: thick, sub: 'Nominal, from the RF bandwidth and the gradient' }); tBw.update({ value: bw, sub: E.RF_NAMES[st.kind] }); tPos.update({ value: zc, sub: 'Offset / (gamma-bar x gradient)' });
      tFt.update({ value: ft.fwhmMm, sub: 'Full width at half height' }); tBl.update({ value: bl.fwhmMm, sub: fmt.fix(100 * (blNoRp.fwhmMm - ft.fwhmMm) / ft.fwhmMm, 1) + ' % from the envelope estimate at ' + st.flip + ' degrees' });
      t90.update({ value: cache.v.diffPct, sub: 'Wider at large flip angles: the profile saturates', state: Math.abs(cache.v.diffPct) < 5 ? 'good' : 'warn' });
      tCoh.update({ value: 100 * bl.coherence, sub: 'Sum of the slice signals over their sum in size', state: bl.coherence >= 0.9 ? 'good' : bl.coherence >= 0.5 ? 'warn' : 'bad' });
      sd.cursor(null);
      if (!initial) {
        const okT = Math.abs(thick - 3) <= 0.1, okP = Math.abs(zc - 10) <= 1, okC = bl.coherence >= 0.9;
        if (okT) MS.step(MID, 0); if (okT && okP) MS.step(MID, 1); if (okT && okP && okC) MS.step(MID, 2);
        if (okT) MS.done(MID, okP ? (okC ? 3 : 2) : 1, thick, 'mm');
      }
      return { thick: thick, zc: zc, ft: ft, bl: bl, bw: bw };
    }
    update(true);
  }

  // ================================================================ set-up 2: frequency encoding
  function enterRead(wb, ctx) {
    const ui = BL.ui, MID = 'mrphys-encoding-fatshift', REF = 32000;
    const st = { B0: 1.5, G: 3.1, bwk: 32, n: 128, width: 120, fat: true };
    const sig = chartIn(ctx, wb, ID + '-signal', 'The signal during the read-out', { aspect: 0.4, maxH: 260 });
    const rec = chartIn(ctx, wb, ID + '-recon', 'The reconstructed profile (the spectrum of the signal)', { aspect: 0.5 }, { span: 'all' });
    const sd = seqPanel(ctx, wb, 'the read gradient', ['ro', 'rop', 'adc', 'echo']);
    const note = h('p', { id: ID + '-shiftnote' });
    wb.panels.appendChild(ui.panel('Chemical shift', note, { id: ID + '-shiftpanel' }));
    const tFov = tileOf(wb, 'fov', 'Field of view', 'mm', { help: 'Receiver bandwidth / (gamma-bar x read gradient), where gamma-bar is ' + GBT() + '.' }), tPix = tileOf(wb, 'pix', 'Pixel size', 'mm'), tBpp = tileOf(wb, 'bpp', 'Bandwidth per pixel', 'Hz'),
      tShift = tileOf(wb, 'shift', 'Fat shift', 'pixels'), tShiftMm = tileOf(wb, 'shiftmm', 'Fat shift', 'mm'), tNoise = tileOf(wb, 'snr', 'Signal-to-noise against 32 kHz', ''), tTime = tileOf(wb, 'time', 'Read-out time', 'ms');
    const field = ui.seg({ id: ID + '-b0', label: 'Field strength', items: [[1.5, '1.5 T'], [3, '3 T']], value: st.B0, onChange: v => { st.B0 = +v; update(); } });
    const grad = sliderOf(ID + '-readgrad', 'Read gradient', 1, 25, 0.05, st.G, 'mT/m', v => { st.G = v; update(); });
    const bw = sliderOf(ID + '-bw', 'Receiver bandwidth (whole read-out)', 8, 256, 1, st.bwk, 'kHz', v => { st.bwk = v; update(); });
    const mat = ui.seg({ id: ID + '-matrix', label: 'Samples along the read direction', items: [[64, '64'], [128, '128'], [256, '256']], value: st.n, onChange: v => { st.n = +v; update(); } });
    const wid = sliderOf(ID + '-width', 'Object width', 60, 260, 5, st.width, 'mm', v => { st.width = v; update(); });
    const fat = ui.toggle({ id: ID + '-fat', label: 'Fat layers at the edges', value: st.fat, onChange: v => { st.fat = !!v; update(); } });
    wb.rail.appendChild(ui.group('Scanner', [field, grad, bw, mat]));
    wb.rail.appendChild(ui.group('Object', [wid, fat]));
    const SC = { bw: 32000, G: 4 };
    predictBlock(ctx, wb, 'fov', 'A receiver bandwidth of ' + SC.bw / 1000 + ' kHz is used with a read gradient of ' + SC.G + ' mT/m. What field of view does the read direction cover?', 'mm', () => E.readFOV(SC.bw, SC.G));
    function segments() {
      const w = st.width, a = [{ x0: -w / 2, x1: w / 2, rho: 1, df: 0 }, { x0: -25, x1: -5, rho: -0.6, df: 0 }, { x0: 20, x1: 26, rho: 0.5, df: 0 }];
      if (st.fat) { const d = -E.fatShiftHz(st.B0); a.push({ x0: -w / 2 - 10, x1: -w / 2, rho: 0.9, df: d }, { x0: w / 2, x1: w / 2 + 10, rho: 0.9, df: d }); }
      return a;
    }
    function update(initial) {
      const bw = st.bwk * 1000, n = st.n, o = { G: st.G, bw: bw, n: n }, segs = segments();
      const S = E.readSignal(segs, o), R = E.readRecon(S, o), truth = E.readTruth(segs, o);
      const fov = E.readFOV(bw, st.G), bpp = E.bandwidthPerPixel(bw, n), shiftPx = E.fatShiftPixels(st.B0, bpp), shiftMm = E.fatShiftMm(st.B0, st.G), rel = 1 / E.relativeNoise(bw, REF);
      const sre = [], sim = [], rp = [], tp = [], step = Math.max(1, Math.floor(n / 256));
      for (let k = 0; k < n; k += step) { sre.push([S.t[k], S.re[k]]); sim.push([S.t[k], S.im[k]]); }
      for (let m = 0; m < n; m++) { rp.push([R.x[m], R.mag[m]]); tp.push([R.x[m], Math.max(0, truth[m])]); }
      sig.set({ x: { label: 'Time from the centre of the echo', unit: 'ms' }, y: { label: 'Signal (arbitrary units)' }, series: [{ name: 'Real part', color: '--s1', pts: sre }, { name: 'Imaginary part', color: '--s2', pts: sim, dash: [5, 3] }], legendAlways: true, label: 'The sampled read-out signal against time.' });
      rec.set({ x: { label: 'Position along the read gradient', unit: 'mm', min: -fov / 2, max: fov / 2 }, y: { label: 'Reconstructed magnitude (density)', min: 0 }, series: [{ name: 'Reconstructed', color: '--s1', pts: rp }, { name: 'Object, no chemical shift', color: '--s2', pts: tp, dash: [5, 3] }], legendAlways: true,
        label: 'The profile obtained by Fourier transform of the signal, beside the true object.' });
      const extent = st.width + (st.fat ? 20 : 0), folds = extent > fov;
      tFov.update({ value: fov, sub: folds ? 'The object is wider than this and folds over' : 'The object fits', state: folds ? 'bad' : 'good' }); tPix.update({ value: fov / n }); tBpp.update({ value: bpp, sub: 'Total bandwidth / samples' });
      tShift.update({ value: shiftPx, sub: 'Fat-water difference ' + fmt.fix(E.fatShiftHz(st.B0), 0) + ' Hz (typical) / bandwidth per pixel', state: shiftPx <= 1 ? 'good' : shiftPx <= 2 ? 'warn' : 'bad' });
      BL.clear(note); note.appendChild(h('span', { text: 'Fat resonates ' + fmt.fix(E.fatShiftHz(st.B0), 0) + ' Hz below water at ' + st.B0 + ' T (' + BL.mr.FAT_WATER_PPM + ' ppm of ' + fmt.fix(BL.mr.larmor(st.B0), 1) + ' MHz), ' })); note.appendChild(BL.mrphys.typical());
      note.appendChild(h('span', { text: '. In the image it is drawn that many pixels towards the low-frequency end of the read gradient, over its neighbour on one side and leaving a gap on the other.' }));
      tShiftMm.update({ value: shiftMm, sub: 'Towards the low-frequency end' }); tNoise.update({ value: rel, sub: 'Falls as the square root of the bandwidth rises' }); tTime.update({ value: E.readoutTime(bw, n) });
      if (!initial) {
        const okB = st.B0 === 3, okF = fov >= 220 && fov <= 260, okS1 = shiftPx <= 1, okS2 = shiftPx <= 0.5, okN = rel >= 0.7;
        if (okB) MS.step(MID, 0); if (okB && okF && okS1) MS.step(MID, 1); if (okB && okF && okS2) MS.step(MID, 2);
        if (okB && okF && okS1) MS.done(MID, okS2 ? (okN ? 3 : 2) : 1, shiftPx, 'pixels');
      }
      return { fov: fov, shiftPx: shiftPx, R: R };
    }
    update(true);
  }

  // ================================================================ set-up 3: phase encoding
  function enterPhase(wb, ctx) {
    const ui = BL.ui, MID = 'mrphys-encoding-trim', NX = 128;
    const st = { dG: 0.08, T: 1, ny: 128, p: 12 };
    const row = duo(); wb.stage.appendChild(row);
    const vA = ctx.own(BL.mrphys.imageView(row, { id: ID + '-weighted', label: 'The object multiplied by the phase pattern of this step', unit: 'a.u.', maxH: 380 }));
    const vB = ctx.own(BL.mrphys.imageView(row, { id: ID + '-folded', label: 'Image with this phase field of view', unit: 'a.u.', maxH: 380 }));
    wb.stage.appendChild(h('p', { class: 'mrphys-cap', id: ID + '-cap' }, 'Left: what one phase-encode step does to the object. Right: the image the whole set of steps gives with this phase field of view.'));
    const pc = chartIn(ctx, wb, ID + '-phasechart', 'Phase of the spins along the phase direction, this step', { aspect: 0.4, maxH: 260 });
    const sd = seqPanel(ctx, wb, 'the phase-encode gradient', ['pe']);
    const tFov = tileOf(wb, 'pefov', 'Phase field of view', 'mm', { help: '1 / (gamma-bar x gradient step x duration of the gradient), where gamma-bar is ' + GBT() + '.' }), tPix = tileOf(wb, 'pepix', 'Pixel size along the phase direction', 'mm'), tG = tileOf(wb, 'pegrad', 'Gradient of this step', 'mT/m'),
      tCyc = tileOf(wb, 'pecycles', 'Turns of phase across the head', ''), tPer = tileOf(wb, 'perpix', 'Phase change between neighbouring pixels', 'degrees'), tFold = tileOf(wb, 'fold', 'Fold-over', 'mm');
    const dG = sliderOf(ID + '-dg', 'Gradient step between repetitions', 0.02, 0.6, 0.005, st.dG, 'mT/m', v => { st.dG = v; update(); }, { decimals: 3 });
    const T = sliderOf(ID + '-dur', 'Duration of each phase-encode gradient', 0.5, 4, 0.1, st.T, 'ms', v => { st.T = v; update(); });
    const ny = ui.seg({ id: ID + '-ny', label: 'Phase-encode lines', items: [[64, '64'], [128, '128']], value: st.ny, onChange: v => { st.ny = +v; update(); } });
    const pstep = sliderOf(ID + '-step', 'Step shown (0 is the centre of k-space)', -64, 63, 1, st.p, '', v => { st.p = v; update(); });
    wb.rail.appendChild(ui.group('Phase-encode gradient', [dG, T, ny]));
    wb.rail.appendChild(ui.group('One step', [pstep]));
    const SC = { dG: 0.2, T: 1 };
    predictBlock(ctx, wb, 'fov', 'The phase-encode gradient changes by ' + SC.dG + ' mT/m from one repetition to the next, and each lasts ' + SC.T + ' ms. What phase field of view results?', 'mm', () => E.phaseFOV(SC.dG, SC.T));
    let master = null, ext = null;
    const fov0 = E.phaseFOV(st.dG, st.T);
    function update(initial) {
      if (!master) return null;
      const n = st.ny, p = Math.max(-n / 2, Math.min(n / 2 - 1, st.p)); if (p !== st.p) { st.p = p; pstep.set(p, false); }
      const fov = E.phaseFOV(st.dG, st.T), G = p * st.dG, dy = fov / n;
      const FOVX = master.fov, img = E.acquireGrid(master, FOVX, fov, NX, n), w = new Float32Array(NX * n);
      let mx = 0; for (let i = 0; i < img.length; i++) if (img[i] > mx) mx = img[i];
      for (let j = 0; j < n; j++) { const y = (j + 0.5) * dy - fov / 2, ph = E.phaseOf(y, G, st.T) * Math.PI / 180, c = Math.cos(ph); for (let i = 0; i < NX; i++) w[j * NX + i] = img[j * NX + i] * c; }
      vA.set({ data: w, nx: NX, ny: n, dx: FOVX / NX, dy: dy, keepWindow: true }); vA.setWindow(-mx, mx);
      vB.set({ data: img, nx: NX, ny: n, dx: FOVX / NX, dy: dy, keepWindow: true }); vB.setWindow(0, mx);
      const pts = []; for (let q = 0; q <= 600; q++) { const y = -fov / 2 + fov * q / 600, ph = E.phaseOf(y, G, st.T); pts.push([y, ((ph + 180) % 360 + 360) % 360 - 180]); }
      pc.set({ x: { label: 'Position along the phase direction', unit: 'mm', min: -fov / 2, max: fov / 2 }, y: { label: 'Phase', unit: 'degrees', min: -180, max: 180 }, series: [{ name: 'Step ' + p, color: '--s1', pts: pts }],
        marks: [{ x: -ext.y / 2, label: 'head' }, { x: ext.y / 2, label: 'head' }], label: 'The phase of spins along the phase direction for the chosen step, wrapped to plus and minus 180 degrees.' });
      const overlap = Math.max(0, ext.y - fov);
      tFov.update({ value: fov, sub: 'The head is ' + fmt.fix(ext.y, 0) + ' mm tall' }); tPix.update({ value: dy }); tG.update({ value: G, sub: 'Step number x gradient step' });
      tCyc.update({ value: p * ext.y / fov, sub: 'Whole turns of 360 degrees from the top to the bottom of the head' }); tPer.update({ value: 360 * p / n });
      tFold.update({ value: overlap, sub: overlap > 0 ? 'The ends of the head fold over each other' : 'No overlap', state: overlap > 0 ? 'bad' : 'good' });
      sd.cursor(null);
      if (!initial) {
        const ratio = fov / ext.y, ok1 = ratio >= 1 && ratio <= 1.15, ok2 = ratio <= 1.075, ok3 = ratio <= 1.03;
        if (fov < 0.95 * fov0) MS.step(MID, 0); if (ratio >= 1 && ratio <= 1.15) MS.step(MID, 1); if (ok3) MS.step(MID, 2);
        if (ok1) MS.done(MID, ok3 ? 3 : ok2 ? 2 : 1, 100 * (ratio - 1), 'percent margin');
      }
      return { fov: fov };
    }
    withMaster(ctx, m => { master = m; ext = E.objectExtent(m); update(true); });
  }

  // ================================================================ set-up 4: an image, line by line
  function enterBuild(wb, ctx) {
    const ui = BL.ui;
    let FOV = 240;                                             // the field of view of the phantom, taken from it once it is built
    const st = { n: 128, count: 0, TR: 500, rate: 40, playing: false };
    const row = duo(); wb.stage.appendChild(row);
    const vi = ctx.own(BL.mrphys.imageView(row, { id: ID + '-build-img', label: 'The image so far', unit: 'a.u.', maxH: 380 }));
    const kv = ctx.own(BL.mrphys.kspaceView(row, { id: ID + '-build-k', label: 'k-space, with the lines acquired so far', maxH: 380 }));
    const sd = seqPanel(ctx, wb, 'the phase-encode gradient', ['pe']);
    const tLines = tileOf(wb, 'lines', 'Phase-encode lines acquired', ''), tTime = tileOf(wb, 'scan', 'Scan time so far', 's'), tG = tileOf(wb, 'buildgrad', 'Phase-encode gradient of the latest line', 'mT/m'), tSim = tileOf(wb, 'sim', 'Likeness to the finished image', '%');
    let master = null, k = null, final = null, last = 0;
    const T = 1;
    const status = h('span', { class: 'wb-status' }, h('span', { class: 'lamp', id: ID + '-lamp' }, h('i'), 'Ready'));
    const play = ui.button({ id: ID + '-play', label: 'Play', icon: 'play', kind: 'primary', onClick: () => toggle() });
    const stepB = ui.button({ id: ID + '-stepline', label: 'One line', icon: 'step', onClick: () => { stop(); setCount(st.count + 1); } });
    const step8 = ui.button({ id: ID + '-step8', label: 'Eight lines', icon: 'chevrons-right', onClick: () => { stop(); setCount(st.count + 8); } });
    const reset = ui.button({ id: ID + '-reset', label: 'Reset', icon: 'reset', kind: 'quiet', onClick: () => { stop(); setCount(0); } });
    wb.toolbar.appendChild(play); wb.toolbar.appendChild(stepB); wb.toolbar.appendChild(step8); wb.toolbar.appendChild(reset); wb.toolbar.appendChild(h('span', { class: 'sep' })); wb.toolbar.appendChild(status);
    const lines = sliderOf(ID + '-lines', 'Share of the lines acquired', 0, 100, 1, 0, '%', v => { stop(); setCount(Math.round(st.n * v / 100)); });
    const rate = sliderOf(ID + '-rate', 'Speed', 5, 200, 5, st.rate, 'lines per second', v => { st.rate = v; });
    const tr = sliderOf(ID + '-tr', 'Repetition time', 100, 3000, 50, st.TR, 'ms', v => { st.TR = v; show(); });
    const mat = ui.seg({ id: ID + '-buildn', label: 'Phase-encode lines', items: [[64, '64'], [128, '128']], value: st.n, onChange: v => { stop(); st.n = +v; rebuild(); } });
    wb.rail.appendChild(ui.group('Acquisition', [mat, tr]));
    wb.rail.appendChild(ui.group('Playback', [lines, rate]));
    wb.stage.appendChild(h('p', { class: 'mrphys-cap', id: ID + '-buildcap' }, ctx.reduced() ? 'Motion is off: use One line or Eight lines, or drag the Lines acquired slider.' : 'Press Play. Lines arrive in order from the most negative phase-encode step; the image makes sense once the centre of k-space is in.'));
    if (ctx.reduced()) play.disabled = true;
    function rebuild() {
      if (!master) return;
      FOV = master.fov; const n = st.n, img = E.acquireGrid(master, FOV, FOV, n, n);
      k = BL.mr.toKspace(img, n, n); const full = BL.mr.toImage(k, n, n); final = BL.mr.magnitude(full.re, full.im);
      kv.set(k, n, n); kv.cols(false);
      st.count = Math.min(st.count, n); show(true);
    }
    function corr(a, b) { let sa = 0, sb = 0, sab = 0, saa = 0, sbb = 0; const N = a.length; for (let i = 0; i < N; i++) { sa += a[i]; sb += b[i]; sab += a[i] * b[i]; saa += a[i] * a[i]; sbb += b[i] * b[i]; } const c = (sab - sa * sb / N) / Math.sqrt(Math.max(1e-30, (saa - sa * sa / N) * (sbb - sb * sb / N))); return c; }
    function show(first) {
      if (!k) return;
      const n = st.n, c = st.count, order = []; for (let j = 0; j < n; j++) order.push(j);
      const r = E.reconLines(k, n, n, order, c);
      vi.set({ data: r.mag, nx: n, ny: n, dx: FOV / n, keepWindow: !first });
      if (first) { let mx = 0; for (let i = 0; i < final.length; i++) if (final[i] > mx) mx = final[i]; vi.setWindow(0, mx); }
      kv.mask(r.mask); kv.rows(c > 0 ? [c - 1] : []);
      const dG = E.phaseStep(FOV, T), gl = c > 0 ? (c - 1 - n / 2) * dG : 0;
      tLines.update({ value: c + ' of ' + n }); tTime.update({ value: c * st.TR / 1000, sub: 'Lines x repetition time' }); tG.update({ value: gl, sub: c > 0 ? 'Line ' + (c - 1 - n / 2) + ' from the centre' : 'Nothing acquired yet' });
      tSim.update({ value: c ? 100 * corr(r.mag, final) : 0, sub: 'Correlation with the image from every line' });
      sd.cursor(null);
    }
    function setCount(v) { st.count = Math.max(0, Math.min(st.n, Math.round(v))); lines.set(Math.round(100 * st.count / st.n), false); show(); if (st.count >= st.n) stop(); }
    function stop() { st.playing = false; last = 0; play.setLabel && play.setLabel('Play'); const l = status.querySelector('.lamp'); if (l) l.classList.remove('on'); }
    function toggle() {
      if (st.playing) { stop(); return; }
      if (st.count >= st.n) setCount(0);
      st.playing = true; play.setLabel && play.setLabel('Pause'); const l = status.querySelector('.lamp'); if (l) l.classList.add('on'); last = 0; carry = 0; tick();
    }
    let carry = 0;
    function tick() {
      ctx.frame(ts => {
        if (!st.playing) return;
        if (last) { carry += (ts - last) / 1000 * st.rate; const whole = Math.floor(carry); if (whole > 0) { carry -= whole; setCount(st.count + whole); } }
        last = ts;
        if (st.playing) tick();
      });
    }
    withMaster(ctx, m => { master = m; rebuild(); });
  }

  // ================================================================ the part
  (BL.MRPARTS = BL.MRPARTS || []).push({
    id: 'encoding', order: 3, title: 'Spatial encoding', tab: 'Encoding',
    blurb: 'How a slice, a position along the read direction and a position along the phase direction are written into the signal, and how a 2D image is assembled from them.',
    purpose: 'Build an image in the order the scanner does. A gradient makes the proton frequency depend on position: with an RF pulse it picks a slice, during the read-out it turns position into frequency, and stepped between repetitions it turns position into phase.',
    limits: 'Gradients are perfectly linear and switch instantly, with no eddy currents, concomitant fields or timing errors. The slice profiles come from the Fourier transform of the pulse envelope and from the engine’s Bloch simulation without relaxation. The read-out signal is that of a one-dimensional object of constant pieces, with fat as a chemical-shift offset from water (a typical value, from the engine). The 2D image uses a head-slice phantom with typical tissue values, averaged into pixels; fold-over is the image-domain repeat, and a scanner would also sample the read direction faster and filter it, which is not modelled.',
    about() {
      return [h('p', null, 'Three gradient roles share one idea: a gradient G adds a frequency of gamma-bar x G x position to every proton, where gamma-bar is the proton frequency per tesla (' + fmt.fix(BL.mr.GAMMA_BAR, 2) + ' MHz/T, which is the same number as Hz per mT/m per mm). Slice selection uses it while the RF pulse is on, so only a slab is in resonance. Frequency encoding uses it while the signal is read, so position becomes frequency. Phase encoding uses it for a short time before the read-out, with a different strength on every repetition, so position becomes a phase that steps from line to line.'),
        h('p', null, 'The same pulse is shown two ways in the slice set-up. For small flip angles the slice profile is the Fourier transform of the pulse envelope. A Bloch simulation of the same pulse agrees at small flip angles and departs from it as the flip angle grows, because the magnetisation saturates. The rephasing curve shows that the signal left after a rephasing lobe is the pulse envelope read at the moment the gradient area still to come equals the lobe area.'),
        h('p', null, 'For a book that follows the same order, see the recommended reading on the overview page. Other pages: ', h('a', { href: '#imaging-kspace' }, 'k-space editing'), ' and ', h('a', { href: '#imaging-distortion' }, 'geometric distortion and chemical shift'), '.')];
    },
    presets: [{ id: 'encoding-slice', title: 'Slice selection', hint: 'A gradient and a shaped pulse cut a slab' }, { id: 'encoding-read', title: 'Frequency encoding', hint: 'Position along the read direction becomes frequency' },
      { id: 'encoding-phase', title: 'Phase encoding', hint: 'Position along the phase direction becomes a stepped phase' }, { id: 'encoding-build', title: 'An image line by line', hint: 'Phase-encode lines arrive and the image forms' }],
    enter(wb, presetId, ctx) {
      const id = presetId || 'encoding-slice';
      if (id === 'encoding-read') enterRead(wb, ctx); else if (id === 'encoding-phase') enterPhase(wb, ctx); else if (id === 'encoding-build') enterBuild(wb, ctx); else enterSlice(wb, ctx);
      return function leave() { /* helpers handed to ctx.own are destroyed by the shell */ };
    },
  });
  BL.addStyle('mrphys-encoding', '.mrphys-duo{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:var(--sp-2,8px);padding:var(--sp-2,8px)}' +
    '.mrphys-cap{margin:0;padding:0 var(--sp-3,12px) var(--sp-3,12px);color:var(--screen-dim);font-size:var(--t-xs,12px)}');
})();
