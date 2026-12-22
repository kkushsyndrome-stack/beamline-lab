/* Beamline Lab: MLC and IMRT. How intensity modulation is made (a leaf model with rounded ends, tongue and groove,
 * transmission), delivered (sliding window, step and shoot, arcs), optimised (a small inverse planner) and checked
 * (gamma analysis). Everything is 2D and uses teaching kernels: there is no head-scatter model, no beam divergence
 * and no patient scatter beyond a Gaussian. BL.mlc holds the pure functions (tested in tools/t_mlc.mjs).
 *
 * Conventions: x is the direction of leaf travel and y runs across the leaves, both in cm at the isocentre. A leaf
 * bank A is on the left (low x) and bank B on the right. Fluence is in monitor-unit equivalents: an open field that is
 * on for 1 MU gives a fluence of 1 everywhere inside it. */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt;

  // =====================================================================================================
  // PART 1: pure functions
  // =====================================================================================================
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const erf = x => { const s = x < 0 ? -1 : 1, a = Math.abs(x), t = 1 / (1 + 0.3275911 * a); return s * (1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a)); };
  const Phi = z => 0.5 * (1 + erf(z / Math.SQRT2));

  // ---- the leaf model ----
  // A leaf is T cm deep along the beam. Its end is an arc of radius R (cm) cut off by the top and bottom faces, so a
  // ray that grazes the apex crosses almost no metal and a ray further in crosses a chord that grows to T.
  // Transmission through the full thickness is tIntra; tInter is the extra leakage between neighbouring leaves.
  function mkGeo(o) {
    o = o || {};
    const g = { R: o.R !== undefined ? o.R : 8, T: o.T !== undefined ? o.T : 6, tIntra: o.tIntra !== undefined ? o.tIntra : 0.012, tInter: o.tInter !== undefined ? o.tInter : 0.004,
      tg: o.tg !== undefined ? o.tg : 0.1, leafW: o.leafW || 0.5, ideal: !!o.ideal };
    if (g.ideal) { g.tIntra = 0; g.tInter = 0; g.tg = 0; }
    g.R = Math.max(g.R, g.T / 2 + 1e-6);
    g.mu = g.tIntra > 0 ? -Math.log(g.tIntra) / g.T : 1e9;
    g.dz = g.R - Math.sqrt(g.R * g.R - g.T * g.T / 4);       // depth into the leaf over which the arc is crossed
    g.tClosed = g.tIntra + g.tInter * (1 - g.tIntra);
    return g;
  }
  // transmission of one leaf end at depth d (cm) behind the apex; negative d is the open side.
  function leafEndTransmission(d, g) {
    if (g.ideal) return d > 0 ? 0 : 1;
    if (d <= 0) return 1;
    if (d >= g.dz) return g.tIntra;
    return Math.exp(-g.mu * 2 * Math.sqrt(Math.max(0, 2 * g.R * d - d * d)));
  }
  // fluence across one leaf pair, at x, for a left tip at a and a right tip at b (relative to the open field)
  function pairTransmission(x, a, b, g) {
    if (!(b > a)) return g.tClosed;
    if (g.ideal) return x >= a && x < b ? 1 : 0;
    let G = 1; const dl = a - x, dr = x - b;
    if (dl > 0) G *= leafEndTransmission(dl, g);
    if (dr > 0) G *= leafEndTransmission(dr, g);
    return G + g.tInter * (1 - G);
  }
  // dosimetric leaf gap: the extra width (cm) that makes the radiation gap bigger than the mechanical gap, from the
  // fluence integral through a wide gap, after subtracting the transmission background.
  function dlg(g) {
    if (g.ideal) return 0;
    const W = 6, n = 6000, dx = 2 * W / n, gap = 2;
    let I = 0;
    for (let i = 0; i < n; i++) { const x = -W + (i + 0.5) * dx; I += pairTransmission(x, -gap / 2, gap / 2, g) * dx; }
    const bgv = g.tIntra + g.tInter * (1 - g.tIntra);
    return (I - bgv * 2 * W) / (1 - bgv) - gap;
  }
  // integral of the fluence across a gap of width w, over a window of width Wn (cm): a number proportional to the
  // dose delivered at a point by a sliding gap (see gapError).
  function gapIntegral(w, g, Wn) {
    const n = 4000, dx = Wn / n; let I = 0;
    for (let i = 0; i < n; i++) { const x = -Wn / 2 + (i + 0.5) * dx; I += pairTransmission(x, -w / 2, w / 2, g) * dx; }
    return I;
  }
  // dose error (fraction) of a sliding-window field when the gap is wrong by err cm, for gaps in the list.
  function gapError(gaps, err, g, Wn) {
    return gaps.map(w => { const I0 = gapIntegral(w, g, Wn || 10), I1 = gapIntegral(Math.max(0, w + err), g, Wn || 10); return (I1 - I0) / I0; });
  }

  // ---- the fluence grid and the 2D fluence of a list of apertures ----
  // g = { x0, nx, dx, ny, dy, rows, leafW }. Segments: { w, a: [rows], b: [rows] } with w in MU.
  function mkGrid(nCols, d, rows, leafW, margin) {
    margin = margin === undefined ? 1 : margin;
    const dx = d / 5, W = nCols * d, nx = Math.round((W + 2 * margin) / dx), sub = Math.max(1, Math.round(leafW / 0.05));
    return { x0: -W / 2 - margin, nx: nx, dx: dx, rows: rows, leafW: leafW, sub: sub, dy: leafW / sub, ny: rows * sub, nCols: nCols, d: d, W: W, mapX0: -W / 2 };
  }
  function rowProfile(out, a, b, geo, G) {
    const nx = G.nx;
    if (!(b > a)) { out.fill(geo.tClosed); return; }
    const x0 = G.x0, dx = G.dx;
    for (let i = 0; i < nx; i++) out[i] = pairTransmission(x0 + (i + 0.5) * dx, a, b, geo);
  }
  function fluence2D(segs, geo, G, opt) {
    const R = G.rows, nx = G.nx, rowAcc = [], stripAcc = [], P = [];
    for (let r = 0; r < R; r++) { rowAcc.push(new Float64Array(nx)); P.push(new Float64Array(nx)); if (r < R - 1) stripAcc.push(new Float64Array(nx)); }
    const useTG = geo.tg > 0;
    for (const s of segs) {
      if (!(s.w > 0)) continue;
      for (let r = 0; r < R; r++) { rowProfile(P[r], s.a[r], s.b[r], geo, G); const acc = rowAcc[r], p = P[r]; for (let i = 0; i < nx; i++) acc[i] += s.w * p[i]; }
      if (useTG) for (let r = 0; r < R - 1; r++) { const acc = stripAcc[r], p = P[r], q = P[r + 1]; for (let i = 0; i < nx; i++) acc[i] += s.w * Math.sqrt(p[i] * q[i]); }
    }
    return assemble(rowAcc, stripAcc, geo, G);
  }
  // rows and tongue-and-groove strips -> one image (ny rows of nx)
  function assemble(rowAcc, stripAcc, geo, G) {
    const nx = G.nx, ny = G.ny, R = G.rows, F = new Float64Array(nx * ny), half = geo.tg / 2 + 1e-9;
    for (let iy = 0; iy < ny; iy++) {
      const y = (iy + 0.5) * G.dy, r = Math.min(R - 1, Math.floor(y / G.leafW)), yl = y - r * G.leafW;
      let src = rowAcc[r];
      if (geo.tg > 0) { if (yl <= half && r > 0) src = stripAcc[r - 1]; else if (G.leafW - yl <= half && r < R - 1) src = stripAcc[r]; }
      F.set(src, iy * nx);
    }
    return F;
  }
  const rowOf = (G, iy) => Math.min(G.rows - 1, Math.floor((iy + 0.5) * G.dy / G.leafW));
  // fluence of the middle of each row (not a strip), as one array per row
  function rowCentreFluence(F, G, r) {
    const iy = Math.floor((r + 0.5) * G.sub), out = new Float64Array(G.nx);
    for (let i = 0; i < G.nx; i++) out[i] = F[iy * G.nx + i];
    return out;
  }

  // ---- sliding window: the unidirectional sweep ----
  // I: target fluence at the beamlet centres (MU), d: spacing (cm), r: MU that pass while a leaf moves 1 cm at the
  // fastest allowed speed (dose rate in MU/s divided by leaf speed in cm/s). The leading leaf is bank B, the trailing
  // leaf is bank A, both moving to +x. Nodes run from one spacing before the first beamlet to one after the last.
  function slidingRow(I, d, r, x0) {
    const N = I.length, K = N + 2, x = new Float64Array(K), L = new Float64Array(K), T = new Float64Array(K), Ie = new Float64Array(K);
    for (let j = 0; j < N; j++) Ie[j + 1] = Math.max(0, I[j]);
    for (let k = 0; k < K; k++) x[k] = x0 + (k - 0.5) * d;
    for (let k = 1; k < K; k++) {
      const dI = Ie[k] - Ie[k - 1];
      if (dI >= 0) { L[k] = L[k - 1] + r * d; T[k] = L[k] + Ie[k]; } else { T[k] = T[k - 1] + r * d; L[k] = T[k] - Ie[k]; }
    }
    return { x: x, L: L, T: T, mu: T[K - 1] };
  }
  function slidingPlan(Imap, rows, N, d, r, x0) {
    const rs = []; let MU = 0;
    for (let q = 0; q < rows; q++) { const row = slidingRow(Imap.subarray(q * N, (q + 1) * N), d, r, x0); rs.push(row); if (row.mu > MU) MU = row.mu; }
    return { rows: rs, MU: MU, d: d, N: N, r: r };
  }
  // sum of the positive steps of the profile, starting from zero outside the field: the unidirectional MU
  function positiveGradientMU(I) { let s = 0, p = 0; for (let j = 0; j < I.length; j++) { if (I[j] > p) s += I[j] - p; p = I[j]; } return s; }
  // position of a leaf at monitor units m: times[k] is when the leaf is at x[k]
  function leafAt(times, x, m, hint) {
    const K = times.length; if (m <= times[0]) return x[0]; if (m >= times[K - 1]) return x[K - 1];
    let k = hint.k; while (k < K - 2 && times[k + 1] <= m) k++; hint.k = k;
    const dt = times[k + 1] - times[k]; return dt > 0 ? x[k] + (x[k + 1] - x[k]) * (m - times[k]) / dt : x[k + 1];
  }
  // the fluence the leaves would give with no transmission and sharp ends, at the points x (exact): time between the
  // leading leaf and the trailing leaf passing the point. Linear between nodes.
  function slidingIdealRow(row, xs) {
    const out = new Float64Array(xs.length), K = row.x.length;
    for (let i = 0; i < xs.length; i++) {
      const x = xs[i]; if (x <= row.x[0] || x >= row.x[K - 1]) { out[i] = 0; continue; }
      let k = Math.floor((x - row.x[0]) / (row.x[1] - row.x[0])); k = clamp(k, 0, K - 2);
      const f = (x - row.x[k]) / (row.x[k + 1] - row.x[k]);
      const Lx = row.L[k] + f * (row.L[k + 1] - row.L[k]), Tx = row.T[k] + f * (row.T[k + 1] - row.T[k]);
      out[i] = Tx - Lx;
    }
    return out;
  }
  // errors that can be injected into a delivery: gap (cm, widens the gap), bankOff (cm, moves all bank B tips),
  // stuck { row, bank 'A'|'B', frac } (the leaf freezes after that fraction of the MU), tScale (x intra-leaf transmission)
  // dlgCorr: the planning system shortens each gap by the DLG (so the radiation gap matches the plan)
  function slidingSegments(plan, geo, G, opt) {
    opt = opt || {};
    const R = plan.rows.length, MU = plan.MU, err = opt.err || {}, corr = opt.dlgCorr ? (opt.dlgValue !== undefined ? opt.dlgValue : dlg(geo)) : 0;
    const maxStep = opt.step || 0.02, speed = plan.r > 0 ? 1 / plan.r : 10;
    const ns = clamp(Math.ceil(MU * speed / maxStep), 120, opt.maxSteps || 2500), dm = MU / ns, segs = [], hA = [], hB = [];
    for (let q = 0; q < R; q++) { hA.push({ k: 0 }); hB.push({ k: 0 }); }
    for (let s = 0; s < ns; s++) {
      const m = (s + 0.5) * dm, a = new Float64Array(R), b = new Float64Array(R);
      for (let q = 0; q < R; q++) {
        const row = plan.rows[q];
        let mb = m, ma = m;
        if (err.stuck && err.stuck.row === q) { const mf = Math.min(m, err.stuck.frac * MU); if (err.stuck.bank === 'A') ma = mf; else mb = mf; }
        let pa = leafAt(row.T, row.x, ma, hA[q]), pb = leafAt(row.L, row.x, mb, hB[q]);
        if (err.stuck && err.stuck.row === q) { hA[q].k = 0; hB[q].k = 0; }
        pa += corr / 2; pb -= corr / 2;
        if (err.gap) { pa -= err.gap / 2; pb += err.gap / 2; }
        if (err.bankOff) pb += err.bankOff;
        a[q] = pa; b[q] = pb;
      }
      segs.push({ w: dm, a: a, b: b });
    }
    return segs;
  }
  function deliverSliding(plan, geo, G, opt) {
    opt = opt || {};
    const g2 = opt.err && opt.err.tScale ? mkGeo(Object.assign({}, geo, { tIntra: Math.min(0.5, geo.tIntra * opt.err.tScale), tInter: geo.tInter * opt.err.tScale, ideal: geo.ideal })) : geo;
    if (geo.ideal && !(opt.err && (opt.err.gap || opt.err.bankOff || opt.err.stuck))) {
      // exact path
      const R = plan.rows.length, F = new Float64Array(G.nx * G.ny), xs = new Float64Array(G.nx);
      for (let i = 0; i < G.nx; i++) xs[i] = G.x0 + (i + 0.5) * G.dx;
      for (let q = 0; q < R; q++) { const o = slidingIdealRow(plan.rows[q], xs); for (let s = 0; s < G.sub; s++) F.set(o, (q * G.sub + s) * G.nx); }
      return F;
    }
    return fluence2D(slidingSegments(plan, g2, G, opt), g2, G);
  }

  // ---- step and shoot ----
  // Quantise each row to integer levels and split it into unit segments (each a single opening) by pairing the k-th
  // rising edge with the k-th falling edge. Returns { segs, levels, unit, MU, dropped }.
  function engelRow(n) {
    const N = n.length, lefts = [], rights = []; let prev = 0;
    for (let j = 0; j <= N; j++) {
      const cur = j < N ? n[j] : 0;
      for (let c = prev; c < cur; c++) lefts.push(j);
      for (let c = cur; c < prev; c++) rights.push(j);
      prev = cur;
    }
    return { l: lefts, r: rights };
  }
  function stepAndShoot(Imap, rows, N, d, x0, levels, opt) {
    opt = opt || {};
    let Imax = 0; for (let i = 0; i < Imap.length; i++) if (Imap[i] > Imax) Imax = Imap[i];
    const unit = Imax / levels, q = new Int32Array(Imap.length);
    if (unit > 0) for (let i = 0; i < Imap.length; i++) q[i] = Math.round(Math.max(0, Imap[i]) / unit);
    const per = []; let M = 0;
    for (let r = 0; r < rows; r++) { const e = engelRow(q.subarray(r * N, (r + 1) * N)); per.push(e); if (e.l.length > M) M = e.l.length; }
    const parkAt = x0 + N * d / 2, segs = []; let dropped = 0, droppedMU = 0;
    for (let k = 0; k < M; k++) {
      const a = new Float64Array(rows), b = new Float64Array(rows); let area = 0;
      for (let r = 0; r < rows; r++) {
        const e = per[r];
        if (k < e.l.length) { a[r] = x0 + e.l[k] * d; b[r] = x0 + e.r[k] * d; area += (b[r] - a[r]) * (opt.leafW || 0.5); } else { a[r] = parkAt; b[r] = parkAt; }
      }
      if (opt.minArea && area < opt.minArea) { dropped++; droppedMU += unit; continue; }
      segs.push({ w: unit, a: a, b: b, area: area });
    }
    return { segs: segs, levels: levels, unit: unit, MU: segs.length * unit, planned: M * unit, dropped: dropped, quant: q };
  }
  // the fluence the step-and-shoot segments give with ideal leaves on the beamlet grid (piecewise constant)
  function segmentsIdealMap(segs, rows, N, d, x0) {
    const out = new Float64Array(rows * N);
    for (const s of segs) for (let r = 0; r < rows; r++) if (s.b[r] > s.a[r]) { const j0 = Math.round((s.a[r] - x0) / d), j1 = Math.round((s.b[r] - x0) / d); for (let j = Math.max(0, j0); j < Math.min(N, j1); j++) out[r * N + j] += s.w; }
    return out;
  }
  function segmentArea(s, leafW) { let a = 0; for (let r = 0; r < s.a.length; r++) if (s.b[r] > s.a[r]) a += (s.b[r] - s.a[r]) * leafW; return a; }

  // limits a segment must respect. mach: { overTravel, minGap, interdigitate }, centre x of the field is 0.
  function checkSegment(s, mach) {
    const R = s.a.length, v = { overTravel: 0, minGap: 0, interdig: 0 };
    for (let r = 0; r < R; r++) {
      const open = s.b[r] > s.a[r];
      if (open && mach.minGap > 0 && s.b[r] - s.a[r] < mach.minGap - 1e-9) v.minGap++;
      if (mach.overTravel !== undefined && (s.a[r] > mach.overTravel + 1e-9 || s.b[r] < -mach.overTravel - 1e-9)) v.overTravel++;
      if (!mach.interdigitate && r < R - 1 && open && s.b[r + 1] > s.a[r + 1]) {
        if (s.a[r] > s.b[r + 1] - 1e-9 || s.a[r + 1] > s.b[r] - 1e-9) v.interdig++;
      }
    }
    return v;
  }
  function checkSegments(segs, mach) {
    const t = { overTravel: 0, minGap: 0, interdig: 0, segments: 0 };
    for (const s of segs) { const v = checkSegment(s, mach); t.overTravel += v.overTravel; t.minGap += v.minGap; t.interdig += v.interdig; if (v.overTravel + v.minGap + v.interdig) t.segments++; }
    return t;
  }

  // ---- dose from fluence ----
  function penumbraSigma(beamId, depth, fs) {
    const m = BL.beams && BL.beams.get(beamId); if (!m || !m.oar) return 0.3 + 0.01 * depth;
    try {
      const ssd = m.ssd0 || 100, half = 0.5 * fs * (ssd + depth) / m.sad, f = x => m.oar(x, depth, fs, ssd), top = f(0), lo = f(half + 6);
      const at = fr => { const target = lo + fr * (top - lo); let a = Math.max(0, half - 4), b = half + 4; for (let i = 0; i < 50; i++) { const mid = 0.5 * (a + b); if (f(mid) > target) a = mid; else b = mid; } return 0.5 * (a + b); };
      const s = (at(0.2) - at(0.8)) / (2 * 0.8416);
      return isFinite(s) && s > 0.02 ? s : 0.3;
    } catch (e) { return 0.3; }
  }
  // separable Gaussian blur of an image (edges replicate the nearest value)
  function blur2D(F, nx, ny, dx, dy, sigma) {
    if (!(sigma > 0)) return Float64Array.from(F);
    const kx = kernel(sigma, dx), ky = kernel(sigma, dy), T = new Float64Array(nx * ny), O = new Float64Array(nx * ny);
    const hx = (kx.length - 1) / 2, hy = (ky.length - 1) / 2;
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { let s = 0; for (let k = -hx; k <= hx; k++) s += kx[k + hx] * F[y * nx + clamp(x + k, 0, nx - 1)]; T[y * nx + x] = s; }
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { let s = 0; for (let k = -hy; k <= hy; k++) s += ky[k + hy] * T[clamp(y + k, 0, ny - 1) * nx + x]; O[y * nx + x] = s; }
    return O;
  }
  function kernel(sigma, dx) { const hw = Math.max(1, Math.ceil(3 * sigma / dx)), k = new Float64Array(2 * hw + 1); let s = 0; for (let i = -hw; i <= hw; i++) { const v = Math.exp(-0.5 * Math.pow(i * dx / sigma, 2)); k[i + hw] = v; s += v; } for (let i = 0; i < k.length; i++) k[i] /= s; return k; }
  function blur1D(f, dx, sigma) {
    const n = f.length, k = kernel(sigma, dx), hw = (k.length - 1) / 2, o = new Float64Array(n);
    for (let i = 0; i < n; i++) { let s = 0; for (let j = -hw; j <= hw; j++) s += k[j + hw] * f[clamp(i + j, 0, n - 1)]; o[i] = s; }
    return o;
  }
  // dose (relative: an open field gives its percentage depth dose / 100) at a depth, from the fluence image
  function doseFromFluence(F, G, beamId, depth, fsEq) {
    const m = BL.beams && BL.beams.get(beamId), fs = Math.max(1, fsEq || 10);
    const sigma = penumbraSigma(beamId, depth, fs), D = blur2D(F, G.nx, G.ny, G.dx, G.dy, sigma);
    let pdd = 1;
    if (m && m.pdd) { const ssd = m.ssd0 || 100; pdd = m.pdd(depth, fs * ssd / m.sad, ssd) / 100; }
    for (let i = 0; i < D.length; i++) D[i] *= pdd;
    return { D: D, sigma: sigma, pdd: pdd };
  }

  // ---- gamma analysis ----
  // ref, meas: images of the same size. dta in cm, dpct in percent of the maximum (global) or of the local reference.
  // One routine: when the machine QA page (qa.js) is loaded this calls its exact geometric gamma (BL.qa.gamma2d), the
  // same routine that page uses, so both pages give the same pass rate, largest and mean gamma for the same planes.
  // Values are capped at qa's default of 2, so a largest gamma of 2 means "2 or more". Without qa.js the search
  // below is used instead (a ring of offsets, no shortcut at zero distance), which is slower and only approximate.
  function gamma2D(ref, meas, G, o) {
    const Q = BL.qa;
    if (Q && typeof Q.gamma2d === 'function') {
      const r = Q.gamma2d({ w: G.nx, h: G.ny, px: G.dx * 10, py: G.dy * 10, data: ref }, { w: G.nx, h: G.ny, px: G.dx * 10, py: G.dy * 10, data: meas },
        { dd: o.dpct, dta: o.dta * 10, local: o.global === false, thr: 100 * (o.threshold !== undefined ? o.threshold : 0.1), cap: o.cap });
      return { gam: r.gamma, n: r.n, pass: r.n ? r.pass : 1, max: r.max, mean: r.n ? r.mean : 0, cap: o.cap || 2 };
    }
    return gamma2Dsearch(ref, meas, G, o);
  }
  function gamma2Dsearch(ref, meas, G, o) {
    const nx = G.nx, ny = G.ny, dta = o.dta, dd = o.dpct / 100, global = o.global !== false, th = (o.threshold !== undefined ? o.threshold : 0.1);
    let mx = 0; for (let i = 0; i < ref.length; i++) if (ref[i] > mx) mx = ref[i];
    const sub = o.sub || 5, gam = new Float32Array(nx * ny).fill(NaN), step = dta / sub, nr = 2 * sub, offs = [];   // sub: search points per distance criterion (the verification page keeps 5; your own data uses 10)
    for (let iy = -nr; iy <= nr; iy++) for (let ix = -nr; ix <= nr; ix++) { const r2 = (ix * ix + iy * iy) * step * step; if (r2 <= 4 * dta * dta + 1e-12) offs.push([ix * step, iy * step, r2 / (dta * dta)]); }
    const samp = (x, y) => {   // bilinear in pixel units
      const fx = clamp(x, 0, nx - 1), fy = clamp(y, 0, ny - 1), x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(nx - 1, x0 + 1), y1 = Math.min(ny - 1, y0 + 1), tx = fx - x0, ty = fy - y0;
      return (meas[y0 * nx + x0] * (1 - tx) + meas[y0 * nx + x1] * tx) * (1 - ty) + (meas[y1 * nx + x0] * (1 - tx) + meas[y1 * nx + x1] * tx) * ty;
    };
    let n = 0, pass = 0;
    for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) {
      const r = ref[iy * nx + ix]; if (r < th * mx) continue;
      const Dn = (global ? mx : r) * dd, d0 = meas[iy * nx + ix] - r; let best = Infinity;
      for (const of of offs) {   // the zero offset is in the list, so a point that already agrees still gets its true minimum
        const dv = samp(ix + of[0] / G.dx, iy + of[1] / G.dy) - r, v = of[2] + dv * dv / (Dn * Dn);
        if (v < best) best = v;
      }
      const gm = Math.sqrt(best); gam[iy * nx + ix] = gm; n++; if (gm <= 1) pass++;
    }
    let gmax = 0, gsum = 0; for (let i = 0; i < gam.length; i++) { const v = gam[i]; if (v === v) { if (v > gmax) gmax = v; gsum += v; } }
    return { gam: gam, n: n, pass: n ? pass / n : 1, max: gmax, mean: n ? gsum / n : 0, cap: Infinity };
  }

  // a gamma value for display; the exact routine caps gamma, so a value at the cap reads "2 or more"
  function gammaText(v, cap) { cap = cap || 2; return v >= cap - 1e-9 ? fmt.fix(cap, 0) + ' or more' : fmt.fix(v, 2); }

  // ---- patterns for the target fluence ----
  function targetMap(kind, rows, N, custom) {
    const I = new Float64Array(rows * N);
    for (let r = 0; r < rows; r++) for (let j = 0; j < N; j++) {
      const u = (j + 0.5) / N, v = (r + 0.5) / rows; let val = 0;
      if (kind === 'wedge') val = 0.12 + 0.88 * u;
      else if (kind === 'step') val = u < 0.5 ? 0.35 : 1;
      else if (kind === 'parotid') { const e = Math.pow((u - 0.5) / 0.17, 2) + Math.pow((v - 0.5) / 0.28, 2); val = 0.28 + 0.72 * (1 - Math.exp(-e * 1.4)); const edge = Math.min(1, 3 * Math.min(u, 1 - u) * 4, 3 * Math.min(v, 1 - v) * 4); val *= Math.max(0, Math.min(1, edge * 1.2)); }
      else if (kind === 'concave') { const inC = Math.pow((u - 0.72) / 0.2, 2) + Math.pow((v - 0.5) / 0.3, 2) < 1; val = inC ? 0.1 : (u > 0.12 && u < 0.88 && v > 0.1 && v < 0.9 ? 1 : 0.05); }
      else if (kind === 'uniform') val = 1;
      else if (kind === 'custom' && custom) val = custom[r * N + j];
      I[r * N + j] = val;
    }
    return I;
  }
  function mapError(delivered, target) {   // delivered and target on the beamlet grid
    let mx = 0, s = 0; for (let i = 0; i < target.length; i++) { const e = Math.abs(delivered[i] - target[i]); if (e > mx) mx = e; s += e; }
    return { max: mx, mean: s / target.length };
  }
  // fine-grid image -> beamlet-centre values (the fluence on the row centre, at the beamlet centre)
  function sampleBeamlets(F, G) {
    const out = new Float64Array(G.rows * G.nCols), m0 = Math.round((G.mapX0 - G.x0) / G.dx);
    for (let r = 0; r < G.rows; r++) { const iy = Math.floor((r + 0.5) * G.sub); for (let j = 0; j < G.nCols; j++) { const ix = m0 + Math.round((j + 0.5) * G.d / G.dx - 0.5); out[r * G.nCols + j] = F[iy * G.nx + ix]; } }
    return out;
  }

  // =====================================================================================================
  // inverse planning in miniature
  // =====================================================================================================
  // A 2D slice, parallel beams, one fluence profile per beam. Dose from beamlet k of beam i to pixel p:
  // exp(-mu * depth) times the overlap of the pixel with the beamlet, widened by a Gaussian that grows with depth.
  function makePatient(kind) {
    const n = 36, hpx = 0.5, ax = 8.5, ay = 7, X = [], Y = [], body = new Uint8Array(n * n);
    const structs = [];
    const mk = (name, role, cx, cy, rx, ry) => ({ name: name, role: role, cx: cx, cy: cy, rx: rx, ry: ry, idx: [] });
    structs.push(mk('Target', 'target', 0, 0.3, 2.2, 1.9));
    if (kind === 'one' || kind === 'two') structs.push(mk('Organ at risk 1', 'oar', 0, -3.6, 1.6, 1.0));
    if (kind === 'two') structs.push(mk('Organ at risk 2', 'oar', 4.3, 0.6, 1.0, 1.7));
    if (kind === 'symmetric') structs[0] = mk('Target', 'target', 0, 0, 2.5, 2.5);
    const normal = { name: 'Normal tissue', role: 'normal', idx: [] };
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = (i - n / 2 + 0.5) * hpx, y = (j - n / 2 + 0.5) * hpx; X.push(x); Y.push(y);
      const inBody = kind === 'symmetric' ? x * x + y * y <= 8 * 8 : x * x / (ax * ax) + y * y / (ay * ay) <= 1;
      if (!inBody) continue;
      body[j * n + i] = 1;
      let taken = false;
      for (const s of structs) if (Math.pow((x - s.cx) / s.rx, 2) + Math.pow((y - s.cy) / s.ry, 2) <= 1) { s.idx.push(j * n + i); taken = true; break; }
      if (!taken) normal.idx.push(j * n + i);
    }
    return { n: n, h: hpx, X: X, Y: Y, body: body, structs: structs, normal: normal, ax: kind === 'symmetric' ? 8 : ax, ay: kind === 'symmetric' ? 8 : ay, kind: kind };
  }
  function buildInfluence(pat, nb, o) {
    o = o || {};
    const nk = o.nk || 32, bw = o.bw || 0.5, mu = o.mu || 0.045, s0 = o.s0 || 0.35, sg = o.sg || 0.02, off = (o.offset || 0) * Math.PI / 180;
    const pix = []; for (let i = 0; i < pat.n * pat.n; i++) if (pat.body[i]) pix.push(i);
    const np = pix.length, nc = nb * nk, A = new Float32Array(np * nc), angles = [];
    for (let b = 0; b < nb; b++) {
      const th = off + 2 * Math.PI * b / nb; angles.push(th * 180 / Math.PI);
      const st = Math.sin(th), ct = Math.cos(th), qx = ct, qy = -st, px = st, py = ct, ax2 = pat.ax * pat.ax, ay2 = pat.ay * pat.ay;
      const c2 = px * px / ax2 + py * py / ay2, c1 = qx * px / ax2 + qy * py / ay2, c0 = qx * qx / ax2 + qy * qy / ay2;
      for (let q = 0; q < np; q++) {
        const p = pix[q], x = pat.X[p], y = pat.Y[p], u = x * qx + y * qy, z = x * px + y * py;
        const disc = c1 * c1 * u * u - c2 * (c0 * u * u - 1); if (disc < 0) continue;
        const ze = (-c1 * u + Math.sqrt(disc)) / c2, depth = Math.max(0, ze - z), sig = Math.sqrt(s0 * s0 + Math.pow(sg * depth, 2)), att = Math.exp(-mu * depth);
        for (let k = 0; k < nk; k++) {
          const uk = (k - (nk - 1) / 2) * bw, v = att * (Phi((u - uk + bw / 2) / sig) - Phi((u - uk - bw / 2) / sig));
          A[q * nc + b * nk + k] = v;
        }
      }
    }
    // dose per unit fluence is normalised so that an open beam gives about 1 at the isocentre
    return { A: A, np: np, nc: nc, nk: nk, nb: nb, pix: pix, angles: angles, bw: bw, slot: pix.reduce((m, p, q) => { m[p] = q; return m; }, {}) };
  }
  // params: { wT, wO: [per OAR], limO: [per OAR], wN, limN, lam, rx }
  function makeProblem(pat, infl, prm) {
    const rx = prm.rx || 1, st = [];
    let oi = 0;
    for (const s of pat.structs) {
      const q = s.idx.map(p => infl.slot[p]);
      if (s.role === 'target') st.push({ q: q, role: 'target', w: prm.wT !== undefined ? prm.wT : 1, lo: rx, hi: 1.05 * rx });
      else { st.push({ q: q, role: 'oar', w: (prm.wO && prm.wO[oi] !== undefined) ? prm.wO[oi] : 1, lim: ((prm.limO && prm.limO[oi] !== undefined) ? prm.limO[oi] : 0.3) * rx }); oi++; }
    }
    st.push({ q: pat.normal.idx.map(p => infl.slot[p]), role: 'normal', w: prm.wN !== undefined ? prm.wN : 0.05, lim: (prm.limN !== undefined ? prm.limN : 0.5) * rx });
    return { infl: infl, st: st, lam: prm.lam || 0, rx: rx, pat: pat };
  }
  function doseOf(P, x) {
    const I = P.infl, A = I.A, nc = I.nc, D = new Float64Array(I.np);
    for (let q = 0; q < I.np; q++) { let s = 0; const o = q * nc; for (let c = 0; c < nc; c++) s += A[o + c] * x[c]; D[q] = s; }
    return D;
  }
  // objective and its gradient with respect to the fluence x
  function evaluate(P, x, wantGrad) {
    const I = P.infl, nc = I.nc, D = doseOf(P, x), gD = wantGrad ? new Float64Array(I.np) : null; let f = 0;
    for (const s of P.st) {
      const n = s.q.length; if (!n) continue; const w = s.w / n;
      if (s.role === 'target') for (const q of s.q) { const d = D[q], lo = Math.max(0, s.lo - d), hi = Math.max(0, d - s.hi); f += w * (lo * lo + hi * hi); if (gD) gD[q] += w * 2 * (hi - lo); }
      else for (const q of s.q) { const e = Math.max(0, D[q] - s.lim); f += w * e * e; if (gD) gD[q] += w * 2 * e; }
    }
    let sm = 0, gx = null;
    if (wantGrad) gx = new Float64Array(nc);
    if (P.lam > 0) for (let b = 0; b < I.nb; b++) for (let k = 0; k < I.nk - 1; k++) { const d = x[b * I.nk + k + 1] - x[b * I.nk + k]; sm += d * d; if (gx) { gx[b * I.nk + k + 1] += 2 * P.lam * d; gx[b * I.nk + k] -= 2 * P.lam * d; } }
    f += P.lam * sm;
    if (wantGrad) { const A = I.A; for (let q = 0; q < I.np; q++) { const g = gD[q]; if (g !== 0) { const o = q * nc; for (let c = 0; c < nc; c++) gx[c] += A[o + c] * g; } } }
    return { f: f, D: D, g: gx };
  }
  // Projected gradient descent with Barzilai-Borwein trial steps and a rule that only accepts a step that lowers the
  // objective: the objective never goes up. Create it, call step(n), read x, f, hist.
  function optimiser(P, x0) {
    const nc = P.infl.nc, st = { P: P, x: Float64Array.from(x0 || new Float64Array(nc).fill(0.05)), hist: [], iter: 0, s: 0 };
    let cur = evaluate(P, st.x, true), prevX = null, prevG = null;
    st.f = cur.f; st.hist.push(cur.f); st.D = cur.D;
    // a first step from the size of the problem
    st.s = 1 / (2 * (P.infl.nc * 0.02 + 1));
    st.step = function (n) {
      for (let it = 0; it < n; it++) {
        const x = st.x, g = cur.g; let s = st.s;
        if (prevX) { let sy = 0, ss = 0; for (let c = 0; c < nc; c++) { const dx = x[c] - prevX[c], dg = g[c] - prevG[c]; sy += dx * dg; ss += dx * dx; } if (sy > 1e-30 && ss > 0) s = ss / sy; }
        let accepted = false, xn = null, nxt = null;
        for (let tries = 0; tries < 40; tries++) {
          xn = new Float64Array(nc); for (let c = 0; c < nc; c++) { const v = x[c] - s * g[c]; xn[c] = v > 0 ? v : 0; }
          nxt = evaluate(P, xn, false);
          if (nxt.f <= cur.f) { accepted = true; break; }
          s *= 0.5;
        }
        st.iter++;
        if (!accepted) { st.hist.push(cur.f); st.s = s; break; }
        nxt = evaluate(P, xn, true); prevX = x; prevG = g; st.x = xn; cur = nxt; st.f = cur.f; st.D = cur.D; st.s = s; st.hist.push(cur.f);
      }
      return st;
    };
    return st;
  }
  function optimise(P, x0, nIter) { const o = optimiser(P, x0); o.step(nIter); return o; }
  // dose-volume histogram of the pixel list q: [[dose, % volume receiving at least that], ...]
  function dvh(D, q, dmax, nb) {
    nb = nb || 60; const out = [], n = q.length;
    if (!n) return out;
    const sorted = q.map(i => D[i]).sort((a, b) => a - b);
    for (let b = 0; b <= nb; b++) { const d = dmax * b / nb; let lo = 0, hi = n; while (lo < hi) { const m = (lo + hi) >> 1; if (sorted[m] < d) lo = m + 1; else hi = m; } out.push([d, 100 * (n - lo) / n]); }
    return out;
  }
  function planStats(P, D) {
    const out = [];
    for (const s of P.st) {
      if (!s.q.length) continue; const v = s.q.map(i => D[i]).sort((a, b) => a - b), n = v.length, mean = v.reduce((a, b) => a + b, 0) / n;
      const sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) * (b - mean), 0) / n), pct = p => v[Math.min(n - 1, Math.max(0, Math.floor(p * n)))];
      const r = { role: s.role, mean: mean, sd: sd, d95: pct(0.05), d2: pct(0.98), max: v[n - 1], min: v[0] };
      if (s.role === 'target') { r.v95 = v.filter(d => d >= 0.95 * P.rx).length / n; r.cv = sd / mean; }
      else r.vlim = v.filter(d => d > s.lim).length / n;
      out.push(r);
    }
    return out;
  }
  // roughness of the beam profiles: rms second difference relative to the mean of the beam
  function roughness(x, nk, nb) {
    let s = 0, c = 0, m = 0;
    for (let b = 0; b < nb; b++) for (let k = 1; k < nk - 1; k++) { const d = x[b * nk + k + 1] - 2 * x[b * nk + k] + x[b * nk + k - 1]; s += d * d; c++; }
    for (let i = 0; i < x.length; i++) m += x[i]; m /= x.length;
    return m > 0 ? Math.sqrt(s / c) / m : 0;
  }

  // =====================================================================================================
  // arcs
  // =====================================================================================================
  // a teaching arc: an elliptical opening whose width changes with gantry angle and whose left bank is pulled in by a
  // modulation that varies around the arc, with the monitor units per degree varying too.
  function makeArc(o) {
    o = o || {};
    const n = o.ncp || 24, rows = o.rows || 10, leafW = o.leafW || 0.5, a0 = o.start !== undefined ? o.start : 181, sweep = o.sweep !== undefined ? o.sweep : 358;
    const mod = o.mod !== undefined ? o.mod : 0.5, MU = o.MU || 200, cps = [];
    let tot = 0; const wts = [];
    for (let i = 0; i < n; i++) { const th = (i / (n - 1)) * 2 * Math.PI; wts.push(1 + mod * 0.8 * Math.sin(2 * th + 0.6)); }
    for (let i = 0; i < n; i++) {
      const ang = a0 + sweep * i / (n - 1), th = (ang - a0) * Math.PI / 180, px = 3.2 + 1.6 * Math.cos(2 * th), py = (rows * leafW) / 2 * 0.8;
      const a = new Float64Array(rows), b = new Float64Array(rows);
      for (let r = 0; r < rows; r++) {
        const y = (r + 0.5 - rows / 2) * leafW, e = 1 - Math.pow(y / py, 2);
        if (e <= 0) { a[r] = 0; b[r] = 0; continue; }
        const half = px * Math.sqrt(e), shift = mod * half * (0.55 + 0.45 * Math.sin(th * 3 + r * 0.55)) * 0.9;
        a[r] = -half + shift; b[r] = half;
        if (b[r] - a[r] < 0.3) { a[r] = 0; b[r] = 0; }
      }
      cps.push({ ang: ang, a: a, b: b, w: wts[i] });
    }
    const iw = []; for (let i = 0; i < n - 1; i++) iw.push(0.5 * (wts[i] + wts[i + 1]));
    const sw = iw.reduce((s, v) => s + v, 0); let cum = 0;
    for (let i = 0; i < n; i++) { cps[i].mu = cum; if (i < n - 1) cum += MU * iw[i] / sw; }
    cps.totalMU = MU; cps.rows = rows; cps.leafW = leafW;
    return cps;
  }
  // delivery time of each interval and which limit is the slowest. mach: gantryMax deg/s, doseRateMax MU/min, leafMax cm/s
  function arcDelivery(cps, mach) {
    const out = [], rows = cps.rows || cps[0].a.length; let tot = 0; const count = { gantry: 0, doserate: 0, leaf: 0 };
    for (let i = 0; i < cps.length - 1; i++) {
      const c0 = cps[i], c1 = cps[i + 1], dth = Math.abs(c1.ang - c0.ang), dMU = c1.mu - c0.mu;
      let trav = 0; for (let r = 0; r < rows; r++) trav = Math.max(trav, Math.abs(c1.a[r] - c0.a[r]), Math.abs(c1.b[r] - c0.b[r]));
      const tg = dth / mach.gantryMax, td = dMU / (mach.doseRateMax / 60), tl = trav / mach.leafMax, t = Math.max(tg, td, tl, 1e-9);
      const lim = t === tg ? 'gantry' : t === td ? 'doserate' : 'leaf'; count[lim]++; tot += t;
      out.push({ i: i, dth: dth, dMU: dMU, trav: trav, t: t, limit: lim, gantry: dth / t, doseRate: dMU / t * 60, leaf: trav / t });
    }
    return { rows: out, time: tot, count: count, idealTime: (Math.abs(cps[cps.length - 1].ang - cps[0].ang)) / mach.gantryMax };
  }
  // area and perimeter of the union of leaf openings (cm2, cm)
  function apertureShape(a, b, leafW) {
    let A = 0, P = 0; const R = a.length;
    const len = r => (r >= 0 && r < R && b[r] > a[r] ? b[r] - a[r] : 0), ov = (r, s) => (r >= 0 && r < R && s >= 0 && s < R && b[r] > a[r] && b[s] > a[s] ? Math.max(0, Math.min(b[r], b[s]) - Math.max(a[r], a[s])) : 0);
    for (let r = 0; r < R; r++) { if (b[r] > a[r]) { A += (b[r] - a[r]) * leafW; P += 2 * leafW; } }
    for (let r = -1; r < R; r++) { const l0 = len(r), l1 = len(r + 1); P += l0 + l1 - 2 * ov(r, r + 1); }
    return { area: A, perim: P };
  }
  // The modulation complexity index defined on the page: MU-weighted mean of P^2/(4 pi A) over the openings (1 for a
  // circle, larger for narrow or ragged openings), times (1 + mean leaf travel between control points divided by the
  // mean opening width).
  function complexity(cps, leafW) {
    let sw = 0, sS = 0, wid = 0, nw = 0; const n = cps.length;
    for (let i = 0; i < n; i++) {
      const sh = apertureShape(cps[i].a, cps[i].b, leafW), w = cps[i].w || 1;
      if (sh.area > 0) { sS += w * sh.perim * sh.perim / (4 * Math.PI * sh.area); sw += w; }
      for (let r = 0; r < cps[i].a.length; r++) if (cps[i].b[r] > cps[i].a[r]) { wid += cps[i].b[r] - cps[i].a[r]; nw++; }
    }
    let trav = 0, nt = 0;
    for (let i = 0; i < n - 1; i++) { let t = 0; for (let r = 0; r < cps[i].a.length; r++) t = Math.max(t, Math.abs(cps[i + 1].a[r] - cps[i].a[r]), Math.abs(cps[i + 1].b[r] - cps[i].b[r])); trav += t; nt++; }
    const S = sw ? sS / sw : NaN, meanW = nw ? wid / nw : NaN, M = nt && meanW ? (trav / nt) / meanW : NaN;
    return { shape: S, motion: M, mci: S * (1 + M), meanWidth: meanW };
  }

  // ---- the trainee's own planes: pure functions (also used by the tests and the tutorials) ----
  // A plane: { nx, ny, dx, dy (cm), x0, y0 (cm, the position of the centre of the first cell), v (Float64Array, row-major, row 0 first) }.
  const TEACH = { dd: 3, dta: 2, thr: 10, pass: 95 };      // teaching values: percent, mm, percent of the maximum, percent of points
  function planeFromResult(res, o) {
    o = o || {};
    if (!res) return null;
    if (res.kind === 'dose') {
      const nz = res.nz || 1, k = o.slice !== undefined ? clamp(o.slice, 0, nz - 1) : Math.floor(nz / 2), n = res.nx * res.ny, v = new Float64Array(n);
      for (let i = 0; i < n; i++) v[i] = res.data[k * n + i];
      const sp = res.spacing || [1, 1, 1], org = res.origin || [0, 0, 0];
      return { nx: res.nx, ny: res.ny, dx: sp[0] / 10, dy: sp[1] / 10, x0: org[0] / 10, y0: org[1] / 10, v: v, name: res.name, slice: k, nz: nz, spacingGiven: !!(res.meta && res.meta.spacingGiven !== false) };
    }
    if (res.kind === 'image') {
      const px = o.pixel > 0 ? o.pixel : (res.spacing && res.spacing[0] > 0 ? res.spacing[0] : 1), py = o.pixel > 0 ? o.pixel : (res.spacing && res.spacing[1] > 0 ? res.spacing[1] : px), n = res.width * res.height, v = new Float64Array(n);
      for (let j = 0; j < res.height; j++) { const sj = o.flip ? res.height - 1 - j : j; for (let i = 0; i < res.width; i++) v[j * res.width + i] = res.data[sj * res.width + i]; }
      return { nx: res.width, ny: res.height, dx: px / 10, dy: py / 10, x0: 0, y0: 0, v: v, name: res.name, spacingGiven: !!(res.spacing && res.spacing[0] > 0) };
    }
    return null;
  }
  // bilinear resampling of a plane onto a target grid by position; points outside the source are 0 and counted
  function resamplePlane(src, tg, shift) {
    const sh = shift || [0, 0], out = new Float64Array(tg.nx * tg.ny); let outside = 0;
    for (let j = 0; j < tg.ny; j++) for (let i = 0; i < tg.nx; i++) {
      const X = tg.x0 + i * tg.dx - sh[0], Y = tg.y0 + j * tg.dy - sh[1], fx = (X - src.x0) / src.dx, fy = (Y - src.y0) / src.dy;
      if (fx < -0.5 || fy < -0.5 || fx > src.nx - 0.5 || fy > src.ny - 0.5) { outside++; continue; }
      const cx = clamp(fx, 0, src.nx - 1), cy = clamp(fy, 0, src.ny - 1), x0 = Math.floor(cx), y0 = Math.floor(cy), x1 = Math.min(src.nx - 1, x0 + 1), y1 = Math.min(src.ny - 1, y0 + 1), tx = cx - x0, ty = cy - y0, v = src.v;
      out[j * tg.nx + i] = (v[y0 * src.nx + x0] * (1 - tx) + v[y0 * src.nx + x1] * tx) * (1 - ty) + (v[y1 * src.nx + x0] * (1 - tx) + v[y1 * src.nx + x1] * tx) * ty;
    }
    return { v: out, outside: outside, same: src.nx === tg.nx && src.ny === tg.ny && Math.abs(src.dx - tg.dx) < 1e-9 && Math.abs(src.dy - tg.dy) < 1e-9 && Math.abs(src.x0 - tg.x0 - sh[0]) < 1e-9 && Math.abs(src.y0 - tg.y0 - sh[1]) < 1e-9 };
  }
  // the factor that scales the evaluated plane onto the reference: 'max' (ratio of the maxima), 'mean' (ratio of the means above half the reference maximum), 'none'
  function normFactor(ref, evl, mode) {
    if (mode === 'none') return 1;
    let mr = 0, me = 0; for (let i = 0; i < ref.length; i++) { if (ref[i] > mr) mr = ref[i]; if (evl[i] > me) me = evl[i]; }
    if (mode === 'mean') { let a = 0, b = 0; for (let i = 0; i < ref.length; i++) if (ref[i] >= 0.5 * mr) { a += ref[i]; b += evl[i]; } return b > 0 ? a / b : 1; }
    return me > 0 ? mr / me : 1;
  }
  // gamma of the evaluated values (on the reference grid) against the reference; criteria: dd percent, dta millimetres
  function comparePlanes(ref, evl, o) {
    o = o || {};
    const G = { nx: ref.nx, ny: ref.ny, dx: ref.dx, dy: ref.dy }, dd = o.dd !== undefined ? o.dd : TEACH.dd, dta = o.dta !== undefined ? o.dta : TEACH.dta, thr = o.thr !== undefined ? o.thr : TEACH.thr;
    const g = gamma2D(ref.v, evl, G, { dta: dta / 10, dpct: dd, global: o.global !== false, threshold: thr / 100, sub: o.sub || 10 });
    const diff = new Float64Array(ref.v.length); let md = 0, sd = 0, nd = 0, mr = 0;
    for (let i = 0; i < ref.v.length; i++) if (ref.v[i] > mr) mr = ref.v[i];
    for (let i = 0; i < diff.length; i++) { diff[i] = evl[i] - ref.v[i]; if (ref.v[i] >= thr / 100 * mr) { const a = Math.abs(diff[i]); if (a > md) md = a; sd += diff[i]; nd++; } }
    return { gam: g.gam, n: g.n, pass: g.pass, max: g.max, mean: g.mean, cap: g.cap, diff: diff, maxDiff: md, meanDiff: nd ? sd / nd : 0, refMax: mr, tol: TEACH.pass / 100, ok: g.pass * 100 >= TEACH.pass - 1e-9 };
  }
  // two synthetic dose planes for a trainee without data: a 10 cm square field with a 3 mm penumbra, and the same field as another system might give it (moved 1.5 mm, 2% higher)
  function samplePlanes() {
    const n = 64, d = 2.5, sig = 3, org = -(n - 1) * d / 2, e = u => 0.5 * (erf((u + 50) / (sig * Math.SQRT2)) - erf((u - 50) / (sig * Math.SQRT2)));
    const mk = (dxs, sc, name) => {
      const v = new Float32Array(n * n);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) v[j * n + i] = sc * 2 * e(org + i * d - dxs) * e(org + j * d);
      return { kind: 'dose', name: name, nx: n, ny: n, nz: 1, spacing: [d, d, 1], origin: [org, org, 0], data: v, meta: { sample: true, spacingGiven: true } };
    };
    return { a: mk(0, 1, 'Sample plane A (synthetic)'), b: mk(1.5, 1.02, 'Sample plane B (synthetic)') };
  }
  // a stand-in for a measured fluence: the calculated map as 1 mm pixels, moved 0.7 mm in x, 2% high, with about 1% noise (fixed seed)
  function sampleMeasured(F, G) {
    const W = Math.round(G.nx * G.dx * 10), H = Math.round(G.ny * G.dy * 10), v = new Float32Array(W * H), src = { nx: G.nx, ny: G.ny, dx: G.dx, dy: G.dy, x0: G.x0 + G.dx / 2, y0: G.dy / 2, v: F };
    const tg = { nx: W, ny: H, dx: 0.1, dy: 0.1, x0: G.x0 + 0.05, y0: 0.05 }, r = resamplePlane(src, tg, [0.07, 0]); let mx = 0; for (const a of F) if (a > mx) mx = a;
    let seed = 12345; const u = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    for (let i = 0; i < v.length; i++) v[i] = 1.02 * r.v[i] + 0.01 * mx * (u() + u() + u() - 1.5) * 2;
    return { kind: 'image', name: 'Sample measured fluence (synthetic)', width: W, height: H, data: v, spacing: [1, 1], meta: { sample: true } };
  }

  BL.mlc = {
    TEACH: TEACH, planeFromResult: planeFromResult, resamplePlane: resamplePlane, normFactor: normFactor, comparePlanes: comparePlanes, samplePlanes: samplePlanes, sampleMeasured: sampleMeasured,
    mkGeo: mkGeo, leafEndTransmission: leafEndTransmission, pairTransmission: pairTransmission, dlg: dlg, gapIntegral: gapIntegral, gapError: gapError,
    mkGrid: mkGrid, fluence2D: fluence2D, rowCentreFluence: rowCentreFluence, sampleBeamlets: sampleBeamlets,
    slidingRow: slidingRow, slidingPlan: slidingPlan, positiveGradientMU: positiveGradientMU, slidingIdealRow: slidingIdealRow, slidingSegments: slidingSegments, deliverSliding: deliverSliding,
    engelRow: engelRow, stepAndShoot: stepAndShoot, segmentsIdealMap: segmentsIdealMap, segmentArea: segmentArea, checkSegment: checkSegment, checkSegments: checkSegments,
    penumbraSigma: penumbraSigma, blur2D: blur2D, blur1D: blur1D, doseFromFluence: doseFromFluence, gamma2D: gamma2D, gamma2Dsearch: gamma2Dsearch, gammaText: gammaText, targetMap: targetMap, mapError: mapError,
    makePatient: makePatient, buildInfluence: buildInfluence, makeProblem: makeProblem, doseOf: doseOf, evaluate: evaluate, optimiser: optimiser, optimise: optimise, dvh: dvh, planStats: planStats, roughness: roughness,
    makeArc: makeArc, arcDelivery: arcDelivery, apertureShape: apertureShape, complexity: complexity, erf: erf,
  };
  // =====================================================================================================
  // PART 2: the page
  // =====================================================================================================
  const M = BL.mlc, NC = 20, NR = 10, DX = 0.5;
  BL.addSection('planning', 'mlc', 'MLC and IMRT', 20);
  BL.addPresets('mlc', [
    { id: 'leaf', title: 'Leaf end: rounded tips and transmission' }, { id: 'tongue', title: 'Tongue and groove between abutting segments' },
    { id: 'dlg', title: 'Dosimetric leaf gap' }, { id: 'sliding', title: 'Sliding window: leaf sweep and leaf-speed limit' },
    { id: 'stepshoot', title: 'Step and shoot: levels and segments' }, { id: 'inverse', title: 'Inverse planning in miniature' },
    { id: 'vmat', title: 'Arc: control points and machine limits' }, { id: 'verify', title: 'Fluence verification with gamma' },
    { id: 'gap', title: 'Leaf-gap error against gap width' },
    { id: 'owngamma', title: 'Your own data: gamma between two dose planes' }, { id: 'ownfluence', title: 'Your own data: measured against calculated fluence' }]);
  BL.addRefs({
    mlc_convery: { kind: 'paper', cite: 'Convery DJ, Rosenbloom ME (1992). The generation of intensity-modulated fields for conformal radiotherapy by dynamic collimation. Physics in Medicine and Biology 37, 1359–1374.', checked: true },
    mlc_bortfeld: { kind: 'paper', cite: 'Bortfeld TR, Kahler DL, Waldron TJ, Boyer AL (1994). X-ray field compensation with multileaf collimators. International Journal of Radiation Oncology Biology Physics 28, 723–730.', checked: true },
    mlc_losasso: { kind: 'paper', cite: 'LoSasso T, Chui CS, Ling CC (1998). Physical and dosimetric aspects of a multileaf collimation system used in the dynamic mode for implementing intensity modulated radiotherapy. Medical Physics 25, 1919–1927.', checked: true },
    mlc_low: { kind: 'paper', cite: 'Low DA, Harms WB, Mutic S, Purdy JA (1998). A technique for the quantitative evaluation of dose distributions. Medical Physics 25, 656–661.', checked: true },
    mlc_otto: { kind: 'paper', cite: 'Otto K (2008). Volumetric modulated arc therapy: IMRT in a single gantry arc. Medical Physics 35, 310–317.', checked: true },
    mlc_webb: { kind: 'paper', cite: 'Webb S (2003). The physical basis of IMRT and inverse planning. British Journal of Radiology 76, 678–689.', checked: true },
    mlc_engel: { kind: 'paper', cite: 'Engel K (2005). A new algorithm for optimal multileaf collimator field segmentation. Discrete Applied Mathematics 152, 35–51.', checked: true },
    mlc_mcniven: { kind: 'paper', cite: 'McNiven AL, Sharpe MB, Purdie TG (2010). A new metric for assessing IMRT modulation complexity and plan deliverability. Medical Physics 37, 505–515.', checked: true },
  });

  // ---------- wave 3: missions and predictions ----------
  // Every call is guarded: the mission framework and BL.ui.predict may be missing (the Node harness, an older build).
  const W3 = {
    reg: false, pred: {},
    add(list) { if (this.reg || !BL.addMission) return; this.reg = true; for (const m of list) { try { BL.addMission(m); } catch (e) { /* one bad mission must not stop the page */ } } },
    done(id, o) { try { if (BL.missions && BL.missions.complete) BL.missions.complete(id, o || {}); } catch (e) { /* ignore */ } },
    prog(id, f, note) { try { if (BL.missions && BL.missions.progress) BL.missions.progress(id, f, note); } catch (e) { /* ignore */ } },
    step(id, i) { try { if (BL.missions && BL.missions.step) BL.missions.step(id, i); } catch (e) { /* ignore */ } },
    // a prediction card: the trainee types a number, presses the button and sees the live value; after(v, actual) records it
    predict(o, actual, after) {
      if (!BL.ui || !BL.ui.predict) return null;
      let p = null;
      try { p = BL.ui.predict(o); } catch (e) { return null; }
      if (!p || !p.el) return null;
      const btn = BL.ui.button({ id: o.id + '-check', label: 'Check my prediction', kind: 'primary', size: 'small', onClick: () => {
        const a = actual();
        if (!isFinite(a)) return;
        let r = null;
        try { r = p.reveal(a); } catch (e) { /* the card still shows the number */ }
        if (!r || r.predicted === null || r.predicted === undefined) { BL.toast('Type your prediction first.'); return; }   // reveal takes a typed number as the prediction
        if (after) after(r.predicted, a);
      } });
      return h('div', { class: 'stack', id: o.id + '-card' }, p.el, btn);
    },
    miss(v, a) { return Math.abs(v - a) / Math.max(Math.abs(a), 1e-9); },   // relative miss of a prediction: 0 is exact
  };
  const MISSIONS = [
    { id: 'mlc-dlg-round', section: 'mlc', title: 'Round the leaf ends: DLG under 0.5 mm', level: 1, preset: 'dlg',
      goal: 'On the collimator page, in the dosimetric leaf gap view, change the leaf end radius until the DLG is below 0.5 mm.',
      // The page opens at a leaf end radius of 8 cm, a DLG of about 0.96 mm: the goal is not met at the start. The first step used to be
      // "Open the DLG view", which the preset had already done; now the trainee predicts and checks, then changes the radius, then
      // brings the DLG under 0.5 mm. Progress is the movement of the DLG from its starting value towards 0.5 mm (0 at the start).
      steps: ['Predict the DLG for the starting radius, then check it', 'Change the leaf end radius and watch the DLG', 'Set the end radius so the DLG is under 0.5 mm'],
      hint: 'A flatter end (a larger radius) lets less radiation past the tip.',
      learn: 'A ray that grazes a rounded leaf end crosses only a sliver of tungsten, so the radiation gap is wider than the mechanical gap by the DLG. Flatter ends shrink it.',
      stars: ['DLG under 0.5 mm', 'Prediction within 25 %', 'Prediction within 10 %'] },
    { id: 'mlc-gap-error', section: 'mlc', title: 'Find the 3 % leaf-gap error', level: 2, preset: 'gap',
      goal: 'On the dose and gap error page, set the gap error so that a 1 cm gap gives a dose error of 3 % (anything from 2.5 to 3.5 %).',
      // each step is ticked by what the trainee does: the check of the prediction, a move of the gap error, the goal being met
      steps: ['Predict the dose error of a 1 mm gap error, then check it', 'Move the gap error away from its starting value', 'Set the gap error so the 1 cm gap reads about 3 %'],
      hint: 'The dose error is the gap error divided by the radiation gap, which is the mechanical gap plus the DLG.',
      learn: 'For a sliding gap the dose is proportional to the radiation gap, so a small gap magnifies a leaf-position error: 0.5 mm on a 1 cm gap is about 4 %, on a 2 cm gap about half that.',
      stars: ['Gap error found', 'Prediction checked first', 'Prediction within 10 %'] },
    { id: 'mlc-arc-limit', section: 'mlc', title: 'Make the dose rate set the arc time', level: 2, preset: 'vmat',
      goal: 'On the arcs page, change the dose rate or the arc MU until more intervals are held by the dose rate than by the gantry or the leaves.',
      // the preset opens the arcs page, so there is no "open the page" step; each step is ticked by what the trainee does
      steps: ['Lower the maximum dose rate or raise the arc MU', 'Watch the "Held by" column until the dose rate holds the most intervals'],
      hint: 'Dose-rate time is MU divided by the top dose rate; the gantry time is the angle divided by its top speed.',
      learn: 'Each control-point interval takes as long as the slowest of gantry, dose rate and leaves. A plan with many MU per degree is held by the dose rate, so the arc takes longer than the gantry alone allows.',
      stars: ['Dose rate holds most intervals', 'Arc slowed by over 10 %', 'Arc slowed by over 50 %'] },
    { id: 'mlc-catch-stuck', section: 'mlc', title: 'Catch the stuck leaf', level: 2, preset: 'verify',
      goal: 'On the verification page, inject a stuck leaf and pick the gamma criterion that fails the plan.',
      steps: ['Predict the 3 % / 3 mm pass rate for a bank offset', 'Inject a stuck leaf', 'Tighten the criterion until the plan fails'],
      hint: 'A stuck leaf is a large error in one row, which a loose distance tolerance can hide.',
      learn: 'A loose gamma criterion hides errors that a tight one finds, and a tight one on a noisy measurement fails good plans. The criterion has to match the error you are hunting.',
      stars: ['Plan fails with a stuck leaf', 'Prediction within 5 points', 'The 3 % / 3 mm check passes the same plan'] },
  ];
  W3.add(MISSIONS);

  const DEFAULT = {
    tab: 'col', mode: 'leaf',
    geo: { leafW: 0.5, R: 8, T: 6, tIntra: 1.2, tInter: 0.4, tg: 0.1 },
    mach: { leafMax: 2.5, doseRate: 600, overTravel: 10, minGap: 0.5, interdig: false, jaw: 6 },
    seq: { pattern: 'parotid', mode: 'sliding', levels: 8, minArea: 0, maxMU: 60, dlgCorr: true, gapErr: 0, tScale: 1, row: 4, brush: 1, custom: null },
    dose: { beam: 'x6', depth: 5, gapErr: 0.1 },
    inv: { scenario: 'one', nb: 7, w1: 10, lim1: 20, w2: 10, lim2: 20, lam: 1, wN: 0.05, iters: 300, beam: 0 },
    vmat: { mod: 0.5, ncp: 24, gantryMax: 6, MU: 200, cp: 5 },
    ver: { err: 'bank', size: 0.2, row: 4, bank: 'A', crit: '3-3', global: true, thr: 10 },
    machine: 'generic',
    own: { dd: 3, dta: 2, thr: 10, global: true, row: -1 },
    fl: { dd: 3, dta: 2, thr: 10, global: true, norm: 'max', pix: 0, sx: 0, sy: 0, flip: false, row: -1 },
  };
  const merge = (a, b) => { const o = Array.isArray(a) ? a.slice() : Object.assign({}, a); if (b && typeof b === 'object') for (const k of Object.keys(b)) o[k] = a[k] && typeof a[k] === 'object' && !Array.isArray(a[k]) && b[k] && typeof b[k] === 'object' ? merge(a[k], b[k]) : b[k]; return o; };
  let S = merge(JSON.parse(JSON.stringify(DEFAULT)), {});
  const save = () => { try { BL.store.set('mlc', S); } catch (e) { /* no storage */ } };
  // Starting a mission of this page puts the page back to its own set-up, whatever the last visit left (the page keeps its settings,
  // and a setting made before Start is not the trainee's answer). Everything is reset except the gamma settings of the two pages
  // for the trainee's own data, which no mission reads. The view is entered again right after this event, with the preset.
  if (BL.missions && BL.missions.on) BL.missions.on(ev => {
    if (!ev || ev.type !== 'start' || MISSIONS.every(m => m.id !== ev.id)) return;
    W3.pred = {};
    try {
      const sv = BL.store.get('mlc', null) || {}, fresh = JSON.parse(JSON.stringify(DEFAULT));
      if (sv.own && typeof sv.own === 'object') fresh.own = sv.own;
      if (sv.fl && typeof sv.fl === 'object') fresh.fl = sv.fl;
      S = fresh; BL.store.set('mlc', fresh);
    } catch (e) { /* no storage: the page opens at its defaults anyway */ }
  });
  // the DLG (mm) of the starting leaf model: the mission "mlc-dlg-round" measures the trainee's movement from it
  const startDLG = () => { const g = DEFAULT.geo; return 10 * M.dlg(M.mkGeo({ R: g.R, T: g.T, tIntra: g.tIntra / 100, tInter: g.tInter / 100, tg: g.tg, leafW: g.leafW })); };
  const reduced = () => { try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; } };
  const scaleArr = (a, k) => Float64Array.from(a, v => v * k);
  const mm = cm => fmt.fix(cm * 10, 1);

  function derived() {
    const g = S.geo, geo = M.mkGeo({ R: g.R, T: g.T, tIntra: g.tIntra / 100, tInter: g.tInter / 100, tg: g.tg, leafW: g.leafW });
    return { geo: geo, G: M.mkGrid(NC, DX, NR, g.leafW), r: S.mach.doseRate / 60 / S.mach.leafMax, dlg: M.dlg(geo) };
  }
  const scaledGeo = (geo, k) => (k === 1 ? geo : M.mkGeo({ R: geo.R, T: geo.T, tIntra: Math.min(0.5, geo.tIntra * k), tInter: geo.tInter * k, tg: geo.tg, leafW: geo.leafW }));
  function adjustSegs(segs, corr, gap, bankOff) {
    return segs.map(s => {
      const a = new Float64Array(s.a.length), b = new Float64Array(s.a.length);
      for (let r = 0; r < a.length; r++) { if (s.b[r] > s.a[r]) { a[r] = s.a[r] + corr / 2 - gap / 2; b[r] = s.b[r] - corr / 2 + gap / 2 + (bankOff || 0); } else { a[r] = s.a[r]; b[r] = s.b[r]; } }
      return { w: s.w, a: a, b: b };
    });
  }
  const IDEAL = M.mkGeo({ ideal: true });

  // the delivery of the chosen pattern: used by the sequencing, dose and verification tabs
  function computeSeq(D, ps, err) {
    err = err || {};
    const target = scaleArr(M.targetMap(ps.pattern, NR, NC, ps.custom), ps.maxMU), G = D.G, out = { target: target, G: G };
    const gap = (err.gap !== undefined ? err.gap : ps.gapErr) || 0, ts = err.tScale || ps.tScale || 1;
    if (ps.mode === 'sliding') {
      const plan = M.slidingPlan(target, NR, NC, DX, D.r, G.mapX0);
      out.plan = plan; out.MU = plan.MU;
      out.F = M.deliverSliding(plan, D.geo, G, { dlgCorr: ps.dlgCorr, dlgValue: D.dlg, err: { gap: gap, bankOff: err.bankOff, stuck: err.stuck, tScale: ts !== 1 ? ts : undefined } });
      out.Fideal = M.deliverSliding(plan, IDEAL, G);
    } else {
      const ss = M.stepAndShoot(target, NR, NC, DX, G.mapX0, ps.levels, { minArea: ps.minArea, leafW: G.leafW });
      out.ss = ss; out.MU = ss.MU; out.segs = ss.segs;
      const adj = adjustSegs(ss.segs, ps.dlgCorr ? D.dlg : 0, gap, err.bankOff);
      out.F = M.fluence2D(adj, scaledGeo(D.geo, ts), G);
      out.Fideal = M.fluence2D(ss.segs, IDEAL, G);
      out.limits = M.checkSegments(ss.segs, { overTravel: S.mach.overTravel, minGap: S.mach.minGap, interdigitate: S.mach.interdig });
    }
    out.samp = M.sampleBeamlets(out.F, G);
    const e = M.mapError(out.samp, target); out.errMax = e.max; out.errMean = e.mean;
    out.time = out.MU / S.mach.doseRate * 60;
    return out;
  }

  // ---------- drawing ----------
  // colour maps come from the design system: 'dose' for fluence and dose on the dark stage, 'diff' for differences about zero
  function cmap(t) { return BL.ui.colormap('dose')(t < 0 ? 0 : t > 1 ? 1 : t); }
  function dcmap(v) { v = v < -1 ? -1 : v > 1 ? 1 : v; return BL.ui.colormap('diff')((v + 1) / 2); }
  function drawImage(cv, F, nx, ny, fn, zoom) {
    zoom = zoom || 1; const W = nx * zoom, Hh = ny * zoom; cv.width = W; cv.height = Hh;
    const ctx = cv.getContext('2d'), img = ctx.createImageData(W, Hh), data = img.data;
    for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) { const c = fn(F[Math.floor(y / zoom) * nx + Math.floor(x / zoom)]), o = (y * W + x) * 4; data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2]; data[o + 3] = 255; }
    ctx.putImageData(img, 0, 0);
  }
  // a colour bar under a canvas: made once, then its labels follow the maximum
  function colourBar(cv, name, lo, hi, unit) {
    const par = cv.parentNode; if (!par) return;
    let bar = cv._bar;
    if (!bar || bar.parentNode !== par) {
      const g = h('span', { class: 'mlc-bar-grad', 'aria-hidden': 'true' }), a = h('span', { class: 'mono' }), b = h('span', { class: 'mono' }), c = h('span', { class: 'mono' });
      bar = h('div', { class: 'mlc-bar', 'aria-hidden': 'true' }, a, g, b, c); bar._g = g; bar._v = [a, b, c]; cv._bar = bar; par.appendChild(bar);
    }
    bar._g.style.background = BL.ui.colormap(name).gradient('to right', 10);
    bar._v[0].textContent = fmt.sig(lo, 2); bar._v[1].textContent = fmt.sig(hi, 3); bar._v[2].textContent = unit || '';
  }
  const heat = (cv, F, nx, ny, vmax, zoom, unit) => { drawImage(cv, F, nx, ny, v => cmap(v / (vmax || 1)), zoom); colourBar(cv, 'dose', 0, vmax || 1, unit || 'MU'); };
  const stageCanvas = (id, label) => h('canvas', { class: 'stage mlc-img', id: id, role: 'img', 'aria-label': label, width: 240, height: 120 });

  // the beam's-eye view: leaves, jaws, the opening. Drawn at the width the card gives it (and the screen's pixel ratio), so
  // the 11 px labels stay 11 px; bank labels sit in a top strip and the jaw labels in a bottom strip, so nothing overlaps.
  function drawBEV(cv, a, b, opt) {
    opt = opt || {};
    const par = cv.parentNode, cw = Math.max(260, Math.min(760, Math.round((par && par.clientWidth) || 640))), dpr = Math.min(2, window.devicePixelRatio || 1);
    const rows = a.length, leafW = opt.leafW || 0.5, half = 10, top = 20, bot = 22, rowH = Math.max(3, Math.min(26, (cw * 0.42 - top - bot) / Math.max(1, rows * leafW)) * leafW);
    const Hh = Math.round(top + bot + rows * rowH), W = cw;
    cv.width = Math.round(W * dpr); cv.height = Math.round(Hh * dpr); cv.style.width = '100%'; cv.style.height = 'auto';
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const sx = x => W / 2 + x * W / (2 * half), sy = r => top + r * rowH, jaw = opt.jaw || 6;
    const open = BL.css('--lamp') || '#f2b759', ink = BL.css('--screen-dim') || '#8f9db6', line = BL.css('--screen-line') || '#1f2c40', ink2 = BL.css('--screen-ink') || '#dfe7f3';
    c.fillStyle = BL.css('--screen'); c.fillRect(0, 0, W, Hh);
    // the light field: a soft glow behind the opening
    const gl = c.createLinearGradient(0, top, 0, top + rows * rowH); gl.addColorStop(0, 'rgba(242,183,89,0.16)'); gl.addColorStop(1, 'rgba(242,183,89,0.08)');
    c.fillStyle = gl; c.fillRect(sx(-jaw), top, sx(jaw) - sx(-jaw), rows * rowH);
    for (let r = 0; r < rows; r++) {
      const y0 = sy(r), hh = rowH - 1, pa = a[r] < b[r] ? a[r] : 0, pb = a[r] < b[r] ? b[r] : 0;
      if (b[r] > a[r]) { c.fillStyle = open; c.globalAlpha = 0.3; c.fillRect(sx(pa), y0, sx(pb) - sx(pa), hh); c.globalAlpha = 1; }
      const lg = c.createLinearGradient(0, y0, 0, y0 + hh); lg.addColorStop(0, line); lg.addColorStop(1, 'rgba(0,0,0,0.35)');
      c.fillStyle = lg; c.fillRect(0, y0, sx(pa), hh); c.fillRect(sx(pb), y0, W - sx(pb), hh);
      c.fillStyle = ink; c.fillRect(sx(pa) - 3, y0, 3, hh); c.fillRect(sx(pb), y0, 3, hh);
    }
    c.strokeStyle = ink2; c.lineWidth = 1; c.setLineDash([5, 4]); c.beginPath(); c.moveTo(sx(-jaw), top - 4); c.lineTo(sx(-jaw), Hh - bot + 4); c.moveTo(sx(jaw), top - 4); c.lineTo(sx(jaw), Hh - bot + 4); c.stroke(); c.setLineDash([]);
    c.fillStyle = ink2; c.font = '11px sans-serif'; c.textBaseline = 'middle';
    c.textAlign = 'left'; c.fillText('Bank A', 6, top / 2); c.textAlign = 'right'; c.fillText('Bank B', W - 6, top / 2);
    c.textAlign = 'right'; c.fillText('jaw ' + fmt.fix(-jaw, 1), sx(-jaw) - 4, Hh - bot / 2); c.textAlign = 'left'; c.fillText('jaw +' + fmt.fix(jaw, 1), sx(jaw) + 4, Hh - bot / 2);
    c.textAlign = 'center'; c.fillStyle = ink; c.fillText('x (cm), 0 on the axis', W / 2, top / 2); c.textAlign = 'left'; c.textBaseline = 'alphabetic';
  }

  // ---------- small controls ----------
  // the design-system controls, with the ids this page has always used (the number box carries the id; the range is id-range)
  function slider(id, label, min, max, step, get, set, unit, dec, fmtf) {
    return BL.ui.slider({ id: id, label: label, min: min, max: max, step: step, value: get(), unit: fmtf ? undefined : unit, decimals: dec, format: fmtf || undefined, onChange: v => set(v) });
  }
  function check(id, label, get, set) { return BL.ui.toggle({ id: id, label: label, value: !!get(), check: true, onChange: v => set(!!v) }); }
  const SEG = (id, items, cur, fn) => BL.ui.seg({ id: id, items: items, value: cur, onChange: fn });
  function mkChart(X, parent, opts) { const el = h('div'); parent.appendChild(el); const c = new BL.Chart(el, opts || { aspect: 0.55, maxH: 300 }); X.charts.push(c); return c; }
  const prose = t => h('p', { class: 'prose', text: t });
  const sci = (v, d) => (isFinite(v) ? fmt.fix(v, d === undefined ? 1 : d) : '–');
  const pct = (v, d) => (isFinite(v) ? fmt.fix(100 * v, d === undefined ? 1 : d) : '–');
  function readouts(items) { return BL.ui.tiles(items.map((i, k) => BL.ui.tile({ label: i[0], value: String(i[1]), unit: i[2] || '' })), { dense: true }); }

  // ======================================================================================================
  // tab 1: the collimator
  // ======================================================================================================
  function settings(X, update, which) {
    const g = S.geo, m = S.mach, body = [];
    const set = (grp, k) => v => { S[grp][k] = v; save(); update(); };
    if (which.indexOf('leaf') >= 0) {
      body.push(BL.field('Leaf width at the isocentre', SEG('mlc-leafw', [[0.25, '2.5 mm'], [0.5, '5 mm'], [1, '10 mm']], g.leafW, v => { g.leafW = +v; save(); X.rebuild(); })));
      body.push(slider('mlc-endr', 'Leaf end radius', 3, 40, 0.5, () => g.R, set('geo', 'R'), 'cm', 1));
      body.push(slider('mlc-leafT', 'Leaf height along the beam', 4, 9, 0.5, () => g.T, set('geo', 'T'), 'cm', 1));
      body.push(slider('mlc-tintra', 'Transmission through a leaf', 0.3, 4, 0.1, () => g.tIntra, set('geo', 'tIntra'), '%', 1));
      body.push(slider('mlc-tinter', 'Extra leakage between leaves', 0, 2, 0.1, () => g.tInter, set('geo', 'tInter'), '%', 1));
      body.push(slider('mlc-tg', 'Tongue and groove width', 0, 0.3, 0.01, () => g.tg, set('geo', 'tg'), 'cm', 2));
    }
    if (which.indexOf('mach') >= 0) {
      body.push(slider('mlc-vleaf', 'Maximum leaf speed', 1, 6, 0.5, () => m.leafMax, set('mach', 'leafMax'), 'cm/s', 1));
      body.push(slider('mlc-dr', 'Dose rate', 100, 1000, 50, () => m.doseRate, set('mach', 'doseRate'), 'MU/min', 0));
      body.push(slider('mlc-ot', 'Over-travel past the axis', 0, 20, 0.5, () => m.overTravel, set('mach', 'overTravel'), 'cm', 1));
      body.push(slider('mlc-mingap', 'Minimum opening between leaf tips', 0, 2, 0.1, () => m.minGap, set('mach', 'minGap'), 'cm', 1));
      body.push(slider('mlc-jaw', 'Jaw half-opening', 3, 10, 0.5, () => m.jaw, set('mach', 'jaw'), 'cm', 1));
      body.push(check('mlc-interdig', 'Interdigitation allowed', () => m.interdig, v => { m.interdig = v; save(); update(); }));
    }
    return BL.card('Machine and leaf settings', body);
  }

  function tabCol(box, X) {
    const stack = h('div', { class: 'stack' }), left = h('div', { class: 'stack' }), right = h('div', { class: 'stack' });
    const bev = stageCanvas('mlc-bev', 'Beam\'s-eye view of the leaves'), out = h('div', { class: 'stack' }), notes = h('div', { class: 'stack' });
    const dlgNow = () => derived().dlg * 10;
    const modeSeg = SEG('mlc-mode', [['leaf', 'Leaf end'], ['tongue', 'Tongue and groove'], ['dlg', 'Dosimetric leaf gap']], S.mode, v => { S.mode = v; save(); X.rebuild(); });
    left.appendChild(modeSeg);
    left.appendChild(BL.card('Beam\'s-eye view: an opening from an arc', [bev, h('div', { id: 'mlc-limits', class: 'small' })]));
    left.appendChild(settings(X, update, ['leaf', 'mach']));
    right.appendChild(out); right.appendChild(notes);
    box.appendChild(h('div', { class: 'split' }, left, right));
    const ch1 = S.mode !== 'leaf' ? null : mkChart(X, out, { aspect: 0.55, maxH: 300 }), ch2 = mkChart(X, out, { aspect: 0.55, maxH: 300 });
    const ro = h('div'), tgImg = S.mode === 'tongue' ? stageCanvas('mlc-tgimg', 'Fluence of two abutting segments') : null;
    out.insertBefore(ro, out.firstChild); if (tgImg) out.insertBefore(BL.card('Two abutting segments, summed', tgImg), ro.nextSibling);
    function dlgCheck() {
      if (S.mode !== 'dlg') return;
      const d = dlgNow(), d0 = startDLG(), pr = W3.pred.dlg;
      if (S.geo.R !== DEFAULT.geo.R) W3.step('mlc-dlg-round', 1);                 // the trainee changed the leaf end radius
      W3.prog('mlc-dlg-round', Math.max(0, Math.min(1, (d0 - d) / (d0 - 0.5))), 'DLG ' + fmt.fix(d, 2) + ' mm, from ' + fmt.fix(d0, 2) + ' mm');
      if (d < 0.5) { const m = pr ? W3.miss(pr.v, pr.a) : 1; W3.step('mlc-dlg-round', 2); W3.done('mlc-dlg-round', { stars: 1 + (m <= 0.25 ? 1 : 0) + (m <= 0.1 ? 1 : 0), value: d, unit: 'mm' }); }
    }
    if (S.mode === 'dlg') {
      const pc = W3.predict({ id: 'mlc-pred-dlg', prompt: 'Before you read it off: what is the dosimetric leaf gap for the leaf end radius in the settings?', unit: 'mm', relative: true, tolerance: 0.25, format: v => fmt.fix(v, 2) },
        dlgNow, (v, a) => { W3.pred.dlg = { v: v, a: a }; W3.step('mlc-dlg-round', 0); dlgCheck(); });
      if (pc) out.insertBefore(pc, ro.nextSibling);
    }
    const exampleCP = M.makeArc({ ncp: 24, mod: 0.6, leafW: S.geo.leafW, rows: NR })[5];
    const text = {
      leaf: ['Why the leaf end is rounded', 'A leaf moves sideways inside a beam that diverges, so its end is rounded: the end stays tangent to the ray through its tip at every position. A ray near the apex of the arc crosses only a thin sliver of tungsten, so the end passes some radiation. The left chart is the transmission of one leaf end as the ray moves in from the tip: it climbs from the open-field value at the apex down to the transmission through the full leaf over a few millimetres. The right chart is the fluence across a gap: the penumbra of the leaf ends is wider than the penumbra of the beam itself. The leaf is T cm deep; the end is an arc of the given radius cut off by the top and bottom faces; the full-thickness transmission fixes the attenuation coefficient. All numbers are teaching values, typical of a rounded-end tungsten MLC; they are not measurements of any machine.'],
      tongue: ['Tongue and groove', 'Neighbouring leaves have a step along their sides so that radiation cannot stream between them. Where two neighbouring leaves are at different positions, the step is covered by only half the leaf thickness on one side. If a field is delivered as two segments that abut across the groove, each segment leaves the groove strip with only the transmission through that half thickness, and neither delivers the dose the strip should receive. The left image is the sum of two segments: the upper rows are open in the first, the lower rows in the second. The dark line at the junction is the underdose; the chart shows its depth, before and after the penumbra blurs it. It appears only where the leaves on the two sides of a groove are at different positions in a segment; two rows that are open together, or segments that are the same in every row, give no dip. In this model the strip fluence is the geometric mean of the two rows\' fluences, because each side blocks half the thickness.'],
      dlg: ['The dosimetric leaf gap', 'Because the leaf ends pass some radiation, a pair of leaves set a distance g apart lets through the fluence of a gap that is wider by a fixed amount, the dosimetric leaf gap (DLG). The chart plots the radiation gap, found from the fluence integral after subtracting the transmission background, against the mechanical gap. The line is parallel to the ideal one and sits above it by the DLG. A planning system corrects for it by moving each leaf tip in by half the DLG: this is the "DLG correction" in the sequencing tab. Rounder ends (a smaller radius) give a larger DLG. Real values depend on the machine and the energy and are measured at commissioning; the number here is computed from the teaching leaf model.'],
    }[S.mode];
    notes.appendChild(h('div', { class: 'card pad stack' }, h('h3', { text: text[0] }), prose(text[1])));
    function update() {
      const D = derived(), geo = D.geo;
      drawBEV(bev, exampleCP.a, exampleCP.b, { leafW: S.geo.leafW, jaw: S.mach.jaw });
      const lim = M.checkSegment(exampleCP, { overTravel: S.mach.overTravel, minGap: S.mach.minGap, interdigitate: S.mach.interdig });
      BL.clear(BL.$('mlc-limits'));
      BL.$('mlc-limits').appendChild(h('span', { class: 'chip ' + (lim.interdig + lim.minGap + lim.overTravel ? 'warn' : 'good'), id: 'mlc-limchip', text: lim.interdig + lim.minGap + lim.overTravel ? 'Limits broken: ' + lim.interdig + ' interdigitation, ' + lim.minGap + ' opening, ' + lim.overTravel + ' over-travel' : 'Within the leaf limits' }));
      const bg = geo.tIntra + geo.tInter * (1 - geo.tIntra);
      BL.clear(ro); ro.appendChild(readouts([['Dosimetric leaf gap', mm(D.dlg), 'mm'], ['Blocked, between leaves', pct(bg, 2), '%'], ['Arc zone of the end', mm(geo.dz), 'mm'], ['Leaf-travel MU per cm', fmt.fix(D.r, 2), 'MU/cm']]));
      ro.id = 'mlc-col-readouts';
      if (S.mode === 'leaf') {
        const p1 = [], p2 = [];
        for (let d = -0.3; d <= 1.2001; d += 0.01) { const t = M.leafEndTransmission(d, geo); p1.push([d, t]); p2.push([d, t + geo.tInter * (1 - t)]); }
        ch1.set({ x: { label: 'distance behind the tip (cm)', min: -0.3, max: 1.2 }, y: { label: 'transmission', log: true, decades: 2.4 }, series: [{ name: 'One leaf end', color: '--s1', pts: p1 }, { name: 'With leakage between leaves', color: '--s2', pts: p2, dash: [4, 3] }], label: 'Transmission of one leaf end against distance behind the tip' });
        const ser = [0.5, 1, 2].map((w, i) => { const pts = []; for (let x = -2.5; x <= 2.5001; x += 0.025) pts.push([x, M.pairTransmission(x, -w / 2, w / 2, geo)]); return { name: 'gap ' + mm(w) + ' mm', color: ['--s1', '--s2', '--s3'][i], pts: pts }; });
        ch2.set({ x: { label: 'x (cm)', min: -2.5, max: 2.5 }, y: { label: 'fluence relative to open', min: 0, max: 1.05 }, series: ser, label: 'Fluence across three leaf gaps' });
      } else if (S.mode === 'tongue') {
        const G = D.G, mkA = (r0, r1) => { const A = new Float64Array(NR), B = new Float64Array(NR); for (let r = r0; r <= r1; r++) { A[r] = -3; B[r] = 3; } return { w: 10, a: A, b: B }; };
        const segs = [mkA(0, 4), mkA(5, 9)], F = M.fluence2D(segs, geo, G), F0 = M.fluence2D(segs, M.mkGeo(Object.assign({}, S.geo, { tIntra: S.geo.tIntra / 100, tInter: S.geo.tInter / 100, tg: 0 })), G);
        heat(tgImg, F, G.nx, G.ny, 10, 3);
        const sigma = M.penumbraSigma('x6', 5, 10), Db = M.blur2D(F, G.nx, G.ny, G.dx, G.dy, sigma), ix = Math.round(-G.x0 / G.dx), p1 = [], p2 = [], p3 = [];
        for (let iy = 0; iy < G.ny; iy++) { const y = (iy + 0.5) * G.dy; p1.push([y, F[iy * G.nx + ix] / 10]); p2.push([y, Db[iy * G.nx + ix] / 10]); p3.push([y, F0[iy * G.nx + ix] / 10]); }
        ch2.set({ x: { label: 'y across the leaves (cm)' }, y: { label: 'fluence / dose relative to 1', min: 0, max: 1.1 }, series: [{ name: 'Fluence, groove', color: '--s1', pts: p1 }, { name: 'Dose at 5 cm', color: '--s2', pts: p2 }, { name: 'Fluence, no groove', color: '--s3', pts: p3, dash: [4, 3] }], marks: [{ x: 5 * G.leafW, label: 'junction' }], label: 'Fluence along y through the junction of two abutting segments' });
        const mid = Db[Math.floor(2.5 * G.sub) * G.nx + ix] / 10, edge = Db[(5 * G.sub) * G.nx + ix] / 10;
        ro.appendChild(h('p', { class: 'small', id: 'mlc-tgdip', text: 'After a ' + mm(sigma) + ' mm penumbra the dose at the junction is ' + pct(1 - Math.min(edge, Db[(5 * G.sub - 1) * G.nx + ix] / 10) / mid, 1) + '% below the middle of the rows.' }));
      } else {
        const gaps = [], eff = [], idl = [], bgv = bg;
        for (let w = 0; w <= 3.0001; w += 0.1) { const I = M.gapIntegral(w, geo, 12); gaps.push(w); eff.push([w, (I - bgv * 12) / (1 - bgv)]); idl.push([w, w]); }
        ch2.set({ x: { label: 'mechanical gap (cm)' }, y: { label: 'radiation gap (cm)', min: 0 }, series: [{ name: 'This leaf model', color: '--s1', pts: eff }, { name: 'Ideal leaves', color: '--s3', pts: idl, dash: [4, 3] }], label: 'Radiation gap against mechanical gap' });
        ro.appendChild(h('p', { class: 'small', text: 'The offset between the two lines is the DLG: ' + mm(D.dlg) + ' mm. At zero gap the leaves still pass ' + fmt.fix(eff[0][1] * 10, 2) + ' mm of effective gap, the rounded ends leaking where they meet.' }));
      }
      dlgCheck();
    }
    update();
    return null;
  }

  // ======================================================================================================
  // tab 2: sequencing
  // ======================================================================================================
  function tabSeq(box, X) {
    const ps = S.seq, left = h('div', { class: 'stack' }), right = h('div', { class: 'stack' });
    const kc = { r: 0, c: 0, on: false };        // the keyboard cell of the drawn pattern (row, beamlet); shown only while the image has focus
    let lastT = null;
    const cT = stageCanvas('mlc-img-target', 'Target fluence'), cD = stageCanvas('mlc-img-delivered', 'Delivered fluence'), cE = stageCanvas('mlc-img-diff', 'Delivered minus target');
    const ro = h('div', { id: 'mlc-seq-readouts' }), info = h('div', { class: 'small', id: 'mlc-seq-info' });
    left.appendChild(BL.field('Target fluence', SEG('mlc-pattern', [['wedge', 'Wedge'], ['step', 'Step'], ['parotid', 'Parotid-sparing'], ['concave', 'Concave target'], ['custom', 'Drawn']], ps.pattern, v => { ps.pattern = v; if (v === 'custom' && !ps.custom) ps.custom = Array.from(M.targetMap('uniform', NR, NC)); save(); X.rebuild(); })));
    left.appendChild(BL.field('Delivery', SEG('mlc-delivery', [['sliding', 'Sliding window'], ['step', 'Step and shoot']], ps.mode, v => { ps.mode = v; save(); X.rebuild(); })));
    const ctl = [slider('mlc-maxmu', 'Largest fluence', 10, 200, 5, () => ps.maxMU, v => { ps.maxMU = v; save(); update(); }, 'MU', 0), slider('mlc-row', 'Row shown in the charts', 0, NR - 1, 1, () => ps.row, v => { ps.row = v; save(); update(); }, '', 0)];
    if (ps.mode === 'step') { ctl.push(slider('mlc-levels', 'Intensity levels', 2, 30, 1, () => ps.levels, v => { ps.levels = v; save(); update(); }, '', 0)); ctl.push(slider('mlc-minarea', 'Smallest segment area allowed', 0, 12, 0.5, () => ps.minArea, v => { ps.minArea = v; save(); update(); }, 'cm²', 1)); }
    ctl.push(check('mlc-dlgcorr', 'Planning system corrects for the DLG', () => ps.dlgCorr, v => { ps.dlgCorr = v; save(); update(); }));
    ctl.push(slider('mlc-gaperr', 'Leaf-gap error (added to every gap)', -0.2, 0.2, 0.01, () => ps.gapErr, v => { ps.gapErr = v; save(); update(); }, 'cm', 2));
    ctl.push(slider('mlc-tscale', 'Transmission, times the nominal', 0.5, 4, 0.1, () => ps.tScale, v => { ps.tScale = v; save(); update(); }, '×', 1));
    left.appendChild(BL.card('Plan the delivery', ctl));
    left.appendChild(settings(X, update, ['leaf', 'mach']));
    if (ps.pattern === 'custom') {
      left.insertBefore(BL.card('Draw the fluence', [SEG('mlc-brush', [[0, 'Off'], [0.35, 'Low'], [0.7, 'Medium'], [1, 'High']], ps.brush, v => { ps.brush = +v; save(); X.rebuild(); }), h('p', { class: 'small dim', id: 'mlc-paint-help', text: 'Click or drag on the target image to paint cells (20 × 10 beamlets of 5 mm). With the keyboard, focus the target image, move between cells with the arrow keys and press Space to paint the cell with the brush chosen above; hold Shift while moving to paint as you go.' })]), left.children[2]);
    }
    const top = h('div', { class: 'grid tight' }, BL.card('Target (MU)', cT), BL.card('Delivered (MU)', cD), BL.card('Delivered minus target', cE));
    right.appendChild(ro); right.appendChild(top);
    const chRow = mkChart(X, right, { aspect: 0.5, maxH: 280 }), chTraj = mkChart(X, right, { aspect: 0.5, maxH: 280 });
    right.appendChild(info);
    right.appendChild(h('div', { class: 'card pad stack' }, h('h3', { text: ps.mode === 'sliding' ? 'How the sweep works' : 'How step and shoot works' }), prose(ps.mode === 'sliding' ?
      'Every leaf pair sweeps from left to right. The leading leaf (bank B) opens a point at the monitor-unit count when it passes; the trailing leaf (bank A) closes it again later. The fluence at a point is the number of MU between the two passes. Where the target rises along x the leading leaf runs at full speed and the trailing leaf waits; where it falls the trailing leaf runs at full speed. That makes the total MU for a row the sum of its positive steps (counting the rise from zero at the edge), which is the least possible for this kind of sweep. A limit on leaf speed adds the MU that pass while the leaves cross the field at their top speed: with a dose rate of R MU/min and a leaf speed of v cm/s, a leaf crossing 1 cm uses R/(60 v) MU. The row that needs most MU sets the MU for the field; the other rows wait with their leaves closed. The delivered image above includes the rounded ends, transmission and tongue and groove, so it differs a little from the target; the difference image shows where.' :
      'The target is rounded to the chosen number of levels and each row is cut into unit-height openings by pairing the k-th rising edge of the profile with the k-th falling edge, so every row of a segment is one opening. Every segment has the same weight (one level), so the segments are delivered in turn with the beam off while the leaves move. More levels give a smaller rounding error and more segments. Dropping segments below an area limit saves delivery time and costs fluence, as the error readout shows. The leaf limits (interdigitation, minimum opening, over-travel) are checked on every segment; a machine that cannot interdigitate needs more segments or a different sequence than this simple one.')));
    box.appendChild(h('div', { class: 'split' }, left, right));
    // painting on the target image
    if (ps.pattern === 'custom') {
      let down = false;
      const paint = ev => { const r = cT.getBoundingClientRect(); const fx = (ev.clientX - r.left) / (r.width || 1), fy = (ev.clientY - r.top) / (r.height || 1); const D = derived(), G = D.G, x = G.x0 + fx * G.nx * G.dx - G.mapX0, y = fy * G.ny * G.dy; const j = Math.floor(x / DX), row = Math.floor(y / G.leafW); if (j >= 0 && j < NC && row >= 0 && row < NR) { ps.custom[row * NC + j] = ps.brush; save(); update(); } };
      cT.addEventListener('pointerdown', ev => { down = true; paint(ev); }); cT.addEventListener('pointermove', ev => { if (down) paint(ev); });
      const up = () => { down = false; }; cT.addEventListener('pointerup', up); cT.addEventListener('pointerleave', up);
      // the keyboard way: the focused image has a cell cursor; arrows move it, Space or Enter paints it with the brush, Shift paints while moving
      cT.setAttribute('tabindex', '0'); cT.setAttribute('role', 'application'); cT.setAttribute('aria-describedby', 'mlc-paint-help');
      cT.setAttribute('aria-label', 'Target fluence, drawn: ' + NC + ' beamlets by ' + NR + ' rows. Arrow keys move, Space paints.');
      const lvl = v => { const w = { 0: 'off', 0.35: 'low', 0.7: 'medium', 1: 'high' }[v]; return w ? w + ' (' + fmt.fix(v, 2) + ')' : fmt.fix(v, 2); };
      const where = () => 'Row ' + (kc.r + 1) + ' of ' + NR + ', beamlet ' + (kc.c + 1) + ' of ' + NC;
      const say = t => { try { BL.ui.announce(t); } catch (e) { /* the page works without the announcer */ } };
      const paintKey = () => { ps.custom[kc.r * NC + kc.c] = ps.brush; save(); update(); };
      cT.addEventListener('focus', () => { kc.on = true; drawTarget(); say(where() + ', level ' + lvl(ps.custom[kc.r * NC + kc.c])); });
      cT.addEventListener('blur', () => { kc.on = false; drawTarget(); });
      cT.addEventListener('keydown', ev => {
        const k = ev.key; let moved = false;
        if (k === 'ArrowLeft' && kc.c > 0) { kc.c--; moved = true; } else if (k === 'ArrowRight' && kc.c < NC - 1) { kc.c++; moved = true; }
        else if (k === 'ArrowUp' && kc.r > 0) { kc.r--; moved = true; } else if (k === 'ArrowDown' && kc.r < NR - 1) { kc.r++; moved = true; }
        else if (k === 'Home') { kc.c = 0; moved = true; } else if (k === 'End') { kc.c = NC - 1; moved = true; }
        else if (k === ' ' || k === 'Spacebar' || k === 'Enter') {
          if (ev.preventDefault) ev.preventDefault();
          paintKey(); say(where() + ' set to ' + lvl(ps.brush)); return;
        } else if (k !== 'ArrowLeft' && k !== 'ArrowRight' && k !== 'ArrowUp' && k !== 'ArrowDown') return;
        if (ev.preventDefault) ev.preventDefault();
        if (ev.shiftKey && moved) { paintKey(); say(where() + ' set to ' + lvl(ps.brush)); }
        else { drawTarget(); say(where() + ', level ' + lvl(ps.custom[kc.r * NC + kc.c]) + (moved ? '' : ', edge of the pattern')); }
      });
    }
    // the target image with the keyboard cell outlined while the image has focus
    function drawTarget() {
      if (!lastT) return;
      const T = lastT.T, G = lastT.G; heat(cT, T, G.nx, G.ny, lastT.mx, 3);
      if (kc.on && ps.pattern === 'custom') {
        const z = 3, ctx = cT.getContext('2d'), px = (G.mapX0 - G.x0 + kc.c * DX) / G.dx * z, py = kc.r * G.leafW / G.dy * z, w = DX / G.dx * z, hh = G.leafW / G.dy * z;
        ctx.lineWidth = 3; ctx.strokeStyle = BL.css('--screen') || '#0b1018'; ctx.strokeRect(px + 1.5, py + 1.5, w - 3, hh - 3);
        ctx.lineWidth = 1.5; ctx.strokeStyle = BL.css('--screen-ink') || '#e3eaf4'; ctx.strokeRect(px + 1.5, py + 1.5, w - 3, hh - 3);
      }
    }
    function update() {
      const D = derived(), G = D.G, R = computeSeq(D, ps); X.last = R;
      let mx = 0; for (const v of R.target) if (v > mx) mx = v; mx = mx || 1;
      const T = new Float64Array(G.nx * G.ny), m0 = Math.round((G.mapX0 - G.x0) / G.dx), per = Math.round(DX / G.dx);
      for (let iy = 0; iy < G.ny; iy++) { const r = Math.min(NR - 1, Math.floor((iy + 0.5) * G.dy / G.leafW)); for (let j = 0; j < NC; j++) for (let k = 0; k < per; k++) T[iy * G.nx + m0 + j * per + k] = R.target[r * NC + j]; }
      lastT = { T: T, G: G, mx: mx }; drawTarget(); heat(cD, R.F, G.nx, G.ny, mx, 3);
      const Df = new Float64Array(T.length); for (let i = 0; i < T.length; i++) Df[i] = R.F[i] - T[i];
      drawImage(cE, Df, G.nx, G.ny, v => dcmap(v / (0.25 * mx)), 3);
      const row = Math.min(NR - 1, ps.row), tr = [], re = [], id = [];
      for (let i = 0; i < G.nx; i++) { const x = G.x0 + (i + 0.5) * G.dx, iy = Math.floor((row + 0.5) * G.sub); tr.push([x, T[iy * G.nx + i]]); re.push([x, R.F[iy * G.nx + i]]); id.push([x, R.Fideal[iy * G.nx + i]]); }
      chRow.set({ x: { label: 'x (cm)' }, y: { label: 'fluence (MU)', min: 0 }, series: [{ name: 'Target', color: '--s3', pts: tr, type: 'step', dash: [4, 3] }, { name: 'Ideal leaves', color: '--s2', pts: id, dash: [2, 2] }, { name: 'This leaf model', color: '--s1', pts: re }], label: 'Fluence along the chosen row' });
      const sA = [], sB = [];
      if (ps.mode === 'sliding') { const rw = R.plan.rows[row]; for (let k = 0; k < rw.x.length; k++) { sA.push([rw.T[k], rw.x[k]]); sB.push([rw.L[k], rw.x[k]]); } sA.push([R.MU, rw.x[rw.x.length - 1]]); sB.push([R.MU, rw.x[rw.x.length - 1]]); }
      else { let cum = 0; for (const s of R.segs) { sA.push([cum, s.a[row]]); sB.push([cum, s.b[row]]); cum += s.w; } if (R.segs.length) { const l = R.segs[R.segs.length - 1]; sA.push([cum, l.a[row]]); sB.push([cum, l.b[row]]); } }
      chTraj.set({ x: { label: 'monitor units delivered' }, y: { label: 'leaf tip (cm)' }, series: [{ name: 'Bank A (left)', color: '--s1', pts: sA, type: ps.mode === 'step' ? 'step' : 'line' }, { name: 'Bank B (right)', color: '--s2', pts: sB, type: ps.mode === 'step' ? 'step' : 'line' }], label: 'Leaf positions against monitor units for the chosen row' });
      BL.clear(ro);
      const items = [['Total monitor units', fmt.fix(R.MU, 1), 'MU'], ['Beam-on time', fmt.fix(R.time, 1), 's'], ['Largest error', fmt.fix(R.errMax, 2), 'MU'], ['Largest error / max fluence', pct(R.errMax / mx, 1), '%'], ['Mean error', fmt.fix(R.errMean, 2), 'MU']];
      if (ps.mode === 'step') { items.push(['Segments', String(R.segs.length), '']); items.push(['Dropped by the area limit', String(R.ss.dropped), '']); }
      else { items.push(['Least possible (r = 0)', fmt.fix(Math.max.apply(null, Array.from({ length: NR }, (_, r) => M.positiveGradientMU(R.target.subarray(r * NC, (r + 1) * NC)))), 1), 'MU']); items.push(['Added by the leaf-speed limit', fmt.fix(R.MU - Math.max.apply(null, Array.from({ length: NR }, (_, r) => M.positiveGradientMU(R.target.subarray(r * NC, (r + 1) * NC)))), 1), 'MU']); }
      ro.appendChild(readouts(items));
      BL.clear(info);
      if (ps.mode === 'step') { const l = R.limits; info.appendChild(h('span', { class: 'chip ' + (l.segments ? 'warn' : 'good'), id: 'mlc-seg-limits', text: l.segments ? l.segments + ' of ' + R.segs.length + ' segments break a limit (' + l.interdig + ' interdigitation, ' + l.minGap + ' small openings, ' + l.overTravel + ' over-travel)' : 'All segments within the leaf limits' })); }
      else info.appendChild(h('span', { class: 'chip accent', text: 'Leaves move at most ' + fmt.fix(S.mach.leafMax, 1) + ' cm/s; ' + fmt.fix(D.r, 2) + ' MU pass per cm of leaf travel' }));
    }
    update();
    return null;
  }

  // ======================================================================================================
  // tab 3: dose and gap error
  // ======================================================================================================
  function tabDose(box, X) {
    const pd = S.dose, left = h('div', { class: 'stack' }), right = h('div', { class: 'stack' }), cDose = stageCanvas('mlc-img-dose', 'Dose');
    const beams = (BL.beams ? BL.beams.list().filter(m => m.kind === 'photon' && m.B === 0 && m.machine === 'Generic C-arm linac') : []).slice(0, 6).map(m => [m.id, m.name]);
    left.appendChild(BL.field('Beam', SEG('mlc-beam', beams.length ? beams : [['x6', '6 MV']], pd.beam, v => { pd.beam = v; save(); update(); })));
    left.appendChild(BL.card('Dose from the delivered fluence', [slider('mlc-depth', 'Depth in water', 1.5, 20, 0.5, () => pd.depth, v => { pd.depth = v; save(); update(); }, 'cm', 1), prose('The fluence from the sequencing tab (use that tab to change the pattern or the leaf model) is blurred by a Gaussian whose width is read from the beam model\'s penumbra at this depth, then multiplied by the depth dose. Narrow openings lose their peak to the penumbra: that is the small-segment effect.')]));
    left.appendChild(BL.card('Gap error', [slider('mlc-gapd', 'Gap error to test', 0.02, 0.3, 0.01, () => pd.gapErr, v => { pd.gapErr = v; save(); update(); }, 'cm', 2), prose('For a sliding gap, the dose at a point is proportional to the fluence integrated across the gap, so a gap that is wrong by e gives a relative dose error close to e divided by the radiation gap. The chart is computed from the leaf model (the integral of the fluence across gaps with and without the error), not quoted.')]));
    const ro = h('div', { id: 'mlc-dose-readouts' });
    right.appendChild(ro);
    const gapNow = () => 100 * M.gapError([1], pd.gapErr, derived().geo, 10)[0], gapAt1mm = () => 100 * M.gapError([1], 0.1, derived().geo, 10)[0];
    function gapCheck() {
      const e = gapNow(), pr = W3.pred.gap;
      if (e >= 2.5 && e <= 3.5) { const m = pr ? W3.miss(pr.v, pr.a) : 1; W3.step('mlc-gap-error', 2); W3.done('mlc-gap-error', { stars: 1 + (pr ? 1 : 0) + (pr && m <= 0.1 ? 1 : 0), value: e, unit: '%' }); }
    }
    const pcGap = W3.predict({ id: 'mlc-pred-gap', prompt: 'Every gap is 1 mm (0.1 cm) too wide. What dose error does that give for a 1 cm gap?', unit: '%', relative: true, tolerance: 0.15, format: v => fmt.fix(v, 1) },
      gapAt1mm, (v, a) => { W3.pred.gap = { v: v, a: a }; W3.step('mlc-gap-error', 0); gapCheck(); });
    if (pcGap) right.appendChild(pcGap);
    right.appendChild(BL.card('Dose at depth (relative to the open-field depth dose, per MU of fluence 1)', cDose));
    const chProf = mkChart(X, right, { aspect: 0.5, maxH: 280 }), chGap = mkChart(X, right, { aspect: 0.55, maxH: 300 }), chSlit = mkChart(X, right, { aspect: 0.55, maxH: 280 });
    box.appendChild(h('div', { class: 'split' }, left, right));
    function update() {
      const D = derived(), G = D.G, R = computeSeq(D, S.seq);
      let area = 0, mx = 0; for (const v of R.F) if (v > mx) mx = v; for (const v of R.F) if (v > 0.5 * mx) area += G.dx * G.dy;
      const fsEq = Math.sqrt(area), r = M.doseFromFluence(R.F, G, pd.beam, pd.depth, fsEq);
      heat(cDose, r.D, G.nx, G.ny, mx * r.pdd, 3);
      const row = Math.min(NR - 1, S.seq.row), iy = Math.floor((row + 0.5) * G.sub), a = [], b = [];
      for (let i = 0; i < G.nx; i++) { const x = G.x0 + (i + 0.5) * G.dx; a.push([x, R.F[iy * G.nx + i]]); b.push([x, r.D[iy * G.nx + i] / (r.pdd || 1)]); }
      chProf.set({ x: { label: 'x (cm)' }, y: { label: 'fluence or dose / depth-dose factor (MU)', min: 0 }, series: [{ name: 'Fluence', color: '--s1', pts: a }, { name: 'Dose (blurred)', color: '--s2', pts: b }], label: 'Fluence and dose along the chosen row' });
      const gaps = []; for (let w = 0.3; w <= 4.0001; w += 0.1) gaps.push(w);
      const e = M.gapError(gaps, pd.gapErr, D.geo, 10), ei = M.gapError(gaps, pd.gapErr, IDEAL, 10);
      chGap.set({ x: { label: 'gap width (cm)' }, y: { label: 'dose error (%)', min: 0 }, series: [{ name: 'This leaf model', color: '--s1', pts: gaps.map((w, i) => [w, 100 * e[i]]) }, { name: 'Ideal leaves (error / gap)', color: '--s3', pts: gaps.map((w, i) => [w, 100 * ei[i]]), dash: [4, 3] }], label: 'Dose error from a leaf-gap error against gap width' });
      const slit = [], widths = []; for (let w = 0.2; w <= 4.0001; w += 0.1) widths.push(w);
      const sg = r.sigma; for (const w of widths) slit.push([w, M.erf(w / (2 * Math.SQRT2 * sg))]);
      chSlit.set({ x: { label: 'slit width (cm)' }, y: { label: 'peak dose / wide-field dose', min: 0, max: 1.05 }, series: [{ name: 'Peak of a single slit', color: '--s2', pts: slit }], label: 'Peak dose of a narrow slit against its width' });
      const e1 = M.gapError([1], 0.1, D.geo, 10)[0], e2 = M.gapError([2], 0.1, D.geo, 10)[0];
      BL.clear(ro); ro.appendChild(readouts([['Penumbra sigma at depth', mm(r.sigma), 'mm'], ['Depth dose', pct(r.pdd, 1), '%'], ['Field size used', fmt.fix(fsEq, 1), 'cm'], ['1 mm error, 1 cm gap', pct(e1, 1), '%'], ['1 mm error, 2 cm gap', pct(e2, 1), '%'], ['Gap error set, 1 cm gap', fmt.fix(gapNow(), 1), '%']]));
      if (Math.abs(pd.gapErr - DEFAULT.dose.gapErr) > 1e-9) W3.step('mlc-gap-error', 1);     // the trainee moved the gap error
      gapCheck();
    }
    update();
    return null;
  }

  // ======================================================================================================
  // tab 4: inverse planning
  // ======================================================================================================
  function tabInv(box, X) {
    const pi = S.inv, left = h('div', { class: 'stack' }), right = h('div', { class: 'stack' });
    const cv = h('canvas', { class: 'stage mlc-img', id: 'mlc-img-plan', role: 'img', 'aria-label': 'Dose in the slice', width: 288, height: 288 });
    let st = null, running = false, raf = 0, job = null;
    const ro = h('div', { id: 'mlc-inv-readouts' }), tab = h('div', { class: 'scroll-x', id: 'mlc-inv-table' }), tradeNote = h('div', { class: 'small', id: 'mlc-inv-note' });
    left.appendChild(BL.field('Case', SEG('mlc-case', [['one', 'Target and one organ'], ['two', 'Target and two organs']], pi.scenario, v => { pi.scenario = v; save(); X.rebuild(); })));
    const wf = v => fmt.sig(Math.pow(10, v), 2);
    const ctl = [slider('mlc-nb', 'Number of beams', 2, 9, 1, () => pi.nb, v => { pi.nb = v; save(); rebuild(true); }, '', 0),
      slider('mlc-w1', 'Organ 1: weight', -1, 3, 0.1, () => Math.log10(pi.w1), v => { pi.w1 = Math.pow(10, v); save(); setProblem(); }, '', 1, wf),
      slider('mlc-lim1', 'Organ 1: dose limit', 5, 60, 1, () => pi.lim1, v => { pi.lim1 = v; save(); setProblem(); }, '% of the prescription', 0)];
    if (pi.scenario === 'two') { ctl.push(slider('mlc-w2', 'Organ 2: weight', -1, 3, 0.1, () => Math.log10(pi.w2), v => { pi.w2 = Math.pow(10, v); save(); setProblem(); }, '', 1, wf)); ctl.push(slider('mlc-lim2', 'Organ 2: dose limit', 5, 60, 1, () => pi.lim2, v => { pi.lim2 = v; save(); setProblem(); }, '% of the prescription', 0)); }
    ctl.push(slider('mlc-lam', 'Smoothing of each profile', 0, 5, 0.1, () => pi.lam, v => { pi.lam = v; save(); setProblem(); }, '', 1));
    ctl.push(slider('mlc-wn', 'Normal tissue: weight', 0, 1, 0.01, () => pi.wN, v => { pi.wN = v; save(); setProblem(); }, '', 2));
    ctl.push(slider('mlc-beamshow', 'Beam shown in the profile chart', 0, 8, 1, () => pi.beam, v => { pi.beam = v; save(); draw(); }, '', 0));
    left.appendChild(BL.card('Objective', ctl));
    const btns = h('div', { class: 'row' }, h('button', { class: 'btn primary', id: 'mlc-run', type: 'button', text: 'Run', on: { click: () => { running = !running; if (running) loop(); label(); } } }), h('button', { class: 'btn', id: 'mlc-reset', type: 'button', text: 'Reset fluence', on: { click: () => { rebuild(true); } } }), h('button', { class: 'btn', id: 'mlc-trade', type: 'button', text: 'Trade-off curve', on: { click: () => startJob('trade') } }), h('button', { class: 'btn', id: 'mlc-beamstudy', type: 'button', text: 'Beam-number study', on: { click: () => startJob('beams') } }));
    left.appendChild(btns);
    const dvhBox = h('div'), chD = new BL.Chart(dvhBox, { aspect: 0.62, maxH: 300 }); X.charts.push(chD);
    const profBox = h('div'), chP = new BL.Chart(profBox, { aspect: 0.5, maxH: 240 }); X.charts.push(chP);
    const objBox = h('div'), chO = new BL.Chart(objBox, { aspect: 0.5, maxH: 240 }); X.charts.push(chO);
    const trBox = h('div'), chT = new BL.Chart(trBox, { aspect: 0.55, maxH: 280 }); X.charts.push(chT);
    right.appendChild(ro);
    right.appendChild(h('div', { class: 'grid tight' }, BL.card('Dose (white: target, other outlines: organs)', [cv, h('p', { class: 'small dim', text: 'Parallel beams, 2D slice, 18 cm across. Colour runs from 0 to 120% of the prescription.' })]), BL.card('Dose-volume histograms', dvhBox)));
    right.appendChild(h('div', { class: 'grid tight' }, BL.card('Fluence of one beam', profBox), BL.card('Objective value', objBox)));
    right.appendChild(BL.card('Trade-off: target coverage against organ 1 dose', [trBox, tradeNote]));
    right.appendChild(BL.card('Number of beams', tab));
    right.appendChild(h('div', { class: 'card pad stack' }, h('h3', { text: 'What this shows' }), prose('The slice has a target, one or two organs at risk and normal tissue. Each beam is a row of beamlets whose weights (the fluence) the optimiser chooses. The dose in a pixel is the sum over beamlets of weight times a pixel-beamlet factor: the overlap of the pixel with the beamlet, widened by scatter, attenuated with depth. The objective is a sum of quadratic penalties over pixels: the target is penalised for being under the prescription or more than 5% over it; an organ is penalised only for dose above its limit; normal tissue is penalised above half the prescription. The weights say how much each term matters, so they set the trade-off. The optimiser is projected gradient descent: step down the gradient, set negative weights to zero (a beam cannot remove dose), and accept a step only if the objective falls. So the objective never rises.'), prose('Why the fluence is noisy: many different fluence patterns give almost the same dose, because the beams overlap and the dose blurs them. The optimiser is free to choose any of them, and the high-frequency parts of the pattern are cheap in dose and slow to settle, so they are left as noise. A penalty on the difference between neighbouring beamlets (the smoothing slider) removes the noise at a small cost in the objective. Smooth fluence is also easier to deliver with leaves. Turn smoothing to zero and run for a few hundred iterations to see it.')));
    box.appendChild(h('div', { class: 'split' }, left, right));
    const label = () => { const b = BL.$('mlc-run'); if (b) b.textContent = running ? 'Pause' : 'Run'; };
    function setProblem() {
      const wO = [pi.w1, pi.w2], limO = [pi.lim1 / 100, pi.lim2 / 100];
      st.P = M.makeProblem(st.pat, st.infl, { wO: wO, limO: limO, wN: pi.wN, lam: pi.lam * 0.002 });
      const x = st.opt ? st.opt.x : new Float64Array(st.infl.nc).fill(0.05);
      st.opt = M.optimiser(st.P, x); st.opt.iter = 0; draw();
      if (!running && !reduced()) { running = true; loop(); label(); }
      if (reduced()) { st.opt.step(Math.min(pi.iters, 150)); draw(); }
    }
    function rebuild(full) {
      const pat = M.makePatient(pi.scenario), infl = M.buildInfluence(pat, pi.nb, {});
      st = { pat: pat, infl: infl, opt: null }; if (full) { /* new fluence */ }
      setProblem();
    }
    function loop() {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        if (job) { jobStep(); }
        if (running && st.opt.iter < pi.iters) { st.opt.step(3); draw(); } else if (running) { running = false; label(); draw(); }
        if (running || job) loop();
      });
    }
    X.stop = () => { running = false; job = null; cancelAnimationFrame(raf); };
    function draw() {
      const o = st.opt, P = st.P, infl = st.infl, pat = st.pat, n = pat.n, Z = 8, W = n * Z, img = cv.getContext('2d').createImageData(W, W), data = img.data;
      const owner = new Int8Array(n * n).fill(-1); pat.structs.forEach((s, k) => { for (const p of s.idx) owner[p] = k; });
      const D = o.D, dimg = new Float64Array(n * n).fill(-1); infl.pix.forEach((p, q) => { dimg[p] = D[q]; });
      const edge = (px, py) => { const k = owner[py * n + px]; if (k < 0) return -1; const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]]; for (const d of nb) { const x = px + d[0], y = py + d[1]; if (x < 0 || y < 0 || x >= n || y >= n || owner[y * n + x] !== k) return k; } return -1; };
      const col = [[255, 255, 255], [255, 90, 200], [60, 220, 255]];
      cv.width = W; cv.height = W;
      for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
        const px = Math.floor(x / Z), py = n - 1 - Math.floor(y / Z), v = dimg[py * n + px]; let c = [12, 16, 24];
        if (v >= 0) c = cmap(v / 1.2);
        const e = edge(px, py), fx = x % Z, fy = y % Z; if (e >= 0 && (fx === 0 || fy === 0 || fx === Z - 1 || fy === Z - 1) ) { const cc = col[Math.min(2, e)]; if (e < 3) c = [cc[0], cc[1], cc[2]]; }
        const i = (y * W + x) * 4; data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2]; data[i + 3] = 255;
      }
      cv.getContext('2d').putImageData(img, 0, 0);
      const stt = M.planStats(P, D), tg = stt[0], oars = stt.filter(s => s.role === 'oar');
      BL.clear(ro);
      const items = [['Objective', o.f.toExponential(2), ''], ['Iterations', String(o.iter), ''], ['Target coverage, V95', pct(tg.v95, 1), '%'], ['Target dose, D95', pct(tg.d95, 0), '%'], ['Target homogeneity (CV)', pct(tg.cv, 1), '%']];
      oars.forEach((s, i) => { items.push(['Organ ' + (i + 1) + ' mean dose', pct(s.mean, 0), '%']); items.push(['Organ ' + (i + 1) + ' above limit', pct(s.vlim, 0), '%']); });
      items.push(['Fluence roughness', fmt.fix(M.roughness(o.x, infl.nk, infl.nb), 2), '']);
      ro.appendChild(readouts(items));
      const dm = 1.4, series = [{ name: 'Target', color: '--s1', pts: M.dvh(D, P.st[0].q, dm) }];
      let k = 1; for (let i = 1; i < P.st.length - 1; i++) series.push({ name: 'Organ ' + (k++), color: i === 1 ? '--s2' : '--s3', pts: M.dvh(D, P.st[i].q, dm) });
      series.push({ name: 'Normal tissue', color: '--s4', pts: M.dvh(D, P.st[P.st.length - 1].q, dm), dash: [4, 3] });
      chD.set({ x: { label: 'dose (fraction of prescription)', min: 0, max: dm }, y: { label: 'volume (%)', min: 0, max: 100 }, series: series, label: 'Dose-volume histograms' });
      const b = Math.min(infl.nb - 1, pi.beam), pts = []; for (let kk = 0; kk < infl.nk; kk++) pts.push([(kk - (infl.nk - 1) / 2) * infl.bw, o.x[b * infl.nk + kk]]);
      chP.set({ x: { label: 'position across the beam (cm), beam at ' + fmt.fix(infl.angles[b], 0) + ' degrees' }, y: { label: 'beamlet weight', min: 0 }, series: [{ name: 'Fluence', color: '--s1', pts: pts, type: 'step' }], label: 'Fluence profile of the chosen beam' });
      chO.set({ x: { label: 'iteration' }, y: { label: 'objective', log: true, decades: 4 }, series: [{ name: 'Objective', color: '--s1', pts: o.hist.map((v, i) => [i, Math.max(v, 1e-12)]) }], label: 'Objective value against iteration' });
      X.snap = { stats: stt, f: o.f };
    }
    // jobs run a little each frame so the page stays responsive
    function startJob(kind) {
      if (kind === 'trade') job = { kind: 'trade', ws: [0.03, 0.1, 0.3, 1, 3, 10, 30, 100], i: 0, pts: [], x: Float64Array.from(st.opt.x) };
      else { job = { kind: 'beams', nbs: [2, 3, 5, 7, 9], i: 0, rows: [] }; BL.clear(tab); }
      loop();
    }
    function jobStep() {
      if (job.kind === 'trade') {
        const w = job.ws[job.i++], P = M.makeProblem(st.pat, st.infl, { wO: [w, pi.w2], limO: [pi.lim1 / 100, pi.lim2 / 100], wN: pi.wN, lam: pi.lam * 0.002 }), o = M.optimiser(P, job.x);
        o.step(150); job.x = o.x; const s = M.planStats(P, o.D); job.pts.push([100 * s[1].mean, 100 * s[0].d95, w]);
        chT.set({ x: { label: 'organ 1 mean dose (% of prescription)' }, y: { label: 'target D95 (% of prescription)', min: 50, max: 105 }, series: [{ name: 'Weight sweep', color: '--s1', pts: job.pts.map(p => [p[0], p[1]]) }], label: 'Trade-off between target coverage and organ dose' });
        tradeNote.textContent = 'Organ 1 weight swept from 0.03 to 100 (' + job.i + ' of ' + job.ws.length + ' done, 150 iterations each, warm start). Points to the left spare the organ and lose coverage.';
        if (job.i >= job.ws.length) job = null;
      } else {
        const nb = job.nbs[job.i++], pat = st.pat, infl = M.buildInfluence(pat, nb, {}), P = M.makeProblem(pat, infl, { wO: [pi.w1, pi.w2], limO: [pi.lim1 / 100, pi.lim2 / 100], wN: pi.wN, lam: pi.lam * 0.002 }), o = M.optimise(P, new Float64Array(infl.nc).fill(0.05), 200), s = M.planStats(P, o.D);
        job.rows.push([String(nb), o.f.toExponential(2), pct(s[0].v95, 0), pct(s[0].cv, 1), pct(s[1].mean, 0), fmt.fix(M.roughness(o.x, infl.nk, nb), 2)]);
        BL.clear(tab); tab.appendChild(h('table', { class: 'tbl' }, h('thead', null, h('tr', null, ['Beams', 'Objective', 'Target V95 %', 'Target CV %', 'Organ 1 mean %', 'Roughness'].map(t => h('th', { class: 'n', text: t })))), h('tbody', null, job.rows.map(r => h('tr', null, r.map(c => h('td', { class: 'n', text: c })))))));
        if (job.i >= job.nbs.length) job = null;
      }
    }
    X.last = null; rebuild(true);
    if (!reduced()) { running = true; loop(); label(); }
    return null;
  }

  // ======================================================================================================
  // tab 5: arcs
  // ======================================================================================================
  function tabVmat(box, X) {
    const pv = S.vmat, left = h('div', { class: 'stack' }), right = h('div', { class: 'stack' }), bev = stageCanvas('mlc-vbev', 'Opening at the chosen control point'), ro = h('div', { id: 'mlc-vmat-readouts' }), tab = h('div', { class: 'scroll-x', id: 'mlc-cp-table' });
    left.appendChild(BL.card('Arc and machine limits', [
      slider('mlc-vmod', 'Modulation', 0, 1, 0.05, () => pv.mod, v => { pv.mod = v; save(); update(); }, '', 2),
      slider('mlc-vncp', 'Control points', 8, 48, 1, () => pv.ncp, v => { pv.ncp = v; save(); update(); }, '', 0),
      slider('mlc-vmu', 'Arc monitor units', 50, 600, 10, () => pv.MU, v => { pv.MU = v; save(); update(); }, 'MU', 0),
      slider('mlc-vgantry', 'Maximum gantry speed', 1, 8, 0.5, () => pv.gantryMax, v => { pv.gantryMax = v; save(); update(); }, 'deg/s', 1),
      slider('mlc-vdr', 'Maximum dose rate', 100, 1000, 50, () => S.mach.doseRate, v => { S.mach.doseRate = v; save(); update(); }, 'MU/min', 0),
      slider('mlc-vleaf', 'Maximum leaf speed', 0.2, 6, 0.1, () => S.mach.leafMax, v => { S.mach.leafMax = v; save(); update(); }, 'cm/s', 1),
      slider('mlc-vcp', 'Control point shown', 0, 47, 1, () => pv.cp, v => { pv.cp = v; save(); update(); }, '', 0)]));
    left.appendChild(BL.card('Opening at the chosen control point', bev));
    right.appendChild(ro);
    const chL = mkChart(X, right, { aspect: 0.55, maxH: 300 }), chA = mkChart(X, right, { aspect: 0.5, maxH: 260 });
    right.appendChild(BL.card('Control points', tab));
    right.appendChild(h('div', { class: 'card pad stack' }, h('h3', { text: 'Limits, time and complexity' }),
      prose('An arc is a list of control points. Each has a gantry angle, the monitor units delivered so far, and a leaf position for every leaf. Between two control points everything changes at a steady rate, and the machine takes the longest of three times: the gantry needs the angle change divided by its top speed; the dose rate needs the monitor units divided by its top rate; the leaves need the largest leaf move divided by their top speed. The slowest of the three sets that interval, and the chart shows how close each limit is, as a percentage of its maximum. A plan that asks for many MU per degree is held by the dose rate; one whose leaves move a long way between control points is held by the leaf speed; otherwise the gantry speed sets the arc time.'),
      prose('Modulation complexity index (defined here, not a published score): for each opening, the shape term is perimeter squared divided by 4 pi times the area, which is 1 for a circle and larger for narrow or ragged openings; it is averaged over control points weighted by the MU of each. The motion term is the mean over control points of the largest leaf move to the next control point, divided by the mean width of the open leaf pairs. The index is shape x (1 + motion). A larger value means smaller, more ragged openings and bigger leaf moves, which are harder to deliver and to calculate accurately. Other published definitions exist (see the reading list).')));
    box.appendChild(h('div', { class: 'split' }, left, right));
    function update() {
      const D = derived(), cps = M.makeArc({ ncp: pv.ncp, mod: pv.mod, MU: pv.MU, leafW: S.geo.leafW, rows: NR }), mach = { gantryMax: pv.gantryMax, doseRateMax: S.mach.doseRate, leafMax: S.mach.leafMax };
      const del = M.arcDelivery(cps, mach), cx = M.complexity(cps, S.geo.leafW); X.last = { cps: cps, del: del, cx: cx };
      const ci = Math.min(cps.length - 1, pv.cp), cn = del.count, slow = del.time / del.idealTime - 1;
      if (S.mach.doseRate < DEFAULT.mach.doseRate || pv.MU > DEFAULT.vmat.MU) W3.step('mlc-arc-limit', 0);     // the trainee lowered the dose rate or raised the MU
      if (cn.doserate > cn.gantry && cn.doserate > cn.leaf) { W3.step('mlc-arc-limit', 1); W3.done('mlc-arc-limit', { stars: 1 + (slow > 0.1 ? 1 : 0) + (slow > 0.5 ? 1 : 0), value: 100 * slow, unit: '%' }); } else W3.prog('mlc-arc-limit', Math.min(0.9, cn.doserate / Math.max(1, cn.gantry + cn.leaf + cn.doserate)));
      drawBEV(bev, cps[ci].a, cps[ci].b, { leafW: S.geo.leafW, jaw: S.mach.jaw });
      BL.clear(ro); ro.appendChild(readouts([['Arc delivery time', fmt.fix(del.time, 1), 's'], ['Gantry limit alone', fmt.fix(del.idealTime, 1), 's'], ['Slowed by the limits', pct(del.time / del.idealTime - 1, 0), '%'], ['Intervals set by: gantry', String(del.count.gantry), ''], ['dose rate', String(del.count.doserate), ''], ['leaves', String(del.count.leaf), ''], ['Shape term', fmt.fix(cx.shape, 2), ''], ['Motion term', fmt.fix(cx.motion, 2), ''], ['Complexity index', fmt.fix(cx.mci, 2), '']]));
      const a = [], b = [], c = [];
      del.rows.forEach(r => { const ang = cps[r.i].ang; a.push([ang, 100 * r.gantry / mach.gantryMax]); b.push([ang, 100 * r.doseRate / mach.doseRateMax]); c.push([ang, 100 * r.leaf / mach.leafMax]); });
      chL.set({ x: { label: 'gantry angle (degrees)' }, y: { label: 'percent of each limit', min: 0, max: 105 }, series: [{ name: 'Gantry speed', color: '--s1', pts: a }, { name: 'Dose rate', color: '--s2', pts: b }, { name: 'Leaf speed', color: '--s3', pts: c }], label: 'Gantry speed, dose rate and leaf speed as percent of their limits' });
      chA.set({ x: { label: 'gantry angle (degrees)' }, y: { label: 'opening area (cm²)', min: 0 }, series: [{ name: 'Area', color: '--s4', pts: cps.map(cp => [cp.ang, M.apertureShape(cp.a, cp.b, S.geo.leafW).area]) }], label: 'Opening area against gantry angle' });
      BL.clear(tab);
      tab.appendChild(h('table', { class: 'tbl' }, h('thead', null, h('tr', null, ['CP', 'Angle (deg)', 'MU so far', 'Area (cm²)', 'Perimeter (cm)', 'Leaf move (cm)', 'Time (s)', 'Held by'].map(t => h('th', { class: 'n', text: t })))),
        h('tbody', null, cps.map((cp, i) => { const sh = M.apertureShape(cp.a, cp.b, S.geo.leafW), r = del.rows[i]; return h('tr', null, [String(i), fmt.fix(cp.ang, 1), fmt.fix(cp.mu, 1), fmt.fix(sh.area, 1), fmt.fix(sh.perim, 1), r ? fmt.fix(r.trav, 2) : '–', r ? fmt.fix(r.t, 2) : '–', r ? { gantry: 'gantry', doserate: 'dose rate', leaf: 'leaves' }[r.limit] : '–'].map(t => h('td', { class: 'n', text: t }))); }))));
    }
    update();
    return null;
  }

  // ======================================================================================================
  // tab 6: verification
  // ======================================================================================================
  const CRIT = { '3-3': [3, 0.3, '3% / 3 mm'], '2-2': [2, 0.2, '2% / 2 mm'], '1-1': [1, 0.1, '1% / 1 mm'] };
  function tabVerify(box, X) {
    const pv = S.ver, left = h('div', { class: 'stack' }), right = h('div', { class: 'stack' });
    const cR = stageCanvas('mlc-img-ref', 'Planned fluence'), cM = stageCanvas('mlc-img-meas', 'Measured fluence'), cG = stageCanvas('mlc-img-gamma', 'Gamma map');
    const ro = h('div', { id: 'mlc-ver-readouts' }), res = h('div', { id: 'mlc-ver-result' });
    left.appendChild(BL.field('Injected error', SEG('mlc-err', [['none', 'None'], ['bank', 'Bank offset'], ['stuck', 'Stuck leaf'], ['trans', 'Transmission']], pv.err, v => { pv.err = v; save(); X.rebuild(); })));
    const ctl = [];
    if (pv.err === 'bank') ctl.push(slider('mlc-errsize', 'Bank B offset', -0.5, 0.5, 0.05, () => pv.size, v => { pv.size = v; save(); update(); }, 'cm', 2));
    if (pv.err === 'stuck') { ctl.push(slider('mlc-errrow', 'Row with the stuck leaf', 0, NR - 1, 1, () => pv.row, v => { pv.row = v; save(); update(); }, '', 0)); ctl.push(BL.field('Which bank', SEG('mlc-errbank', [['A', 'Bank A'], ['B', 'Bank B']], pv.bank, v => { pv.bank = v; save(); X.rebuild(); }))); ctl.push(slider('mlc-errfrac', 'Sticks after this fraction of the MU', 0, 1, 0.05, () => (pv.frac !== undefined ? pv.frac : 0.3), v => { pv.frac = v; save(); update(); }, '', 2)); }
    if (pv.err === 'trans') ctl.push(slider('mlc-errtrans', 'Transmission, times the nominal', 1, 8, 0.5, () => (pv.tmul || 4), v => { pv.tmul = v; save(); update(); }, '×', 1));
    left.appendChild(BL.card('The error', ctl.length ? ctl : [h('p', { class: 'small dim', text: 'No error is injected: the two fluences are the same and every point passes.' })]));
    left.appendChild(BL.card('Gamma criteria', [SEG('mlc-crit', Object.keys(CRIT).map(k => [k, CRIT[k][2]]), pv.crit, v => { pv.crit = v; save(); update(); }), check('mlc-global', 'Global normalisation (otherwise local)', () => pv.global, v => { pv.global = v; save(); update(); }), slider('mlc-thr', 'Threshold: ignore points below', 0, 30, 1, () => pv.thr, v => { pv.thr = v; save(); update(); }, '% of the maximum', 0)]));
    left.appendChild(h('p', { class: 'small dim', text: 'The plan is the sliding-window delivery from the sequencing tab (its pattern, leaf model and corrections). The "measured" fluence is the same delivery with the error.' }));
    const pcVer = W3.predict({ id: 'mlc-pred-ver', prompt: 'For the error injected now, what share of points will pass at 3 % / 3 mm?', unit: '%', tolerance: 5, format: v => fmt.fix(v, 1) },
      () => (X.last && X.last.out ? 100 * X.last.out['3-3'].pass : NaN), (v, a) => { W3.pred.ver = { v: v, a: a }; W3.step('mlc-catch-stuck', 0); verCheck(); });
    right.appendChild(ro); right.appendChild(res); if (pcVer) right.appendChild(pcVer);
    function verCheck() {
      const o = X.last && X.last.out; if (!o || pv.err !== 'stuck') return;
      W3.step('mlc-catch-stuck', 1);
      if (o[pv.crit].pass < 0.95) { const pr = W3.pred.ver; W3.step('mlc-catch-stuck', 2); W3.done('mlc-catch-stuck', { stars: 1 + (pr && Math.abs(pr.v - pr.a) <= 5 ? 1 : 0) + (o['3-3'].pass >= 0.95 ? 1 : 0), value: 100 * o[pv.crit].pass, unit: '%' }); }
    }
    right.appendChild(h('div', { class: 'grid tight' }, BL.card('Planned', cR), BL.card('Measured', cM), BL.card('Gamma (red: above 1)', cG)));
    const chD = mkChart(X, right, { aspect: 0.5, maxH: 260 }), tab = h('div', { class: 'scroll-x', id: 'mlc-ver-table' });
    right.appendChild(BL.card('Which criteria find it', tab));
    right.appendChild(h('div', { class: 'card pad stack' }, h('h3', { text: 'How gamma works' }), prose('For every point of the planned fluence, gamma is the smallest value, over all points of the measured fluence within reach, of the square root of (distance / distance-to-agreement)² + (dose difference / dose tolerance)². A point passes when gamma is 1 or less: some measured point is close enough in space and dose. A bank offset moves every edge, so it is found by tight distance criteria; a stuck leaf is a large error confined to one row, which a 3 mm distance tolerance can hide when the neighbouring rows are similar (compare the criteria in the table); a transmission error is a small error over a large area, so it is found by a tight dose tolerance. A loose criterion hides errors that a tight one finds, and a tight one on a noisy measurement fails good plans. Local protocols set the criteria and the action level; TG-218 gives the usual practice for IMRT measurement-based QA. The 2D image here has no measurement noise, which a real detector array does.')));
    box.appendChild(h('div', { class: 'split' }, left, right));
    function errOf() {
      if (pv.err === 'bank') return { bankOff: pv.size };
      if (pv.err === 'stuck') return { stuck: { row: pv.row, bank: pv.bank, frac: pv.frac !== undefined ? pv.frac : 0.3 } };
      if (pv.err === 'trans') return { tScale: pv.tmul || 4 };
      return {};
    }
    function update() {
      const D = derived(), G = D.G, base = Object.assign({}, S.seq, { mode: 'sliding', gapErr: 0, tScale: 1 }), ref = computeSeq(D, base), meas = computeSeq(D, base, errOf());
      let mx = 0; for (const v of ref.F) if (v > mx) mx = v;
      heat(cR, ref.F, G.nx, G.ny, mx, 3); heat(cM, meas.F, G.nx, G.ny, mx, 3);
      const out = {};
      for (const k of Object.keys(CRIT)) out[k] = M.gamma2D(ref.F, meas.F, G, { dta: CRIT[k][1], dpct: CRIT[k][0], global: pv.global, threshold: pv.thr / 100 });
      const g = out[pv.crit];
      drawImage(cG, g.gam, G.nx, G.ny, v => (isNaN(v) ? [12, 16, 24] : v <= 1 ? [20 + 150 * v, 60 + 120 * v, 70 + 110 * v] : [255, 70, 60]), 3);
      const pass = g.pass, ok = pass >= 0.95;
      BL.clear(res); res.appendChild(h('div', { class: 'row' }, h('span', { class: 'chip ' + (ok ? 'good' : 'bad'), id: 'mlc-ver-chip', text: (ok ? 'Pass: ' : 'Fail: ') + pct(pass, 1) + '% of points below 1' }), h('span', { class: 'small dim', text: 'Action level used here: 95% (typical; your local protocol sets the real one).' })));
      BL.clear(ro); ro.appendChild(readouts([['Points compared', String(g.n), ''], ['Pass rate', pct(pass, 1), '%'], ['Largest gamma', M.gammaText(g.max, g.cap), ''], ['Largest dose difference', fmt.fix(maxDiff(ref.F, meas.F), 2), 'MU']]));
      const row = Math.min(NR - 1, S.seq.row), iy = Math.floor((row + 0.5) * G.sub), a = [], b = [], dd = [];
      for (let i = 0; i < G.nx; i++) { const x = G.x0 + (i + 0.5) * G.dx; a.push([x, ref.F[iy * G.nx + i]]); b.push([x, meas.F[iy * G.nx + i]]); dd.push([x, meas.F[iy * G.nx + i] - ref.F[iy * G.nx + i]]); }
      chD.set({ x: { label: 'x (cm), row ' + row }, y: { label: 'fluence (MU)' }, series: [{ name: 'Planned', color: '--s1', pts: a }, { name: 'Measured', color: '--s2', pts: b }, { name: 'Difference', color: '--s3', pts: dd, dash: [4, 3] }], label: 'Planned and measured fluence along one row' });
      BL.clear(tab); tab.appendChild(h('table', { class: 'tbl' }, h('thead', null, h('tr', null, ['Criterion', 'Pass rate (%)', 'Result'].map(t => h('th', { text: t })))), h('tbody', null, Object.keys(CRIT).map(k => h('tr', null, h('td', { text: CRIT[k][2] }), h('td', { class: 'n', text: pct(out[k].pass, 1) }), h('td', null, h('span', { class: 'chip ' + (out[k].pass >= 0.95 ? 'good' : 'bad'), text: out[k].pass >= 0.95 ? 'pass' : 'fail' })))))));
      X.last = { out: out }; verCheck();
    }
    const maxDiff = (a, b) => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; };
    update();
    return null;
  }

  // ======================================================================================================
  // named machines: the published MLC parameters of a machine, loaded into the leaf settings
  // ======================================================================================================
  function machineItems() {
    const out = [{ group: 'Generic', items: [['generic', 'Generic teaching MLC (this page’s defaults)']] }], ms = (BL.machines && BL.machines.list && BL.machines.list()) || [];
    for (const v of ['Varian', 'Elekta']) {
      const items = [];
      for (const m of ms) if (m.vendor === v && m.mlc) { items.push([m.id, m.model + ': ' + m.mlc.model]); if (m.mlc.alternative) items.push([m.id + '~alt', m.model + ': ' + m.mlc.alternative.model]); }
      if (items.length) out.push({ group: v, items: items });
    }
    return out;
  }
  const isNum = v => typeof v === 'number' && isFinite(v);
  // applies a record to the leaf settings; returns what was set and what the record does not give
  function applyMachine(id) {
    const r = { id: id, set: [], missing: [], notes: [], refs: [], model: '' };
    if (!id || id === 'generic') { S.geo = Object.assign({}, DEFAULT.geo); S.mach.leafMax = DEFAULT.mach.leafMax; S.mach.interdig = DEFAULT.mach.interdig; S.machine = 'generic'; r.model = 'Generic teaching MLC'; r.notes.push('The page’s own typical values.'); return r; }
    const parts = id.split('~'), m = BL.machines && BL.machines.get(parts[0]), rec = m && m.mlc && (parts[1] === 'alt' ? m.mlc.alternative : m.mlc);
    if (!rec) { r.notes.push('This machine has no MLC record.'); return r; }
    S.machine = id; r.model = m.vendor + ' ' + m.model + ', ' + rec.model; r.refs = (rec.source || []).slice();
    const widths = [0.25, 0.5, 1];
    if (isNum(rec.widthAtIso)) { const w = widths.reduce((a, b) => (Math.abs(b - rec.widthAtIso) < Math.abs(a - rec.widthAtIso) ? b : a)); S.geo.leafW = w; r.set.push('leaf width ' + fmt.fix(rec.widthAtIso * 10, 2) + ' mm' + (Math.abs(w - rec.widthAtIso) > 1e-9 ? ' (the page offers 2.5, 5 and 10 mm; ' + fmt.fix(w * 10, 1) + ' mm is used)' : '')); } else r.missing.push('leaf width');
    if (isNum(rec.endRadius)) { S.geo.R = clamp(rec.endRadius, 3, 40); r.set.push('leaf end radius ' + fmt.fix(rec.endRadius, 1) + ' cm'); } else r.missing.push('leaf end radius');
    if (isNum(rec.transmission)) { S.geo.tIntra = clamp(rec.transmission, 0.3, 4); r.set.push('transmission ' + fmt.fix(rec.transmission, 2) + ' %'); } else r.missing.push('transmission');
    if (isNum(rec.thickness) && rec.thicknessUnit === 'cm') { S.geo.T = clamp(rec.thickness, 4, 9); r.set.push('leaf height ' + fmt.fix(rec.thickness, 2) + ' cm'); }
    if (isNum(rec.maxSpeed)) { S.mach.leafMax = clamp(rec.maxSpeed, 1, 6); r.set.push('leaf speed ' + fmt.fix(rec.maxSpeed, 1) + ' cm/s'); } else r.missing.push('maximum leaf speed');
    if (typeof rec.interdigitation === 'boolean') { S.mach.interdig = rec.interdigitation; r.set.push('interdigitation ' + (rec.interdigitation ? 'allowed' : 'not allowed')); }
    if (isNum(rec.dlg)) r.notes.push('Recorded dosimetric leaf gap: ' + fmt.fix(rec.dlg, 2) + ' mm. This page works its own DLG out from the leaf end (see the collimator page), so the recorded value is for comparison and is not set.');
    if (rec.dlgNote) r.notes.push(rec.dlgNote);
    return r;
  }
  function machineGroup(X) {
    const sel = BL.ui.select({ id: 'mlc-machine', label: 'Machine (published MLC data)', items: machineItems(), value: S.machine || 'generic' });
    const note = h('div', { id: 'mlc-machine-note', class: 'small stack' });
    const show = r => {
      BL.clear(note);
      if (!r) return;
      note.appendChild(h('p', null, h('b', { text: r.model + '. ' }), r.set.length ? 'Loaded: ' + r.set.join('; ') + '.' : ''));
      if (r.missing.length) note.appendChild(h('p', { class: 'dim', text: 'Not published for this machine, left as it was: ' + r.missing.join(', ') + '.' }));
      for (const t of r.notes) note.appendChild(h('p', { class: 'dim', text: t }));
      const cites = r.refs.map(k => (BL.REFS && BL.REFS[k] ? BL.REFS[k].cite : null)).filter(Boolean);
      if (cites.length) note.appendChild(BL.ui.disclosure('Sources', h('ul', null, cites.map(c => h('li', { class: 'small', text: c })))));
    };
    const load = BL.ui.button({ id: 'mlc-machine-load', label: 'Load its MLC parameters', icon: 'download', kind: 'primary', size: 'small', onClick: () => { const r = applyMachine(sel.value); save(); show(r); if (cur) cur.rebuild(); } });
    return BL.ui.group('Machine', [sel, load, note, BL.ui.notice({ id: 'mlc-machine-notice' })], { id: 'mlc-machine-group' });
  }

  // ======================================================================================================
  // your own data: two dose planes, and a measured fluence against the calculated one
  // ======================================================================================================
  const OWNKEY = { a: 'mlc-own-plane-a', b: 'mlc-own-plane-b', f: 'mlc-own-fluence' };
  const OWNUI = { keep: false };
  const recall = k => { try { return BL.importer.recall(OWNKEY[k]); } catch (e) { return null; } };
  function keepOn(k, res) { try { BL.importer.remember(OWNKEY[k], res, OWNUI.keep); } catch (e) { /* the page still works without storage */ } }
  function clearOwn() { for (const k of Object.keys(OWNKEY)) { try { BL.importer.forget(OWNKEY[k]); } catch (e) { /* nothing kept */ } } }
  const infoOf = r => (r ? r.name + ': ' + (r.nx || r.width) + ' × ' + (r.ny || r.height) + ' points' + (r.spacing && r.spacing[0] ? ', ' + fmt.sig(r.spacing[0], 3) + ' mm' : ', spacing not given (1 mm assumed)') + (r.nz > 1 ? ', slice ' + (Math.floor(r.nz / 2) + 1) + ' of ' + r.nz : '') : 'nothing loaded');

  // the maps: one dark stage each, with the colour bar and, when asked, a line at one level
  function mapStage(id, label, X) {
    const cv = h('canvas', { id: id, role: 'img', 'aria-label': label, tabindex: '0' }), box = { grid: null, map: 'dose', lo: 0, hi: 1, unit: '', iso: null, aspect: 0.5, label: label };
    const st = BL.ui.stage(cv, { height: w => w * box.aspect, minH: 110, maxH: 340, zoom: false, pad: 4,
      draw(c, s) {
        if (!box.grid) { s.text('Nothing to show yet', s.w / 2, s.h / 2, { align: 'center', size: 12 }); return; }
        const map = BL.ui.colormap(box.map);
        s.image(box.grid, map, { min: box.lo, max: box.hi, smooth: false });
        if (box.iso) s.isolines(box.grid, box.iso, { color: () => '#ffffff', width: 1.5 });
        s.scaleBar({ x: 14, y: 20, maxPx: 90 });
        s.colorBar(map, { x: 14, y: s.h - 24, w: Math.min(170, s.w - 28), h: 9, vertical: false, min: box.lo, max: box.hi, label: box.unit, ticks: [box.lo, (box.lo + box.hi) / 2, box.hi] });
      } });
    X.stages.push(st);
    return { cv: cv, box: box, st: st, set(grid, o) { Object.assign(box, o || {}, { grid: grid }); if (grid) { box.aspect = clamp((grid.ny * grid.dy) / (grid.nx * grid.dx), 0.15, 1.2); st.setWorld({ x0: grid.x0 - grid.dx / 2, x1: grid.x0 + (grid.nx - 0.5) * grid.dx, y0: grid.y0 - grid.dy / 2, y1: grid.y0 + (grid.ny - 0.5) * grid.dy }); } else st.redraw(); cv.setAttribute('aria-label', label + (grid ? ': ' + fmt.sig(box.lo, 3) + ' to ' + fmt.sig(box.hi, 3) + ' ' + box.unit : ': no data')); } };
  }
  const gridOf = (P, v) => ({ nx: P.nx, ny: P.ny, dx: P.dx, dy: P.dy, x0: P.x0, y0: P.y0, v: v });

  // the analysis half, shared by both pages. cfg: { id, state, unit, names: [reference, evaluated], data() -> { ref: plane, evl: Float64Array, notes: [strings] } | null }
  function compareBody(X, cfg, host) {
    const P = cfg.state, id = cfg.id;
    const tiles = BL.ui.tiles([
      BL.ui.tile({ id: id + '-pass', label: 'Gamma pass rate', unit: '%', help: 'The share of evaluated points with gamma of 1 or less. Compared here with ' + M.TEACH.pass + ' %, a teaching value; your local protocol sets the real action level.' }),
      BL.ui.tile({ id: id + '-n', label: 'Points evaluated' }), BL.ui.tile({ id: id + '-gmax', label: 'Largest gamma' }),
      BL.ui.tile({ id: id + '-dmax', label: 'Largest difference', unit: cfg.unit }), BL.ui.tile({ id: id + '-dmean', label: 'Mean difference', unit: cfg.unit })], { dense: true });
    const empty = h('div', { id: id + '-empty' }), assume = h('div', { id: id + '-assume' }), tabBox = h('div', { id: id + '-table' }), chip = h('div', { id: id + '-result' });
    const mR = mapStage(id + '-img-ref', cfg.names[0], X), mE = mapStage(id + '-img-evl', cfg.names[1], X), mD = mapStage(id + '-img-diff', 'Difference: ' + cfg.names[1] + ' minus ' + cfg.names[0], X), mG = mapStage(id + '-img-gamma', 'Gamma map', X);
    const mapCard = (t, m) => BL.ui.panel(t, m.cv, {});
    const ctl = [
      BL.ui.slider({ id: id + '-dd', label: 'Dose criterion', min: 0.5, max: 10, step: 0.5, value: P.dd, unit: '%', onChange: v => { P.dd = v; save(); update(); } }),
      BL.ui.slider({ id: id + '-dta', label: 'Distance criterion', min: 0.5, max: 10, step: 0.5, value: P.dta, unit: 'mm', onChange: v => { P.dta = v; save(); update(); } }),
      BL.ui.slider({ id: id + '-thr', label: 'Threshold: ignore points below', min: 0, max: 50, step: 1, value: P.thr, unit: '% of the maximum', decimals: 0, onChange: v => { P.thr = v; save(); update(); } }),
      BL.ui.toggle({ id: id + '-global', label: 'Global normalisation (otherwise local)', value: P.global, onChange: v => { P.global = !!v; save(); update(); } }),
      BL.ui.button({ id: id + '-teach', label: 'Set the teaching criteria (' + M.TEACH.dd + ' % / ' + M.TEACH.dta + ' mm, ' + M.TEACH.thr + ' % threshold)', size: 'small', kind: 'quiet', onClick: () => { Object.assign(P, { dd: M.TEACH.dd, dta: M.TEACH.dta, thr: M.TEACH.thr, global: true }); save(); X.rebuild(); } })];
    const chBox = h('div'), chA = mkChart(X, chBox, { aspect: 0.45, maxH: 280 });
    let rowSlider = null;
    function lines() { return cfg.data(); }
    function update() {
      const d = lines();
      BL.clear(empty); BL.clear(assume); BL.clear(tabBox); BL.clear(chip);
      if (!d) {
        for (const t of [['pass', ''], ['n', ''], ['gmax', ''], ['dmax', ''], ['dmean', '']]) BL.$(id + '-' + t[0]).update({ value: null, state: '' });
        empty.appendChild(BL.ui.callout('note', cfg.emptyText, { id: id + '-emptynote' }));
        for (const m of [mR, mE, mD, mG]) m.set(null);
        chA.set({ x: { label: 'x (cm)' }, y: { label: cfg.unit }, series: [], empty: 'Load data, or use the sample, to see a profile.' });
        X.last = { cmp: null }; return;
      }
      const r = M.comparePlanes(d.ref, d.evl, { dd: P.dd, dta: P.dta, thr: P.thr, global: P.global });
      const ok = r.ok, st = ok ? 'good' : 'bad';
      BL.$(id + '-pass').update({ value: fmt.fix(100 * r.pass, 1), state: st, stateLabel: ok ? 'Pass' : 'Fail', sub: 'against ' + M.TEACH.pass + ' % (teaching tolerance)' });
      BL.$(id + '-n').update({ value: String(r.n) }); BL.$(id + '-gmax').update({ value: M.gammaText(r.max, r.cap) });
      BL.$(id + '-dmax').update({ value: fmt.sig(r.maxDiff, 3) }); BL.$(id + '-dmean').update({ value: fmt.sig(r.meanDiff, 3) });
      chip.appendChild(h('span', { class: 'chip ' + st, id: id + '-chip', text: (ok ? 'Pass: ' : 'Fail: ') + fmt.fix(100 * r.pass, 1) + ' % of points with gamma of 1 or less, at ' + P.dd + ' % / ' + P.dta + ' mm (' + (P.global ? 'global' : 'local') + ') against the teaching tolerance of ' + M.TEACH.pass + ' %' }));
      const ref = d.ref, v = ref.v, mx = r.refMax || 1, dm = Math.max(1e-12, r.maxDiff);
      mR.set(gridOf(ref, v), { map: 'dose', lo: 0, hi: mx, unit: cfg.unit, iso: [0.5 * mx] }); mE.set(gridOf(ref, d.evl), { map: 'dose', lo: 0, hi: mx, unit: cfg.unit, iso: [0.5 * mx] });
      mD.set(gridOf(ref, r.diff), { map: 'diff', lo: -dm, hi: dm, unit: cfg.unit + ', difference' }); mG.set(gridOf(ref, r.gam), { map: 'dose', lo: 0, hi: 2, unit: 'gamma (white line: 1)', iso: [1] });
      const row = clamp(P.row >= 0 ? P.row : Math.floor(ref.ny / 2), 0, ref.ny - 1), a = [], b = [], dd = [];
      for (let i = 0; i < ref.nx; i++) { const x = ref.x0 + i * ref.dx; a.push([x, v[row * ref.nx + i]]); b.push([x, d.evl[row * ref.nx + i]]); dd.push([x, r.diff[row * ref.nx + i]]); }
      chA.set({ x: { label: 'x', unit: 'cm' }, y: { label: cfg.what, unit: cfg.unit }, series: [{ name: cfg.names[0], color: '--s1', pts: a }, { name: cfg.names[1], color: '--s1', pts: b, dash: [5, 3] }, { name: 'Difference', color: '--s3', pts: dd, dash: [2, 3] }], label: 'Profile along row ' + row + ': ' + cfg.names[0] + ' solid, ' + cfg.names[1] + ' dashed' });
      if (rowSlider) rowSlider.setDisabled(false);
      const crits = [[3, 3], [3, 2], [2, 2], [1, 1]], rows = [], big = ref.nx * ref.ny > 40000;
      for (const c of crits) { const q = (c[0] === P.dd && c[1] === P.dta) ? r : (big ? null : M.comparePlanes(d.ref, d.evl, { dd: c[0], dta: c[1], thr: P.thr, global: P.global })); rows.push([c[0] + ' % / ' + c[1] + ' mm', q ? fmt.fix(100 * q.pass, 1) : '–', q ? (q.ok ? 'pass' : 'fail') : 'not run (large grid)']); }
      tabBox.appendChild(BL.ui.table({ id: id + '-crit', columns: [{ key: 'c', label: 'Criterion' }, { key: 'p', label: 'Pass rate (%)', num: true }, { key: 'r', label: 'Against ' + M.TEACH.pass + ' %' }], rows: rows }));
      assume.appendChild(BL.ui.callout('note', h('div', { class: 'stack' }, d.notes.map(t => h('p', { class: 'small', text: t }))), { title: 'What this analysis assumes' }));
      X.last = { cmp: r, ref: ref, evl: d.evl, notes: d.notes };
    }
    rowSlider = BL.ui.number({ id: id + '-row', label: 'Row for the profile', min: 0, max: 2000, step: 1, value: P.row >= 0 ? P.row : 0, empty: false, onChange: v => { P.row = v; save(); update(); } });
    host.appendChild(chip); host.appendChild(tiles); host.appendChild(empty);
    host.appendChild(h('div', { class: 'grid tight' }, mapCard(cfg.names[0], mR), mapCard(cfg.names[1], mE), mapCard('Difference', mD), mapCard('Gamma', mG)));
    host.appendChild(BL.ui.panel('Profile', [chBox, rowSlider], { id: id + '-profile' }));
    host.appendChild(BL.ui.panel('Which criteria pass', tabBox, {}));
    host.appendChild(assume);
    X.stop = () => { for (const s of X.stages) { try { s.destroy(); } catch (e) { /* gone */ } } X.stages = []; };
    return { controls: ctl, update: update };
  }

  function dataPanel(X, slots, extra) {
    const keepTg = BL.ui.toggle({ id: 'mlc-own-keep', label: 'Keep my data on this device', value: OWNUI.keep, help: 'Off: the data stays in this browser tab until you leave or reload. On: a copy is kept in this browser (not uploaded anywhere) so you can come back to it.', onChange: v => { OWNUI.keep = !!v; for (const k of Object.keys(OWNKEY)) { const r = recall(k); if (r) keepOn(k, r); } } });
    const clear = BL.ui.button({ id: 'mlc-own-clear', label: 'Clear my data', icon: 'close', kind: 'quiet', size: 'small', onClick: () => { clearOwn(); BL.toast('Your data was cleared.'); X.rebuild(); } });
    return BL.ui.group('Your data', [].concat(slots, extra || [], [keepTg, clear, BL.importer.privacyNote()]));
  }

  // ---- two dose planes ----
  function tabOwnGamma(box, X) {
    X.stages = []; const P = S.own, A = recall('a'), B = recall('b');
    const slot = (k, label) => {
      const r = recall(k);
      return h('div', { class: 'stack' }, BL.ui.button({ id: 'mlc-own-load-' + k, label: (r ? 'Replace ' : 'Load ') + label, icon: 'plus', size: 'small', kind: r ? 'quiet' : 'primary', onClick: () => BL.importer.open({ accept: ['dose', 'table'], title: 'Load ' + label,
        help: 'A DICOM RT Dose file or a table of one plane of dose in gray (a matrix, or x, y, dose columns). A three-dimensional file uses its middle slice.', sample: () => M.samplePlanes()[k],
        onData: res => { let q = res; if (q.kind === 'table') { try { q = BL.importer.gridFromTable(q, 'dose'); } catch (e) { BL.toast('That table could not be read as a plane.'); return; } } keepOn(k, q); X.rebuild(); } }) }),
      h('p', { class: 'small dim', id: 'mlc-own-info-' + k, text: infoOf(r) }));
    };
    const both = BL.ui.button({ id: 'mlc-own-sample', label: 'Use both samples', size: 'small', onClick: () => { const s = M.samplePlanes(); keepOn('a', s.a); keepOn('b', s.b); X.rebuild(); } });
    const host = h('div', { class: 'stack' });
    const data = () => {
      const a = recall('a'), b = recall('b'); if (!a || !b) return null;
      const pa = M.planeFromResult(a), pb = M.planeFromResult(b); if (!pa || !pb) return null;
      const rs = M.resamplePlane(pb, pa), notes = ['Both planes are read as absorbed dose in gray (DICOM RT Dose is in gray; a table is taken as gray as it stands, so convert centigray first).',
        rs.same ? 'The two planes share one grid, so nothing was interpolated.' : 'The grids differ: plane B was interpolated (bilinear) onto the grid of plane A by position' + (pa.spacingGiven && pb.spacingGiven ? '' : ', and a table without spacing is taken as 1 mm per point starting at 0') + (rs.outside ? '; ' + rs.outside + ' points of A lie outside B and count as zero dose' : '') + '.',
        (P.global ? 'Global: the dose tolerance is ' + P.dd + ' % of the maximum of plane A' : 'Local: the dose tolerance is ' + P.dd + ' % of plane A at each point') + '; points of A below ' + P.thr + ' % of its maximum are not evaluated. The search for the best match runs out to twice the distance criterion.',
        (pa.nz > 1 || pb.nz > 1) ? 'A three-dimensional file is compared on its middle slice only.' : 'Plane A is the reference; plane B is the evaluated plane.'];
      return { ref: pa, evl: rs.v, notes: notes };
    };
    const cb = compareBody(X, { id: 'mlc-own', state: P, unit: 'Gy', what: 'dose', names: ['Plane A', 'Plane B'], emptyText: 'Load two dose planes (DICOM RT Dose or tables), or press "Use both samples" to see the analysis on synthetic planes. Nothing leaves this browser.', data: data }, host);
    const rail = h('div', { class: 'stack' }, dataPanel(X, [slot('a', 'plane A (reference)'), slot('b', 'plane B (evaluated)'), both]), BL.ui.group('Gamma criteria', cb.controls));
    box.appendChild(h('div', { class: 'split wide-side' }, host, rail));
    cb.update();
  }

  // ---- a measured fluence against the calculated one ----
  function tabOwnFluence(box, X) {
    X.stages = []; const P = S.fl;
    const D = derived(), cal = computeSeq(D, S.seq), G = D.G, calcPlane = { nx: G.nx, ny: G.ny, dx: G.dx, dy: G.dy, x0: G.x0 + G.dx / 2, y0: G.dy / 2, v: Float64Array.from(cal.F) };
    const r = recall('f'), host = h('div', { class: 'stack' });
    const load = BL.ui.button({ id: 'mlc-own-load-f', label: (r ? 'Replace the ' : 'Load a ') + 'measured fluence', icon: 'plus', size: 'small', kind: r ? 'quiet' : 'primary', onClick: () => BL.importer.open({ accept: ['image', 'table'], title: 'Load a measured fluence',
      help: 'An image (DICOM RT Image or EPID image, TIFF, PNG) or a table of one 2D map. Set the pixel size below if the file does not give it.', sample: () => M.sampleMeasured(cal.F, G),
      onData: res => { let q = res; if (q.kind === 'table') { try { q = BL.importer.gridFromTable(q, 'image'); } catch (e) { BL.toast('That table could not be read as an image.'); return; } } keepOn('f', q); X.rebuild(); } }) });
    const data = () => {
      const m = recall('f'); if (!m) return null;
      const pm = M.planeFromResult(m, { pixel: P.pix > 0 ? P.pix : 0, flip: P.flip }); if (!pm) return null;
      pm.x0 = (G.x0 + G.nx * G.dx / 2) - pm.nx * pm.dx / 2 + pm.dx / 2; pm.y0 = G.ny * G.dy / 2 - pm.ny * pm.dy / 2 + pm.dy / 2;
      const rs = M.resamplePlane(pm, calcPlane, [P.sx / 10, P.sy / 10]), k = M.normFactor(calcPlane.v, rs.v, P.norm), evl = Float64Array.from(rs.v, a => a * k);
      const notes = ['The calculated fluence is the delivery on the Sequencing page (' + (S.seq.mode === 'sliding' ? 'sliding window' : 'step and shoot') + ', pattern "' + S.seq.pattern + '"), in monitor units, with the leaf model of the Collimator page.',
        'The centre of your image is placed on the centre of the calculated map' + (P.sx || P.sy ? ', then moved by ' + P.sx + ' mm in x and ' + P.sy + ' mm in y' : '') + '. Pixel size ' + fmt.sig(pm.dx * 10, 3) + ' mm' + (pm.spacingGiven && !(P.pix > 0) ? ' (from the file)' : ' (entered by you, or assumed 1 mm)') + '. Your image was interpolated (bilinear) onto the calculated grid (' + fmt.sig(G.dx * 10, 2) + ' by ' + fmt.sig(G.dy * 10, 2) + ' mm)' + (rs.outside ? '; ' + rs.outside + ' points lie outside your image and count as zero' : '') + '.',
        P.norm === 'none' ? 'No normalisation: your image is taken to be in monitor units already.' : 'Your image was multiplied by ' + fmt.sig(k, 4) + ' ' + (P.norm === 'max' ? 'so that its maximum equals the maximum of the calculation.' : 'so that its mean above half the calculated maximum equals the calculated mean there.'),
        (P.global ? 'Global: the dose tolerance is ' + P.dd + ' % of the calculated maximum' : 'Local: the dose tolerance is ' + P.dd + ' % of the calculated value at each point') + '; points below ' + P.thr + ' % are not evaluated. The calculation is the reference and your image the evaluated map.'];
      return { ref: calcPlane, evl: evl, notes: notes, k: k };
    };
    const cb = compareBody(X, { id: 'mlc-fl', state: P, unit: 'MU', what: 'fluence', names: ['Calculated', 'Measured'], emptyText: 'Load a measured fluence (EPID image, film scan or table), or use the sample, to compare it with the fluence this page calculates for the current delivery. Nothing leaves this browser.', data: data }, host);
    const setup = BL.ui.group('Alignment and scale', [
      BL.ui.number({ id: 'mlc-fl-pixel', label: 'Pixel size (0 = from the file)', min: 0, max: 5, step: 0.1, value: P.pix, unit: 'mm', onChange: v => { P.pix = v; save(); X.rebuild(); } }),
      BL.ui.slider({ id: 'mlc-fl-sx', label: 'Shift of your image, x', min: -5, max: 5, step: 0.1, value: P.sx, unit: 'mm', onChange: v => { P.sx = v; save(); cb.update(); } }),
      BL.ui.slider({ id: 'mlc-fl-sy', label: 'Shift of your image, y', min: -5, max: 5, step: 0.1, value: P.sy, unit: 'mm', onChange: v => { P.sy = v; save(); cb.update(); } }),
      BL.ui.seg({ id: 'mlc-fl-norm', label: 'Normalise your image to the calculation by', items: [['max', 'Maximum'], ['mean', 'Mean above half'], ['none', 'Nothing']], value: P.norm, onChange: v => { P.norm = v; save(); cb.update(); } }),
      BL.ui.toggle({ id: 'mlc-fl-flip', label: 'Flip your image top to bottom', value: P.flip, onChange: v => { P.flip = !!v; save(); cb.update(); } })]);
    const info = h('p', { class: 'small dim', id: 'mlc-own-info-f', text: infoOf(r) });
    const rail = h('div', { class: 'stack' }, dataPanel(X, [h('div', { class: 'stack' }, load, info)]), setup, BL.ui.group('Gamma criteria', cb.controls));
    box.appendChild(h('div', { class: 'split wide-side' }, host, rail));
    cb.update();
  }

  // ======================================================================================================
  // the view
  // ======================================================================================================
  const TABS = [['col', 'Leaves', tabCol], ['seq', 'Sequencing', tabSeq], ['dose', 'Dose and gaps', tabDose], ['inv', 'Inverse plan', tabInv], ['vmat', 'Arcs', tabVmat], ['ver', 'Verify', tabVerify], ['own', 'Your planes', tabOwnGamma], ['fl', 'Your fluence', tabOwnFluence]];
  // one line under the tabs: where to start on each page
  const TRY = { col: 'Open "Dosimetric leaf gap" under Leaves, predict the gap, then change the leaf end radius and watch it fall.', seq: 'Pick "Concave target", then switch between sliding window and step and shoot and compare the error and the beam-on time.',
    dose: 'Predict what a 1 mm gap error does to a 1 cm gap, check it, then find the gap error that costs 3 %.', inv: 'Press Run and watch the organ dose fall; then raise the organ 1 weight and see what the target coverage pays.',
    vmat: 'Lower the maximum dose rate until the "Held by" column changes from gantry to dose rate.', ver: 'Choose "Stuck leaf" and tighten the gamma criterion until the plan fails.',
    own: 'Load two dose planes, or use the samples, to see gamma between them.', fl: 'Load a measured fluence, or use the sample, to compare it with the calculation.' };
  const PRE = { leaf: { tab: 'col', mode: 'leaf' }, tongue: { tab: 'col', mode: 'tongue' }, dlg: { tab: 'col', mode: 'dlg' }, sliding: { tab: 'seq', seq: { mode: 'sliding' } }, stepshoot: { tab: 'seq', seq: { mode: 'step' } }, inverse: { tab: 'inv' }, vmat: { tab: 'vmat' }, verify: { tab: 'ver', ver: { err: 'bank' } }, gap: { tab: 'dose' }, owngamma: { tab: 'own' }, ownfluence: { tab: 'fl' } };
  const CSS = ['.mlc-bar{display:flex;align-items:center;gap:8px;margin-top:4px;font-size:var(--t-xs);color:var(--screen-dim,var(--ink-3))}',
    '.mlc-bar-grad{flex:1;height:9px;border-radius:2px;min-width:60px}',
    '.mlc-bar .mono{font-family:var(--font-m)}',
    '#mlc-body .ui-stage-canvas{width:100%;display:block}',
    '#mlc-body .stage.mlc-img{max-width:100%;height:auto}',
    '#mlc-tab{max-width:100%}'].join('\n');
  let cur = null;
  BL.views.mlc = {
    enter(root, arg) {
      BL.addStyle('mlc', CSS); W3.add(MISSIONS);
      try { S = merge(JSON.parse(JSON.stringify(DEFAULT)), BL.store.get('mlc', {})); } catch (e) { S = merge(JSON.parse(JSON.stringify(DEFAULT)), {}); }
      if (PRE[arg]) S = merge(S, PRE[arg]);
      const wb = BL.ui.workbench({ id: 'mlc', eyebrow: 'Planning', title: 'MLC and IMRT', purpose: 'How a multileaf collimator makes a modulated beam, how that beam is delivered and optimised, and how it is checked, with your own measurements.',
        presets: { view: 'mlc', current: arg }, railTitle: 'Machine and your data',
        limits: 'Everything is two-dimensional. The leaf model is geometric (a rounded end, transmission and a groove), with no head-scatter model and no beam divergence. Dose is the fluence blurred by a Gaussian and multiplied by the depth dose, not a convolution-superposition calculation. The numbers are typical of the physics; a named machine contributes only the published leaf parameters listed under Machine.',
        about: [h('p', { text: 'The inverse planner is a teaching slice with parallel beams and one attenuation coefficient. Gamma on your own planes and fluence runs the same function as the verification page. The pass mark of ' + M.TEACH.pass + ' % at ' + M.TEACH.dd + ' % / ' + M.TEACH.dta + ' mm is a teaching value, not a protocol: your local protocol sets the real criteria and action level.' }),
          h('p', null, 'Reading: ', ['mlc_convery', 'mlc_bortfeld', 'mlc_losasso', 'mlc_webb', 'mlc_engel', 'mlc_otto', 'mlc_mcniven', 'mlc_low', 'tg218', 'icru83'].map((k, i) => { const r = BL.REFS[k]; return r ? h('span', { class: 'small' }, (i ? '; ' : '') + r.cite) : null; }))] });
      wb.about.insertBefore(BL.ui.notice({ id: 'mlc-about-notice' }), wb.about.firstChild);
      BL.calmL2.setup(wb, { stageless: true, announce: true });
      root.appendChild(wb.root);
      wb.stageEl.remove(); wb.tiles.remove();
      const body = h('div', { class: 'stack', id: 'mlc-body' }), tryEl = BL.calmL2.line('mlc-try');
      const tabs = BL.ui.tabs({ id: 'mlc-tab', label: 'Pages of the MLC lab', items: TABS.map(t => [t[0], t[1]]), value: TABS.some(t => t[0] === S.tab) ? S.tab : 'col', onChange: v => show(v) });
      wb.panels.appendChild(tabs); wb.panels.appendChild(tryEl); wb.panels.appendChild(body);
      wb.panels.style.display = 'block'; body.style.marginTop = '12px';
      let X = null;
      function show(t) {
        if (X) { if (X.stop) X.stop(); for (const c of X.charts) c.destroy(); }
        S.tab = t; save(); BL.clear(body);
        if (String(tabs.value) !== t) tabs.value = t;
        tryEl.say(TRY[t] || '');
        X = { charts: [], stages: [], rebuild: () => show(S.tab), tab: t }; cur = X;
        const def = TABS.find(x => x[0] === t) || TABS[0];
        def[2](body, X);
      }
      wb.rail.appendChild(machineGroup());
      wb.rail.appendChild(BL.ui.group('Your data', [h('p', { class: 'small dim', text: 'Two pages take your own measurements: "Your dose planes" (gamma between two planes) and "Your fluence" (a measured map against the calculated one).' }),
        BL.ui.button({ id: 'mlc-clear-all', label: 'Clear my data', icon: 'close', kind: 'quiet', size: 'small', onClick: () => { clearOwn(); BL.toast('Your data was cleared.'); if (cur && (cur.tab === 'own' || cur.tab === 'fl')) cur.rebuild(); } })]));
      show(TABS.some(t => t[0] === S.tab) ? S.tab : 'col');
      BL.mlc.ui = { show: show, get state() { return S; }, get tab() { return cur; } };
    },
    leave() { if (cur) { if (cur.stop) cur.stop(); for (const c of cur.charts) c.destroy(); cur = null; } },
  };
})();
