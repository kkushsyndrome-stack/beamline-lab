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
    bevScale,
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
    { id: 'leaf', title: 'Leaf end: rounded tips and transmission', group: 'Leaves', short: 'Leaf end' }, { id: 'tongue', title: 'Tongue and groove between abutting segments', group: 'Leaves', short: 'Tongue and groove' },
    { id: 'dlg', title: 'Dosimetric leaf gap', group: 'Leaves' }, { id: 'sliding', title: 'Sliding window: leaf sweep and leaf-speed limit', group: 'Sequencing', short: 'Sliding window' },
    { id: 'stepshoot', title: 'Step and shoot: levels and segments', group: 'Sequencing', short: 'Step and shoot' }, { id: 'inverse', title: 'Inverse planning in miniature', group: 'Inverse plan', short: 'Inverse planning' },
    { id: 'vmat', title: 'Arc: control points and machine limits', group: 'Arcs', short: 'Arc' }, { id: 'verify', title: 'Fluence verification with gamma', group: 'Verify', short: 'Verification' },
    { id: 'gap', title: 'Leaf-gap error against gap width', group: 'Dose and gaps', short: 'Leaf-gap error' },
    { id: 'owngamma', title: 'Your own data: gamma between two dose planes', group: 'Your data', short: 'Two dose planes' }, { id: 'ownfluence', title: 'Your own data: measured against calculated fluence', group: 'Your data', short: 'Your fluence' }]);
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

  // ---------- missions and predictions ----------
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
      const btn = BL.ui.button({ id: o.id + '-check', label: 'Check my prediction', size: 'small', onClick: () => {
        const a = actual();
        if (!isFinite(a)) return;
        let r = null;
        try { r = p.reveal(a); } catch (e) { /* the card still shows the number */ }
        if (!r || r.predicted === null || r.predicted === undefined) { BL.toast('Type your prediction first.'); return; }   // reveal takes a typed number as the prediction
        if (after) after(r.predicted, a);
      } });
      return h('div', { class: 'stack', id: o.id + '-card' }, p.el, h('div', null, btn));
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
    tab: 'col', mode: 'leaf', bev: null,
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
  // Every picture is a BL.ui.stage: its own Tab stop, a name, a sentence of its state, stage colours only, lettering by S.text.
  const U = () => BL.ui, col = n => BL.css(n), line = () => U().px(12);
  // the gamma map (0 to 2): points that pass run from dark to light grey, points above 1 take the stage's "out of tolerance" colour
  const rgbOf = c => { const m = String(c || '').trim(), x = /^#([0-9a-f]{6})$/i.exec(m); return x ? [0, 2, 4].map(i => parseInt(x[1].substr(i, 2), 16)) : (m.match(/\d+/g) || [128, 128, 128]).slice(0, 3).map(Number); };
  function gammaMap() {
    const a = rgbOf(col('--screen-3')), b = rgbOf(col('--screen-dim')), r = rgbOf(col('--screen-bad')), lut = new Uint8ClampedArray(768);
    for (let i = 0; i < 256; i++) { const g = i / 255 * 2; for (let k = 0; k < 3; k++) lut[3 * i + k] = g <= 1 ? a[k] + (b[k] - a[k]) * g : r[k]; }
    return { lut: lut, map: 'gamma', css: t => { const i = 3 * Math.round(255 * clamp(t, 0, 1)); return 'rgb(' + lut[i] + ',' + lut[i + 1] + ',' + lut[i + 2] + ')'; } };
  }
  const mapOf = n => (n === 'gamma' ? gammaMap() : U().colormap(n));

  // One map: the picture in world centimetres, with the colour bar, its unit and a scale bar in a band of their own under it.
  // o: { label, keys, describe, onKey, onPointer, over(c, s, box): drawn last }. set(grid, { map, lo, hi, unit, iso }).
  function mapStage(X, id, label, o) {
    o = o || {};
    const cv = h('canvas', { id: id, class: 'mlc-img' }), box = { grid: null, map: 'dose', lo: 0, hi: 1, unit: '', iso: null, row: -1 };
    const say = () => (box.grid ? label + ', from ' + fmt.sig(box.lo, 3) + ' to ' + fmt.sig(box.hi, 3) + (box.unit ? ' ' + box.unit : '') + '.' : label + ': no data yet.');
    const st = U().stage(cv, { aspect: 0.6, minH: 120, maxH: 1400, zoom: false, yUp: !!o.yUp, label: label, keys: o.keys, describe: () => (o.describe && o.describe(box)) || say(), onKey: o.onKey, onPointer: o.onPointer,
      pad: { l: 8, r: 8, t: 6, get b() { return Math.round(line() + 24); } },
      draw(c, s) {
        if (!box.grid) { s.text('Nothing to show yet', s.w / 2, s.h / 2, { align: 'center', color: col('--screen-dim') }); return; }
        const map = mapOf(box.map);
        s.image(box.grid, map, { min: box.lo, max: box.hi, smooth: false, alpha: (f, v) => (isNaN(v) || v < box.none ? 0 : 1) });
        if (box.iso) s.isolines(box.grid, box.iso, { color: () => col('--screen-datum'), width: 1.5, halo: true });
        if (o.over) o.over(c, s, box);
        const y = s.h - line() - 13, w = Math.min(150, s.w * 0.34), tw = s.textWidth(fmt.sig(box.lo, 3), { mono: true }) / 2;
        s.colorBar(map, { x: 10 + tw, y: y, w: w, h: 8, vertical: false, min: box.lo, max: box.hi, ticks: [box.lo, box.hi] });
        const ux = 10 + tw + w + s.textWidth(fmt.sig(box.hi, 3), { mono: true }) / 2 + 8, sb = U().nice(Math.min(90, s.w * 0.2) / s.len(1)) * s.len(1);
        if (box.unit && ux + s.textWidth(box.unit) < s.w - sb - 24) s.text(box.unit, ux, y + 22, { halo: false, color: col('--screen-dim') });
        s.scaleBar({ x: s.w - sb - 12, y: s.h - 8, maxPx: Math.min(90, s.w * 0.2) });
      } });
    X.stages.push(st);
    return { cv: cv, box: box, st: st, el: cv, set(grid, p) {
      Object.assign(box, { iso: null, none: -Infinity }, p || {}, { grid: grid });
      if (grid) st.setWorld({ x0: grid.x0 - grid.dx / 2, x1: grid.x0 + (grid.nx - 0.5) * grid.dx, y0: grid.y0 - grid.dy / 2, y1: grid.y0 + (grid.ny - 0.5) * grid.dy });
      st.redraw(); st.say();
    } };
  }
  const gridOf = (P, v) => ({ nx: P.nx, ny: P.ny, dx: P.dx, dy: P.dy, x0: P.x0, y0: P.y0, v: v });
  // a fluence grid G holds cell edges; the picture's grid holds cell centres
  const flu = (G, v) => ({ nx: G.nx, ny: G.ny, dx: G.dx, dy: G.dy, x0: G.x0 + G.dx / 2, y0: G.dy / 2, v: v });
  // the row the charts are drawn along: two marks at the edges of the map
  const rowMark = (G, row) => (c, s) => {
    const a = s.toScreen(G.x0, row * G.leafW), b = s.toScreen(G.x0 + G.nx * G.dx, (row + 1) * G.leafW);
    c.save(); c.fillStyle = col('--screen-accent'); c.fillRect(a[0] - 5, a[1], 4, b[1] - a[1]); c.fillRect(b[0] + 1, a[1], 4, b[1] - a[1]); c.restore();
  };

  // The beam's-eye view: x across the leaf travel in centimetres, the leaf pairs down the picture (numbered at the left), the jaws
  // dashed, the open part lit. One scale holds in both directions, so a square field is a square. The picture shows as much of the
  // leaf travel as leaves a leaf 24 px high: from the opening and 2 cm beside it up to the jaws and 1 cm beside them.
  // o: { label, get() -> { a, b, leafW, jaw }, keys, describe, onKey, sel() -> { r, bank } | null, set(r, bank, x), hold(): a
  // pointer goes down, undo(): put back what was there at hold(), choose(r, bank): a tap that moves nothing, reach() -> the farthest leaf tip to be shown, cm (without it: of the opening drawn) }
  function bevScale(w, h, n, leafW, reach, jaw) {
    const least = Math.min(11, Math.ceil(reach - 1e-9) + 2), most = Math.max(least, Math.min(11, jaw + 1)), half = clamp(w * leafW / 48, least, most);
    const k = Math.min(w / (2 * half), h / (n * leafW));
    return { k: k, half: Math.min(11, w / (2 * k)) };
  }
  const SLOP = 6;                              // how far a touch goes sideways before it moves a leaf, px
  function bevStage(X, id, o) {
    const cv = h('canvas', { id: id, class: 'mlc-img' });
    let held = null, still = 0;                 // still: the reach the picture keeps while a leaf is dragged, so that nothing moves under the pointer
    const reachOf = g => (o.reach ? o.reach() : g.a.reduce((m, a, i) => Math.max(m, Math.abs(a), Math.abs(g.b[i])), 0));
    const lay = s => {
      const g = o.get(), n = g.a.length, l = line(), x0 = Math.round(l * 2.6 + 12), t = Math.round(l + 14), room = Math.max(80, s.w - x0 - Math.round(l + 4)), bot = Math.round(2 * l + 26), free = Math.max(20, s.h - t - bot);
      const z = bevScale(room, free, n, g.leafW, held ? still : reachOf(g), g.jaw || 6), w = 2 * z.half * z.k, x = x0 + (room - w) / 2, rh = g.leafW * z.k, y = t + Math.max(0, (free - n * rh) / 2);
      return { g: g, n: n, x: x, y: y, w: w, rh: rh, h: n * rh, k: z.k, half: z.half, X: v => x + (v + z.half) * z.k, V: p => (p - x) / z.k - z.half, R: p => Math.floor((p - y) / rh) };
    };
    // the leaf tip a pointer at (px, py) means: the nearer one of the pair it is over
    const pick = p => { const L = lay(st), r = clamp(L.R(p[1]), 0, L.n - 1), v = L.V(p[0]), a = L.g.a[r], b = Math.max(a, L.g.b[r]); return { r: r, bank: Math.abs(v - a) < Math.abs(v - b) || (a === b && v < a) ? 'a' : 'b', x: v }; };
    const st = U().stage(cv, { aspect: 0.75, minH: 160, maxH: 1400, zoom: false, label: o.label, keys: o.keys, describe: o.describe, onKey: o.onKey,
      onPointer: o.set ? (kind, w, ev, p) => {
        // A mouse or a pen moves the leaf at once. A touch may be the start of a scroll of the page, so it moves nothing until it has gone
        // SLOP pixels sideways, and more sideways than up or down; a touch the browser takes back (pointercancel) is undone.
        const focus = () => { try { cv.focus({ preventScroll: true }); } catch (e) { /* not essential */ } };
        if (kind === 'down') {
          if (ev.button > 0) return false;
          if (held && ev.isPrimary === false) return true;      // a second finger
          const q = Object.assign(pick(p), { id: ev.pointerId, p0: p, live: ev.pointerType !== 'touch', strayed: false });
          still = reachOf(o.get()); held = q; o.hold();
          if (q.live) { focus(); o.set(q.r, q.bank, q.x); }
          return true;
        }
        if (!held || (kind !== 'move' && kind !== 'up')) return false;
        const q = held, own = ev.pointerId === q.id;
        if (kind === 'move' && !own) return true;
        if (ev.type === 'pointercancel') { held = null; if (q.live) o.undo(); return true; }
        if (own && !q.live) {
          const dx = Math.abs(p[0] - q.p0[0]), dy = Math.abs(p[1] - q.p0[1]);
          if (dx > SLOP && dx > dy) { q.live = true; focus(); } else if (Math.max(dx, dy) > SLOP) q.strayed = true;
        }
        if (own) q.x = lay(st).V(p[0]);
        if (kind === 'up') held = null;
        if (q.live) o.set(q.r, q.bank, q.x, kind === 'move'); else if (kind === 'up' && own && !q.strayed) { focus(); o.choose(q.r, q.bank); }
        return true;
      } : undefined,
      draw(c, s) {
        const L = lay(s), g = L.g, jaw = g.jaw || 6, ink = col('--screen-ink'), dim = col('--screen-dim'), sel = o.sel ? o.sel() : null, x1 = L.x + L.w, l = line(), edge = v => clamp(L.X(v), L.x, x1);
        BL.mlc.view = { id: id, k: L.k, rh: L.rh, half: L.half, x: L.x, y: L.y, leafW: g.leafW };      // what the picture is drawn with (the tests read it)
        c.save(); c.beginPath(); c.rect(L.x - 1, 0, L.w + 2, s.h); c.clip();
        for (let r = 0; r < L.n; r++) {
          const a = g.a[r], b = Math.max(a, g.b[r]), y0 = L.y + r * L.rh, hh = Math.max(1, L.rh - 1);
          if (b > a) { c.fillStyle = col('--lamp'); c.globalAlpha = 0.42; c.fillRect(edge(a), y0, edge(b) - edge(a), hh); }
          c.globalAlpha = 0.5; c.fillStyle = col('--screen-ctl'); c.fillRect(L.x, y0, edge(a) - L.x, hh); c.fillRect(edge(b), y0, x1 - edge(b), hh);
          c.globalAlpha = 1; c.fillStyle = ink; c.fillRect(L.X(a) - 2, y0, 2, hh); c.fillRect(L.X(b), y0, 2, hh);
        }
        c.globalAlpha = 1; c.strokeStyle = ink; c.lineWidth = 1; c.setLineDash([5, 4]); c.beginPath();
        for (const j of [-jaw, jaw]) { const x = Math.round(L.X(j)) + 0.5; c.moveTo(x, L.y - 4); c.lineTo(x, L.y + L.h + 4); }
        c.stroke(); c.setLineDash([]);
        if (sel && sel.r < L.n) {
          const a = g.a[sel.r], b = Math.max(a, g.b[sel.r]), y0 = L.y + sel.r * L.rh, v = sel.bank === 'a' ? a : b, x = edge(v), left = sel.bank === 'a', t = signed(v) + ' cm', tw = s.textWidth(t, { mono: true }) + 14;
          c.strokeStyle = col('--screen-accent'); c.lineWidth = 1.5; c.strokeRect(left ? L.x + 0.5 : x, y0 + 0.5, left ? x - L.x : x1 - x, Math.max(1, L.rh - 2));
          c.fillStyle = col('--screen-accent'); c.fillRect(left ? x - 5 : x, y0 - 1, 5, L.rh + 1);
          const out = left ? x - L.x > tw : x1 - x > tw;      // the value on the leaf itself while it has the room, else in the opening
          s.text(t, left === out ? x - 9 : x + 9, y0 + L.rh / 2, { align: left === out ? 'right' : 'left', baseline: 'middle', mono: true, color: col('--screen-accent') });
        }
        c.restore();
        const ty = L.y - 8;
        s.text('Bank A', L.x, ty, { color: ink, halo: false }); s.text('Bank B', x1, ty, { align: 'right', color: ink, halo: false });
        const jt = 'jaws ±' + fmt.fix(jaw, 1) + ' cm', room = L.w - s.textWidth('Bank A') - s.textWidth('Bank B') - 20, far = jaw > L.half ? jt + ', outside the picture' : jt;
        for (const t of [far, jaw > L.half ? jt + ', outside' : jt, jt]) if (s.textWidth(t) < room) { s.text(t, L.x + L.w / 2, ty, { align: 'center', color: dim, halo: false }); break; }
        const every = L.rh >= l + 1 ? 1 : L.rh * 2 >= l + 1 ? 2 : 5;
        for (let r = 0; r < L.n; r += every) s.text(String(r + 1), L.x - 7, L.y + (r + 0.5) * L.rh, { align: 'right', baseline: 'middle', mono: true, halo: false, color: sel && sel.r === r ? col('--screen-accent') : dim });
        s.axis({ edge: 'bottom', from: -L.half, to: L.half, step: L.half <= 5 ? 1 : 2, box: { x: L.x, y: L.y, w: L.w, h: L.h + 2 }, label: ['x across the opening, at the isocentre', 'x at the isocentre'].find(t => s.textWidth(t + ' (cm)') * 1.05 <= L.w) || 'x', unit: 'cm' });
        c.save(); c.translate(Math.round(L.x - l * 1.7 - 12), L.y + L.h / 2); c.rotate(-Math.PI / 2); s.text('Leaf pair', 0, 0, { align: 'center', halo: false, color: dim }); c.restore();
      } });
    if (o.set) { cv.style.touchAction = 'pan-y'; cv.style.cursor = 'ew-resize'; }
    X.stages.push(st);
    return { cv: cv, el: cv, st: st };
  }
  const signed = v => (v > 0.0499 ? '+' : v < -0.0499 ? '−' : '') + fmt.fix(Math.abs(v), 1);
  const say = t => { try { BL.ui.announce(t); } catch (e) { /* the page works without the announcer */ } };

  // ---------- controls, read-outs and panels ----------
  // the design-system controls, with the ids this page has always used (the number box carries the id; the range is id-range)
  function slider(id, label, min, max, step, get, set, unit, dec, fmtf) {
    return BL.ui.slider({ id: id, label: label, min: min, max: max, step: step, value: get(), unit: fmtf ? undefined : unit, decimals: dec, format: fmtf || undefined, onChange: v => set(v) });
  }
  function check(id, label, get, set) { return BL.ui.toggle({ id: id, label: label, value: !!get(), check: true, onChange: v => set(!!v) }); }
  const SEG = (id, label, items, cur, fn) => BL.ui.seg({ id: id, label: label, items: items, value: cur, onChange: fn });
  // a group of the dock. What the trainee opened or closed is kept while the page builds its controls again.
  const OPEN = {};
  const storedOpen = t => { if (OPEN[t] !== undefined) return OPEN[t]; try { const g = (BL.store.get('groups', {}) || {}).mlc || {}; return Object.prototype.hasOwnProperty.call(g, t) ? !!g[t] : undefined; } catch (e) { return undefined; } };
  function fold(title, kids, o) {
    const was = storedOpen(title), g = BL.ui.group(title, kids, Object.assign({}, o, { collapsible: true, open: was === undefined ? !!(o && o.open) : was })), sum = g.querySelector('summary');
    if (sum) sum.addEventListener('click', () => setTimeout(() => { OPEN[title] = g.open; }, 0));
    return g;
  }
  // a live curve on the stage, and an analysis plot on paper
  function stageChart(X) { const el = h('div', { class: 'mlc-chart' }), c = new BL.Chart(el, { fill: true, aspect: 0.6, minH: 140, maxH: 1400 }); X.charts.push(c); c.box = el; return c; }
  function paperChart(X, opts) { const el = h('div'), c = new BL.Chart(el, Object.assign({ aspect: 0.5, minH: 200, maxH: 300 }, opts || {})); X.charts.push(c); c.box = el; return c; }
  const prose = t => h('p', { class: 'prose', text: t });
  const pct = (v, d) => (isFinite(v) ? fmt.fix(100 * v, d === undefined ? 1 : d) : '–');
  const about = (title, texts, lead) => BL.ui.panel(title, [lead || null].concat(texts.map(prose)), { span: 'all' });
  // read-outs: [label, value, unit, sub, { state, stateLabel, help }]. The strip keeps its tiles while the labels stay the same, so a
  // slider moves numbers and nothing else; the lead tile is the first. After a change the lead is said once the numbers rest.
  const tileOf = i => BL.ui.tile({ id: i[4] && i[4].id, label: i[0], unit: i[2] || '', sub: i[3] || '', help: i[4] && i[4].help });
  const tilePut = (t, i) => t.update({ value: i[1] === null || i[1] === undefined ? null : String(i[1]), unit: i[2] || '', sub: i[3] || '', state: (i[4] && i[4].state) || '', stateLabel: (i[4] && i[4].stateLabel) || '' });
  function strip(X, items, quiet) {
    const key = items.map(i => i[0]).join('|');
    if (X.stripKey !== key) { X.stripKey = key; X.stripTiles = items.map(tileOf); X.wb.strip.set(X.stripTiles, { lead: 0 }); }
    items.forEach((i, k) => tilePut(X.stripTiles[k], i));
    if (X.live && !quiet && items[0][1] !== null) { try { BL.ui.announceResults(items[0][0] + ' ' + items[0][1] + (items[0][2] ? ' ' + items[0][2] : '')); } catch (e) { /* the result is on the page */ } }
    X.live = true;
  }
  // the other figures of a page: a panel of small tiles, filled in place
  function figures(X, title) {
    const box = BL.ui.tiles([], { dense: true }), el = BL.ui.panel(title, box, {}); let key = null, tiles = [];
    return { el: el, set(items) { const k = items.map(i => i[0]).join('|'); if (k !== key) { key = k; BL.clear(box); tiles = items.map(tileOf); for (const t of tiles) box.appendChild(t); } items.forEach((i, n) => tilePut(tiles[n], i)); } };
  }
  // the status line under the stage: words, and a chip that carries the id the page has always used
  function status(X, words, chip, id) { X.wb.status(words, chip ? { chip: chip } : null); const c = chip && X.wb.stageEl.querySelector('.wb-status-chip .chip'); if (c && id) c.id = id; }
  const panels = (X, list) => { for (const p of list) if (p) X.wb.panels.appendChild(p); };

  // ======================================================================================================
  // topic 1: the collimator
  // ======================================================================================================
  // the dock groups for the leaf model and the machine limits, shared by the pages that use them
  function leafGroup(X, update, open) {
    const g = S.geo, set = k => v => { g[k] = v; save(); update(); };
    return fold('The leaf', [
      SEG('mlc-leafw', 'Leaf width at the isocentre', [[0.25, '2.5 mm'], [0.5, '5 mm'], [1, '10 mm']], g.leafW, v => { g.leafW = +v; S.bev = null; save(); X.rebuild('mlc-leafw'); }),
      slider('mlc-endr', 'Leaf end radius', 3, 40, 0.5, () => g.R, set('R'), 'cm', 1),
      slider('mlc-leafT', 'Leaf height along the beam', 4, 9, 0.5, () => g.T, set('T'), 'cm', 1),
      slider('mlc-tintra', 'Transmission through a leaf', 0.3, 4, 0.1, () => g.tIntra, set('tIntra'), '%', 1),
      slider('mlc-tinter', 'Extra leakage between leaves', 0, 2, 0.1, () => g.tInter, set('tInter'), '%', 1),
      slider('mlc-tg', 'Tongue and groove width', 0, 0.3, 0.01, () => g.tg, set('tg'), 'cm', 2)], { id: 'mlc-leaf-group', open: open });
  }
  function machGroup(X, update, open) {
    const m = S.mach, set = k => v => { m[k] = v; save(); update(); };
    return fold('Speed, dose rate and limits', [
      slider('mlc-vleaf', 'Maximum leaf speed', 0.2, 6, 0.1, () => m.leafMax, set('leafMax'), 'cm/s', 1),
      slider('mlc-dr', 'Dose rate', 100, 1000, 50, () => m.doseRate, set('doseRate'), 'MU/min', 0),
      slider('mlc-ot', 'Over-travel past the axis', 0, 20, 0.5, () => m.overTravel, set('overTravel'), 'cm', 1),
      slider('mlc-mingap', 'Minimum opening between leaf tips', 0, 2, 0.1, () => m.minGap, set('minGap'), 'cm', 1),
      slider('mlc-jaw', 'Jaw half-opening', 3, 10, 0.5, () => m.jaw, set('jaw'), 'cm', 1),
      check('mlc-interdig', 'Interdigitation allowed', () => m.interdig, set('interdig'))], { id: 'mlc-limit-group', open: open });
  }

  // The leaf editor of the Leaves page. The page opens with control point 5 of the example arc, as it always has; a leaf moves
  // only when the trainee moves it (a click, a drag or a key), in steps of 1 mm, and never past its partner or 10 cm from the axis.
  const ED = { r: 4, bank: 'a' };
  const exampleCP = () => M.makeArc({ ncp: 24, mod: 0.6, leafW: S.geo.leafW, rows: NR })[5];
  // a kept opening is the trainee's own only while it fits the leaves in use; one that does not is dropped (enter, machineGroup)
  const fits = v => !!v && v.w === S.geo.leafW && [v.a, v.b].every(q => !!q && q.length === NR && Array.from(q).every(x => typeof x === 'number' && isFinite(x)));
  const opening = () => (fits(S.bev) ? S.bev : exampleCP());
  const EDKEYS = 'Up and Down choose the leaf pair, Home and End go to the first and last pair, A and B choose the bank, Left and Right move the leaf by 1 mm (with Shift by 1 cm). A click moves the nearest leaf.';
  function leafEditor(X) {
    const lim = () => M.checkSegment(opening(), { overTravel: S.mach.overTravel, minGap: S.mach.minGap, interdigitate: S.mach.interdig });
    const broken = l => l.interdig + l.minGap + l.overTravel, where = 'Beam’s-eye view of the leaves';
    const limText = () => (broken(lim()) ? 'A leaf limit is broken.' : 'Within the leaf limits.');
    const here = () => { const o = opening(), a = o.a[ED.r], b = Math.max(a, o.b[ED.r]); return 'Leaf pair ' + (ED.r + 1) + ' of ' + NR + ', bank ' + ED.bank.toUpperCase() + ' at ' + signed(ED.bank === 'a' ? a : b) + ' cm, opening ' + fmt.fix(b - a, 1) + ' cm'; };
    const back = BL.ui.button({ id: 'mlc-bev-reset', label: 'Example opening', icon: 'reset', kind: 'quiet', size: 'small', title: 'Put the example opening back', onClick: () => { if (!S.bev) return; S.bev = null; save(); draw(); say('The example opening is back. ' + here() + '.'); } });
    function move(r, bank, x, quiet) {
      const o = opening(), a = Array.from(o.a), b = Array.from(o.b), v = Math.round(clamp(x, -10, 10) * 10) / 10;
      ED.r = r; ED.bank = bank;
      if (bank === 'a') a[r] = Math.min(v, Math.max(a[r], b[r])); else b[r] = Math.max(v, a[r]);
      if (a[r] !== o.a[r] || b[r] !== o.b[r]) S.bev = { w: S.geo.leafW, a: a, b: b };
      draw(); if (!quiet) { save(); say(here() + '. ' + limText()); }
    }
    let was = null;                              // the opening and the leaf chosen when the pointer went down
    const V = bevStage(X, 'mlc-bev', { hold: () => { was = { bev: S.bev, r: ED.r, bank: ED.bank }; }, undo: () => { if (!was) return; S.bev = was.bev; ED.r = was.r; ED.bank = was.bank; save(); draw(); },
      choose: (r, bank) => { ED.r = r; ED.bank = bank; V.st.redraw(); V.st.say(); say(here() + '.'); },
      label: where, keys: EDKEYS, get: () => { const o = opening(); return { a: o.a, b: o.b, leafW: S.geo.leafW, jaw: S.mach.jaw }; }, sel: () => ED, set: move,
      describe: () => { const o = opening(); let n = 0; for (let r = 0; r < NR; r++) if (o.b[r] > o.a[r]) n++; return (S.bev ? 'Your opening. ' : 'The example opening, from an arc. ') + here() + '. ' + n + ' of ' + NR + ' pairs are open. ' + limText(); },
      onKey(ev) {
        const k = ev.key, o = opening(), at = ED.bank === 'a' ? o.a[ED.r] : Math.max(o.a[ED.r], o.b[ED.r]), d = ev.shiftKey ? 1 : 0.1;
        if (ev.ctrlKey || ev.altKey || ev.metaKey) return false;
        if (k === 'ArrowLeft' || k === 'ArrowRight') { move(ED.r, ED.bank, at + (k === 'ArrowLeft' ? -d : d)); return true; }
        if (k === 'ArrowUp' || k === 'ArrowDown') ED.r = clamp(ED.r + (k === 'ArrowUp' ? -1 : 1), 0, NR - 1);
        else if (k === 'Home') ED.r = 0; else if (k === 'End') ED.r = NR - 1;
        else if (k === 'a' || k === 'A') ED.bank = 'a'; else if (k === 'b' || k === 'B') ED.bank = 'b';
        else return false;
        V.st.redraw(); V.st.say(); say(here() + '.'); return true;
      } });
    X.offs.push(BL.ui.keys.describe({ id: 'mlc-bev-pair', keys: ['ArrowUp', 'ArrowDown', 'Home', 'End'], label: 'Choose the leaf pair (Home and End: the first and the last)', where: where }), BL.ui.keys.describe({ id: 'mlc-bev-bank', keys: ['a', 'b'], label: 'Choose bank A or bank B', where: where }),
      BL.ui.keys.describe({ id: 'mlc-bev-move', keys: ['ArrowLeft', 'ArrowRight'], label: 'Move the leaf by 1 mm (with Shift by 1 cm)', where: where }));
    function draw() {
      const l = lim(), n = broken(l);
      V.st.redraw(); V.st.say();
      if (S.bev) back.removeAttribute('aria-disabled'); else back.setAttribute('aria-disabled', 'true');
      status(X, S.bev ? 'Your opening' : 'An opening from the example arc', { text: n ? 'Limits broken: ' + l.interdig + ' interdigitation, ' + l.minGap + ' opening, ' + l.overTravel + ' over-travel' : 'Within the leaf limits', kind: n ? 'warn' : 'good' }, 'mlc-limchip');
    }
    return { pane: { id: 'bev', title: 'Beam’s-eye view', short: 'Leaves', el: V.el, caption: 'Click or drag to move the nearest leaf, or use the arrow keys. On a touch screen, drag it sideways.' }, draw: draw, back: back };
  }

  function tabCol(X) {
    const wb = X.wb, mode = S.mode, dlgNow = () => derived().dlg * 10, ed = leafEditor(X), more = h('div', { class: 'stack' });
    const view = BL.ui.group('View', [SEG('mlc-mode', 'What the page shows', [['leaf', 'Leaf end'], ['tongue', 'Tongue and groove'], ['dlg', 'Dosimetric leaf gap']], mode, v => { S.mode = v; save(); X.follow(); X.rebuild(); })], { id: 'mlc-view-group' });
    view.addEventListener('bl:control', ev => ev.stopPropagation(), true);      // it opens another set-up: that set-up is not "changed" by it, and has its Reset
    X.dock([view, leafGroup(X, update, true), machGroup(X, update)]);
    wb.own(ed.back);
    const ch1 = mode === 'leaf' ? stageChart(X) : null, ch2 = stageChart(X);
    const tg = mode === 'tongue' ? mapStage(X, 'mlc-tgimg', 'Fluence of two abutting segments, summed') : null;
    X.panes(mode === 'leaf' ? [ed.pane, { id: 'end', title: 'One leaf end', short: 'Leaf end', el: ch1.box }, { id: 'gaps', title: 'Three gaps', short: 'Gaps', el: ch2.box }]
      : mode === 'tongue' ? [{ id: 'sum', title: 'Two abutting segments, summed', short: 'Sum', el: tg.el }, { id: 'junction', title: 'Across the junction', short: 'Junction', el: ch2.box }, ed.pane]
        : [{ id: 'gap', title: 'Radiation gap against mechanical gap', short: 'Gap', el: ch2.box }, ed.pane]);
    wb.trace({ chart: ch2 });
    function dlgCheck() {
      if (mode !== 'dlg') return;
      const d = dlgNow(), d0 = startDLG(), pr = W3.pred.dlg;
      if (S.geo.R !== DEFAULT.geo.R) W3.step('mlc-dlg-round', 1);                 // the trainee changed the leaf end radius
      W3.prog('mlc-dlg-round', Math.max(0, Math.min(1, (d0 - d) / (d0 - 0.5))), 'DLG ' + fmt.fix(d, 2) + ' mm, from ' + fmt.fix(d0, 2) + ' mm');
      if (d < 0.5) { const m = pr ? W3.miss(pr.v, pr.a) : 1; W3.step('mlc-dlg-round', 2); W3.done('mlc-dlg-round', { stars: 1 + (m <= 0.25 ? 1 : 0) + (m <= 0.1 ? 1 : 0), value: d, unit: 'mm' }); }
    }
    if (mode === 'dlg') wb.predictSlot(W3.predict({ id: 'mlc-pred-dlg', prompt: 'Before you read it off: what is the dosimetric leaf gap for the leaf end radius in the settings?', unit: 'mm', relative: true, tolerance: 0.25, format: v => fmt.fix(v, 2) },
      dlgNow, (v, a) => { W3.pred.dlg = { v: v, a: a }; W3.step('mlc-dlg-round', 0); dlgCheck(); }));
    const text = {
      leaf: ['Why the leaf end is rounded', 'A leaf moves sideways inside a beam that diverges, so its end is rounded: the end stays tangent to the ray through its tip at every position. A ray near the apex of the arc crosses only a thin sliver of tungsten, so the end passes some radiation. The chart “One leaf end” is the transmission as the ray moves in from the tip: it climbs from the open-field value at the apex down to the transmission through the full leaf over a few millimetres. The chart “Three gaps” is the fluence across a gap: the penumbra of the leaf ends is wider than the penumbra of the beam itself. The leaf is T cm deep; the end is an arc of the given radius cut off by the top and bottom faces; the full-thickness transmission fixes the attenuation coefficient. All numbers are teaching values, typical of a rounded-end tungsten MLC; they are not measurements of any machine.'],
      tongue: ['Tongue and groove', 'Neighbouring leaves have a step along their sides so that radiation cannot stream between them. Where two neighbouring leaves are at different positions, the step is covered by only half the leaf thickness on one side. If a field is delivered as two segments that abut across the groove, each segment leaves the groove strip with only the transmission through that half thickness, and neither delivers the dose the strip should receive. The image is the sum of two segments: the upper rows are open in the first, the lower rows in the second. The dark line at the junction is the underdose; the chart shows its depth, before and after the penumbra blurs it. It appears only where the leaves on the two sides of a groove are at different positions in a segment; two rows that are open together, or segments that are the same in every row, give no dip. In this model the strip fluence is the geometric mean of the two rows\' fluences, because each side blocks half the thickness.'],
      dlg: ['The dosimetric leaf gap', 'Because the leaf ends pass some radiation, a pair of leaves set a distance g apart lets through the fluence of a gap that is wider by a fixed amount, the dosimetric leaf gap (DLG). The chart plots the radiation gap, found from the fluence integral after subtracting the transmission background, against the mechanical gap. The line is parallel to the ideal one and sits above it by the DLG. A planning system corrects for it by moving each leaf tip in by half the DLG: this is the "DLG correction" in the sequencing tab. Rounder ends (a smaller radius) give a larger DLG. Real values depend on the machine and the energy and are measured at commissioning; the number here is computed from the teaching leaf model.'],
    }[mode];
    panels(X, [about(text[0], [text[1]], more)]);
    function update() {
      const D = derived(), geo = D.geo, bg = geo.tIntra + geo.tInter * (1 - geo.tIntra);
      ed.draw();
      strip(X, [['Dosimetric leaf gap', mm(D.dlg), 'mm', 'radiation gap less mechanical gap'], ['Blocked, between leaves', pct(bg, 2), '%', 'of the open fluence'], ['Arc zone of the end', mm(geo.dz), 'mm', 'how far back the arc reaches'], ['Leaf-travel MU per cm', fmt.fix(D.r, 2), 'MU/cm', 'dose rate over leaf speed']]);
      BL.clear(more);
      if (mode === 'leaf') {
        const p1 = [], p2 = [];
        for (let d = -0.3; d <= 1.2001; d += 0.01) { const t = M.leafEndTransmission(d, geo); p1.push([d, t]); p2.push([d, t + geo.tInter * (1 - t)]); }
        ch1.set({ x: { label: 'distance behind the tip (cm)', min: -0.3, max: 1.2 }, y: { label: 'transmission', log: true, decades: 2.4 }, series: [{ name: 'One leaf end', color: '--s1', pts: p1 }, { name: 'With leakage between leaves', color: '--s2', pts: p2, dash: [4, 3] }], label: 'Transmission of one leaf end against distance behind the tip' });
        const ser = [0.5, 1, 2].map((w, i) => { const pts = []; for (let x = -2.5; x <= 2.5001; x += 0.025) pts.push([x, M.pairTransmission(x, -w / 2, w / 2, geo)]); return { name: 'gap ' + mm(w) + ' mm', color: ['--s1', '--s2', '--s3'][i], pts: pts }; });
        ch2.set({ x: { label: 'x (cm)', min: -2.5, max: 2.5 }, y: { label: 'fluence relative to open', min: 0, max: 1.05 }, series: ser, label: 'Fluence across three leaf gaps' });
      } else if (mode === 'tongue') {
        const G = D.G, mkA = (r0, r1) => { const A = new Float64Array(NR), B = new Float64Array(NR); for (let r = r0; r <= r1; r++) { A[r] = -3; B[r] = 3; } return { w: 10, a: A, b: B }; };
        const segs = [mkA(0, 4), mkA(5, 9)], F = M.fluence2D(segs, geo, G), F0 = M.fluence2D(segs, M.mkGeo(Object.assign({}, S.geo, { tIntra: S.geo.tIntra / 100, tInter: S.geo.tInter / 100, tg: 0 })), G);
        tg.set(flu(G, F), { map: 'dose', lo: 0, hi: 10, unit: 'MU' });
        const sigma = M.penumbraSigma('x6', 5, 10), Db = M.blur2D(F, G.nx, G.ny, G.dx, G.dy, sigma), ix = Math.round(-G.x0 / G.dx), p1 = [], p2 = [], p3 = [];
        for (let iy = 0; iy < G.ny; iy++) { const y = (iy + 0.5) * G.dy; p1.push([y, F[iy * G.nx + ix] / 10]); p2.push([y, Db[iy * G.nx + ix] / 10]); p3.push([y, F0[iy * G.nx + ix] / 10]); }
        ch2.set({ x: { label: 'y across the leaves (cm)' }, y: { label: 'fluence / dose relative to 1', min: 0, max: 1.1 }, series: [{ name: 'Fluence, groove', color: '--s1', pts: p1 }, { name: 'Dose at 5 cm', color: '--s2', pts: p2 }, { name: 'Fluence, no groove', color: '--s3', pts: p3, dash: [4, 3] }], marks: [{ x: 5 * G.leafW, label: 'junction' }], label: 'Fluence along y through the junction of two abutting segments' });
        const mid = Db[Math.floor(2.5 * G.sub) * G.nx + ix] / 10, edge = Db[(5 * G.sub) * G.nx + ix] / 10;
        more.appendChild(h('p', { id: 'mlc-tgdip', text: 'After a ' + mm(sigma) + ' mm penumbra the dose at the junction is ' + pct(1 - Math.min(edge, Db[(5 * G.sub - 1) * G.nx + ix] / 10) / mid, 1) + '% below the middle of the rows.' }));
      } else {
        const eff = [], idl = [];
        for (let w = 0; w <= 3.0001; w += 0.1) { const I = M.gapIntegral(w, geo, 12); eff.push([w, (I - bg * 12) / (1 - bg)]); idl.push([w, w]); }
        ch2.set({ x: { label: 'mechanical gap (cm)' }, y: { label: 'radiation gap (cm)', min: 0 }, series: [{ name: 'This leaf model', color: '--s1', pts: eff }, { name: 'Ideal leaves', color: '--s3', pts: idl, dash: [4, 3] }], label: 'Radiation gap against mechanical gap' });
        more.appendChild(h('p', { text: 'The offset between the two lines is the DLG: ' + mm(D.dlg) + ' mm. At zero gap the leaves still pass ' + fmt.fix(eff[0][1] * 10, 2) + ' mm of effective gap, the rounded ends leaking where they meet.' }));
      }
      dlgCheck();
    }
    update();
  }

  // ======================================================================================================
  // topic 2: sequencing
  // ======================================================================================================
  function tabSeq(X) {
    const wb = X.wb, ps = S.seq, custom = ps.pattern === 'custom', step = ps.mode === 'step';
    const kc = { r: 0, c: 0, on: false };        // the keyboard cell of the drawn pattern (row, beamlet); shown only while the image has focus
    const upd = k => v => { ps[k] = v; save(); update(); };
    const plan = [SEG('mlc-pattern', 'Target fluence', [['wedge', 'Wedge'], ['step', 'Step'], ['parotid', 'Parotid-sparing'], ['concave', 'Concave target'], ['custom', 'Drawn']], ps.pattern, v => { ps.pattern = v; if (v === 'custom' && !ps.custom) ps.custom = Array.from(M.targetMap('uniform', NR, NC)); save(); X.rebuild('mlc-pattern'); })];
    if (custom) plan.push(SEG('mlc-brush', 'Brush for the drawn fluence', [[0, 'Off'], [0.35, 'Low'], [0.7, 'Medium'], [1, 'High']], ps.brush, v => { ps.brush = +v; save(); X.rebuild('mlc-brush'); }), h('p', { class: 'ui-hint', id: 'mlc-paint-help', text: 'Click or drag on the target image to paint cells (20 × 10 beamlets of 5 mm). With the keyboard, focus the target image, move between cells with the arrow keys and press Space to paint the cell with the brush chosen above; hold Shift while moving to paint as you go.' }));
    plan.push(SEG('mlc-delivery', 'Delivery', [['sliding', 'Sliding window'], ['step', 'Step and shoot']], ps.mode, v => { ps.mode = v; save(); X.follow(); X.rebuild(); }));
    const ctl = [slider('mlc-maxmu', 'Largest fluence', 10, 200, 5, () => ps.maxMU, upd('maxMU'), 'MU', 0), slider('mlc-row', 'Row shown in the charts', 1, NR, 1, () => ps.row + 1, v => upd('row')(v - 1), '', 0)];
    if (step) { ctl.push(slider('mlc-levels', 'Intensity levels', 2, 30, 1, () => ps.levels, upd('levels'), '', 0)); ctl.push(slider('mlc-minarea', 'Smallest segment area allowed', 0, 12, 0.5, () => ps.minArea, upd('minArea'), 'cm²', 1)); }
    ctl.push(check('mlc-dlgcorr', 'Planning system corrects for the DLG', () => ps.dlgCorr, upd('dlgCorr')));
    ctl.push(slider('mlc-gaperr', 'Leaf-gap error (added to every gap)', -0.2, 0.2, 0.01, () => ps.gapErr, upd('gapErr'), 'cm', 2));
    ctl.push(slider('mlc-tscale', 'Transmission, times the nominal', 0.5, 4, 0.1, () => ps.tScale, upd('tScale'), '×', 1));
    X.dock([BL.ui.group('Field', plan, { id: 'mlc-field-group' }), fold('Plan the delivery', ctl, { id: 'mlc-plan-group', open: true }), machGroup(X, update), leafGroup(X, update)]);

    // the target: on the drawn pattern a click or a drag paints cells, and so do the keys (a cell cursor while the image has focus)
    const lvl = v => { const w = { 0: 'off', 0.35: 'low', 0.7: 'medium', 1: 'high' }[v]; return w ? w + ' (' + fmt.fix(v, 2) + ')' : fmt.fix(v, 2); };
    const where = () => 'Row ' + (kc.r + 1) + ' of ' + NR + ', beamlet ' + (kc.c + 1) + ' of ' + NC, cell = () => kc.r * NC + kc.c;
    let painting = false, lastG = null;
    const paintAt = (r, c) => { if (c < 0 || c >= NC || r < 0 || r >= NR) return; kc.r = r; kc.c = c; if (ps.custom[cell()] === ps.brush) { cT.st.redraw(); return; } ps.custom[cell()] = ps.brush; save(); update(true); };
    const over = (c, s) => {
      if (!lastG) return;
      rowMark(lastG, Math.min(NR - 1, ps.row))(c, s);
      if (custom && kc.on) {
        const a = s.toScreen(lastG.mapX0 + kc.c * DX, kc.r * lastG.leafW), b = s.toScreen(lastG.mapX0 + (kc.c + 1) * DX, (kc.r + 1) * lastG.leafW);
        c.save(); c.lineWidth = 4; c.strokeStyle = col('--screen'); c.strokeRect(a[0], a[1], b[0] - a[0], b[1] - a[1]); c.lineWidth = 2; c.strokeStyle = col('--screen-focus'); c.strokeRect(a[0], a[1], b[0] - a[0], b[1] - a[1]); c.restore();
      }
    };
    const cT = mapStage(X, 'mlc-img-target', custom ? 'Target fluence, drawn: ' + NC + ' beamlets by ' + NR + ' rows' : 'Target fluence', custom ? {
      over: over, keys: 'Arrow keys move, Space paints.', describe: () => where() + ', level ' + lvl(ps.custom[cell()]) + '. The brush is ' + lvl(ps.brush) + '.',
      onPointer(kind, w, ev) {
        if (kind === 'down') { if (ev.button > 0) return false; painting = true; } else if (kind === 'up') { painting = false; return true; } else if (kind !== 'move' || !painting) return false;
        const G = lastG; paintAt(Math.floor(w[1] / G.leafW), Math.floor((w[0] - G.mapX0) / DX)); return true;
      },
      onKey(ev) {
        const k = ev.key, c0 = kc.c, r0 = kc.r;
        if (k === ' ' || k === 'Spacebar' || k === 'Enter') { paintAt(kc.r, kc.c); say(where() + ' set to ' + lvl(ps.brush)); return true; }
        if (k === 'ArrowLeft') kc.c = Math.max(0, kc.c - 1); else if (k === 'ArrowRight') kc.c = Math.min(NC - 1, kc.c + 1);
        else if (k === 'ArrowUp') kc.r = Math.max(0, kc.r - 1); else if (k === 'ArrowDown') kc.r = Math.min(NR - 1, kc.r + 1);
        else if (k === 'Home') kc.c = 0; else if (k === 'End') kc.c = NC - 1; else return false;
        const moved = kc.c !== c0 || kc.r !== r0;
        if (ev.shiftKey && moved) { paintAt(kc.r, kc.c); say(where() + ' set to ' + lvl(ps.brush)); }
        else { cT.st.redraw(); cT.st.say(); say(where() + ', level ' + lvl(ps.custom[cell()]) + (moved || k === 'Home' || k === 'End' ? '' : ', edge of the pattern')); }
        return true;
      } } : { over: over });
    const cD = mapStage(X, 'mlc-img-delivered', 'Delivered fluence', { over: over }), cE = mapStage(X, 'mlc-img-diff', 'Delivered minus target', { over: over });
    if (custom) {
      cT.cv.setAttribute('role', 'application'); cT.cv.setAttribute('aria-describedby', 'mlc-paint-help'); cT.cv.style.cursor = 'crosshair'; cT.cv.style.touchAction = 'none';
      cT.cv.addEventListener('focus', () => { kc.on = true; cT.st.redraw(); say(where() + ', level ' + lvl(ps.custom[cell()])); });
      cT.cv.addEventListener('blur', () => { kc.on = false; painting = false; cT.st.redraw(); });
      cT.cv.addEventListener('pointercancel', () => { painting = false; });
      X.offs.push(BL.ui.keys.describe({ id: 'mlc-paint', keys: ['Space', 'Enter'], label: 'Paint the cell with the brush (Shift with an arrow paints while moving)', where: 'Target fluence, drawn' }));
    }
    const chRow = stageChart(X), chTraj = paperChart(X), more = figures(X, 'More of this delivery');
    X.panes([{ id: 'target', title: 'Target (MU)', short: 'Target', el: cT.el }, { id: 'delivered', title: 'Delivered (MU)', short: 'Delivered', el: cD.el }, { id: 'diff', title: 'Delivered minus target', short: 'Error', el: cE.el }, { id: 'row', title: 'Fluence along the row', short: 'Row', el: chRow.box }]);
    wb.trace({ chart: chRow });
    panels(X, [BL.ui.panel('Leaf positions along the row', chTraj.box, {}), more.el, about(step ? 'How step and shoot works' : 'How the sweep works', [step ? 'The target is rounded to the chosen number of levels and each row is cut into unit-height openings by pairing the k-th rising edge of the profile with the k-th falling edge, so every row of a segment is one opening. Every segment has the same weight (one level), so the segments are delivered in turn with the beam off while the leaves move. More levels give a smaller rounding error and more segments. Dropping segments below an area limit saves delivery time and costs fluence, as the error readout shows. The leaf limits (interdigitation, minimum opening, over-travel) are checked on every segment; a machine that cannot interdigitate needs more segments or a different sequence than this simple one.' : 'Every leaf pair sweeps from left to right. The leading leaf (bank B) opens a point at the monitor-unit count when it passes; the trailing leaf (bank A) closes it again later. The fluence at a point is the number of MU between the two passes. Where the target rises along x the leading leaf runs at full speed and the trailing leaf waits; where it falls the trailing leaf runs at full speed. That makes the total MU for a row the sum of its positive steps (counting the rise from zero at the edge), which is the least possible for this kind of sweep. A limit on leaf speed adds the MU that pass while the leaves cross the field at their top speed: with a dose rate of R MU/min and a leaf speed of v cm/s, a leaf crossing 1 cm uses R/(60 v) MU. The row that needs most MU sets the MU for the field; the other rows wait with their leaves closed. The delivered image above includes the rounded ends, transmission and tongue and groove, so it differs a little from the target; the difference image shows where.'])]);
    function update(quiet) {
      const D = derived(), G = D.G, R = computeSeq(D, ps); X.last = R; lastG = G;
      let mx = 0; for (const v of R.target) if (v > mx) mx = v; mx = mx || 1;
      const T = new Float64Array(G.nx * G.ny), m0 = Math.round((G.mapX0 - G.x0) / G.dx), per = Math.round(DX / G.dx);
      for (let iy = 0; iy < G.ny; iy++) { const r = Math.min(NR - 1, Math.floor((iy + 0.5) * G.dy / G.leafW)); for (let j = 0; j < NC; j++) for (let k = 0; k < per; k++) T[iy * G.nx + m0 + j * per + k] = R.target[r * NC + j]; }
      const Df = new Float64Array(T.length); for (let i = 0; i < T.length; i++) Df[i] = R.F[i] - T[i];
      cT.set(flu(G, T), { map: 'dose', lo: 0, hi: mx, unit: 'MU' }); cD.set(flu(G, R.F), { map: 'dose', lo: 0, hi: mx, unit: 'MU' }); cE.set(flu(G, Df), { map: 'diff', lo: -0.25 * mx, hi: 0.25 * mx, unit: 'MU' });
      const row = Math.min(NR - 1, ps.row), tr = [], re = [], id = [];
      for (let i = 0; i < G.nx; i++) { const x = G.x0 + (i + 0.5) * G.dx, iy = Math.floor((row + 0.5) * G.sub); tr.push([x, T[iy * G.nx + i]]); re.push([x, R.F[iy * G.nx + i]]); id.push([x, R.Fideal[iy * G.nx + i]]); }
      chRow.set({ x: { label: 'x (cm)' }, y: { label: 'fluence (MU)', min: 0 }, series: [{ name: 'Target', color: '--s3', pts: tr, type: 'step', dash: [4, 3] }, { name: 'Ideal leaves', color: '--s2', pts: id, dash: [2, 2] }, { name: 'This leaf model', color: '--s1', pts: re }], label: 'Fluence along the chosen row' });
      const sA = [], sB = [];
      if (!step) { const rw = R.plan.rows[row]; for (let k = 0; k < rw.x.length; k++) { sA.push([rw.T[k], rw.x[k]]); sB.push([rw.L[k], rw.x[k]]); } sA.push([R.MU, rw.x[rw.x.length - 1]]); sB.push([R.MU, rw.x[rw.x.length - 1]]); }
      else { let cum = 0; for (const s of R.segs) { sA.push([cum, s.a[row]]); sB.push([cum, s.b[row]]); cum += s.w; } if (R.segs.length) { const l = R.segs[R.segs.length - 1]; sA.push([cum, l.a[row]]); sB.push([cum, l.b[row]]); } }
      chTraj.set({ x: { label: 'monitor units delivered' }, y: { label: 'leaf tip (cm)' }, series: [{ name: 'Bank A (left)', color: '--s1', pts: sA, type: step ? 'step' : 'line' }, { name: 'Bank B (right)', color: '--s2', pts: sB, type: step ? 'step' : 'line' }], label: 'Leaf positions against monitor units for the chosen row' });
      const least = Math.max.apply(null, Array.from({ length: NR }, (_, r) => M.positiveGradientMU(R.target.subarray(r * NC, (r + 1) * NC))));
      const items = [['Total monitor units', fmt.fix(R.MU, 1), 'MU', 'for the whole field'], ['Beam-on time', fmt.fix(R.time, 1), 's', 'at the dose rate set'], ['Largest error', fmt.fix(R.errMax, 2), 'MU', 'against the target'], ['Mean error', fmt.fix(R.errMean, 2), 'MU', 'against the target']];
      const rest = [['Largest error / max fluence', pct(R.errMax / mx, 1), '%', '']];
      if (step) { items.push(['Segments', String(R.segs.length), '', 'equal weight, one level']); rest.push(['Dropped by the area limit', String(R.ss.dropped), '', 'segments']); }
      else { items.push(['Added by leaf speed', fmt.fix(R.MU - least, 1), 'MU', 'over the least possible']); rest.push(['Least possible (r = 0)', fmt.fix(least, 1), 'MU', 'with no limit on leaf speed']); }
      strip(X, items, quiet); more.set(rest);
      if (step) { const l = R.limits; status(X, 'Every segment is checked against the leaf limits', { kind: l.segments ? 'warn' : 'good', text: l.segments ? l.segments + ' of ' + R.segs.length + ' segments break a limit (' + l.interdig + ' interdigitation, ' + l.minGap + ' small openings, ' + l.overTravel + ' over-travel)' : 'All segments within the leaf limits' }, 'mlc-seg-limits'); }
      else status(X, 'Leaves move at most ' + fmt.fix(S.mach.leafMax, 1) + ' cm/s; ' + fmt.fix(D.r, 2) + ' MU pass per cm of leaf travel');
    }
    update();
  }

  // ======================================================================================================
  // topic 3: dose and gap error
  // ======================================================================================================
  function tabDose(X) {
    const wb = X.wb, pd = S.dose, upd = k => v => { pd[k] = v; save(); update(); };
    const beams = (BL.beams ? BL.beams.list().filter(m => m.kind === 'photon' && m.B === 0 && m.machine === 'Generic C-arm linac') : []).slice(0, 6).map(m => [m.id, m.name]);
    X.dock([BL.ui.group('Gap error', [slider('mlc-gapd', 'Gap error to test', 0.02, 0.3, 0.01, () => pd.gapErr, upd('gapErr'), 'cm', 2)], { id: 'mlc-gap-group' }),
      fold('Dose from the delivered fluence', [SEG('mlc-beam', 'Beam', beams.length ? beams : [['x6', '6 MV']], pd.beam, upd('beam')), slider('mlc-depth', 'Depth in water', 1.5, 20, 0.5, () => pd.depth, upd('depth'), 'cm', 1)], { id: 'mlc-depth-group', open: true }), leafGroup(X, update)]);
    let lastG = null;
    const cDose = mapStage(X, 'mlc-img-dose', 'Dose at depth, relative to the open-field depth dose', { over: (c, s) => { if (lastG) rowMark(lastG, Math.min(NR - 1, S.seq.row))(c, s); } });
    const chProf = stageChart(X), chGap = stageChart(X), chSlit = stageChart(X), more = figures(X, 'The dose at this depth');
    X.panes([{ id: 'gap', title: 'Dose error against gap width', short: 'Error', el: chGap.box }, { id: 'dose', title: 'Dose at depth', short: 'Dose', el: cDose.el, caption: 'Relative to the open-field depth dose, per MU of fluence 1.' }, { id: 'prof', title: 'Fluence and dose along the row', short: 'Profile', el: chProf.box }, { id: 'slit', title: 'Peak of a single slit', short: 'Slit', el: chSlit.box }]);
    wb.trace({ chart: chGap });
    const gapNow = () => 100 * M.gapError([1], pd.gapErr, derived().geo, 10)[0], gapAt1mm = () => 100 * M.gapError([1], 0.1, derived().geo, 10)[0];
    function gapCheck() {
      const e = gapNow(), pr = W3.pred.gap;
      if (e >= 2.5 && e <= 3.5) { const m = pr ? W3.miss(pr.v, pr.a) : 1; W3.step('mlc-gap-error', 2); W3.done('mlc-gap-error', { stars: 1 + (pr ? 1 : 0) + (pr && m <= 0.1 ? 1 : 0), value: e, unit: '%' }); }
    }
    wb.predictSlot(W3.predict({ id: 'mlc-pred-gap', prompt: 'Every gap is 1 mm (0.1 cm) too wide. What dose error does that give for a 1 cm gap?', unit: '%', relative: true, tolerance: 0.15, format: v => fmt.fix(v, 1) },
      gapAt1mm, (v, a) => { W3.pred.gap = { v: v, a: a }; W3.step('mlc-gap-error', 0); gapCheck(); }));
    status(X, 'The delivery of the Sequencing topic, with its pattern and corrections');
    panels(X, [more.el, about('How the dose and the gap error are found', ['The fluence from the sequencing tab (use that tab to change the pattern or the leaf model) is blurred by a Gaussian whose width is read from the beam model\'s penumbra at this depth, then multiplied by the depth dose. Narrow openings lose their peak to the penumbra: that is the small-segment effect.', 'For a sliding gap, the dose at a point is proportional to the fluence integrated across the gap, so a gap that is wrong by e gives a relative dose error close to e divided by the radiation gap. The chart is computed from the leaf model (the integral of the fluence across gaps with and without the error), not quoted.'])]);
    function update() {
      const D = derived(), G = D.G, R = computeSeq(D, S.seq); lastG = G;
      let area = 0, mx = 0; for (const v of R.F) if (v > mx) mx = v; for (const v of R.F) if (v > 0.5 * mx) area += G.dx * G.dy;
      const fsEq = Math.sqrt(area), r = M.doseFromFluence(R.F, G, pd.beam, pd.depth, fsEq);
      cDose.set(flu(G, r.D), { map: 'dose', lo: 0, hi: mx * r.pdd || 1, unit: 'MU' });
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
      strip(X, [['1 mm error, 1 cm gap', pct(e1, 1), '%', 'dose error at a point'], ['1 mm error, 2 cm gap', pct(e2, 1), '%', 'dose error at a point'], ['Gap error set, 1 cm gap', fmt.fix(gapNow(), 1), '%', 'for a gap ' + fmt.fix(pd.gapErr * 10, 1) + ' mm too wide'], ['Penumbra sigma at depth', mm(r.sigma), 'mm', 'from the beam model']]);
      more.set([['Depth dose', pct(r.pdd, 1), '%', 'at ' + fmt.fix(pd.depth, 1) + ' cm'], ['Field size used', fmt.fix(fsEq, 1), 'cm', 'side of the square of equal area']]);
      if (Math.abs(pd.gapErr - DEFAULT.dose.gapErr) > 1e-9) W3.step('mlc-gap-error', 1);     // the trainee moved the gap error
      gapCheck();
    }
    update();
  }

  // ======================================================================================================
  // topic 4: inverse planning
  // ======================================================================================================
  function tabInv(X) {
    const wb = X.wb, pi = S.inv;
    let st = null, running = false, mine = false, job = null, loop = null;
    const wf = v => fmt.sig(Math.pow(10, v), 2);
    const prob = k => v => { pi[k] = v; save(); setProblem(); }, probLog = k => v => { pi[k] = Math.pow(10, v); save(); setProblem(); };
    const obj = [slider('mlc-w1', 'Organ 1: weight', -1, 3, 0.1, () => Math.log10(pi.w1), probLog('w1'), '', 1, wf), slider('mlc-lim1', 'Organ 1: dose limit, of the prescription', 5, 60, 1, () => pi.lim1, prob('lim1'), '%', 0)];
    if (pi.scenario === 'two') obj.push(slider('mlc-w2', 'Organ 2: weight', -1, 3, 0.1, () => Math.log10(pi.w2), probLog('w2'), '', 1, wf), slider('mlc-lim2', 'Organ 2: dose limit, of the prescription', 5, 60, 1, () => pi.lim2, prob('lim2'), '%', 0));
    obj.push(slider('mlc-lam', 'Smoothing of each profile', 0, 5, 0.1, () => pi.lam, prob('lam'), '', 1), slider('mlc-wn', 'Normal tissue: weight', 0, 1, 0.01, () => pi.wN, prob('wN'), '', 2));
    X.dock([BL.ui.group('Case', [SEG('mlc-case', 'Case', [['one', 'Target and one organ'], ['two', 'Target and two organs']], pi.scenario, v => { pi.scenario = v; save(); X.rebuild('mlc-case'); }),
      slider('mlc-nb', 'Number of beams', 2, 9, 1, () => pi.nb, v => { pi.nb = v; save(); rebuild(); }, '', 0)], { id: 'mlc-case-group' }),
      fold('Objective', obj, { id: 'mlc-obj-group', open: true }),
      fold('Fluence chart', [slider('mlc-beamshow', 'Beam shown in the profile chart', 0, 8, 1, () => pi.beam, v => { pi.beam = v; save(); draw(); }, '', 0)], { id: 'mlc-beam-group', open: true })]);
    const runBtn = BL.ui.button({ id: 'mlc-run', label: 'Run', icon: 'play', kind: 'primary', size: 'small', onClick: () => {
      if (running) { running = false; label(); draw(); rest(false); return; }
      if (st.opt.iter >= pi.iters) flat();      // a finished run starts again from the flat fluence
      mine = true; go();
    } });
    const resetBtn = BL.ui.button({ id: 'mlc-reset', label: 'Reset fluence', icon: 'reset', kind: 'quiet', size: 'small', onClick: () => { running = false; rest(false); rebuild(); } });
    wb.own(runBtn); wb.own(resetBtn);

    // the slice: the dose wash, the target outlined in white and the organs in the colours of their curves, each named beside it
    const PLAN = 'Dose in the slice', cv = h('canvas', { id: 'mlc-img-plan', class: 'mlc-img' }), ORG = ['--screen-datum', '--ss2', '--ss3'];
    const plan = BL.ui.stage(cv, { aspect: 1, minH: 160, maxH: 1400, zoom: false, yUp: true, world: { x0: -9, x1: 9, y0: -7.6, y1: 7.6 }, label: PLAN, pad: { l: 8, r: 8, t: 8, get b() { return Math.round(line() + 24); } },
      describe: () => { if (!st || !st.opt) return PLAN + ': no plan yet.'; const s = M.planStats(st.P, st.opt.D); return 'After ' + st.opt.iter + ' iterations ' + pct(s[0].v95, 0) + '% of the target has at least 95% of the prescription; ' + s.filter(q => q.role === 'oar').map((q, i) => 'organ ' + (i + 1) + ' has a mean dose of ' + pct(q.mean, 0) + '%').join(', ') + '.'; },
      draw(c, s) {
        if (!st || !st.opt) return;
        const pat = st.pat, n = pat.n, hp = pat.h, v = new Float64Array(n * n).fill(-1); st.infl.pix.forEach((p, q) => { v[p] = st.opt.D[q]; });
        s.image({ nx: n, ny: n, dx: hp, dy: hp, x0: pat.X[0], y0: pat.Y[0], v: v }, BL.ui.colormap('dose'), { min: 0, max: 1.2, smooth: false, alpha: (f, d) => (d < 0 ? 0 : 1) });
        const own = new Int8Array(n * n).fill(-1); pat.structs.forEach((q, k) => { for (const p of q.idx) own[p] = k; });
        pat.structs.forEach((q, k) => {
          c.save(); c.beginPath();
          for (const p of q.idx) {
            const i = p % n, j = Math.floor(p / n), x0 = pat.X[p] - hp / 2, y0 = pat.Y[p] - hp / 2, x1 = x0 + hp, y1 = y0 + hp, at = (a, b) => (a < 0 || b < 0 || a >= n || b >= n ? -1 : own[b * n + a]);
            for (const e of [[at(i - 1, j), x0, y0, x0, y1], [at(i + 1, j), x1, y0, x1, y1], [at(i, j - 1), x0, y0, x1, y0], [at(i, j + 1), x0, y1, x1, y1]]) if (e[0] !== k) { const a = s.toScreen(e[1], e[2]), b = s.toScreen(e[3], e[4]); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); }
          }
          c.lineCap = 'round'; c.strokeStyle = col('--screen'); c.lineWidth = 4.5; c.stroke(); c.strokeStyle = col(ORG[Math.min(2, k)]); c.lineWidth = 2; c.stroke(); c.restore();
          const t = s.toScreen(q.cx, q.cy); s.text(k ? 'Organ ' + k : 'Target', t[0], t[1], { align: 'center', baseline: 'middle' });
        });
        const y = s.h - line() - 13; s.colorBar(BL.ui.colormap('dose'), { x: 18, y: y, w: Math.min(150, s.w * 0.34), h: 8, vertical: false, min: 0, max: 120, ticks: [0, 100] });
        const ux = 18 + Math.min(150, s.w * 0.34) + 8; if (ux + s.textWidth('% of prescription') < s.w - Math.min(90, s.w * 0.2) - 24) s.text('% of prescription', ux, y + 9, { halo: false, color: col('--screen-dim') });
        const L = BL.ui.nice(Math.min(90, s.w * 0.2) / s.len(1)) * s.len(1); s.scaleBar({ x: s.w - L - 12, y: s.h - 8, maxPx: Math.min(90, s.w * 0.2) });
      } });
    X.stages.push(plan);
    const chD = stageChart(X), chP = paperChart(X, { maxH: 240 }), chO = paperChart(X, { maxH: 240 }), chT = paperChart(X, { maxH: 280 });
    const note = h('p', { class: 'small', id: 'mlc-inv-note', text: 'Sweeps the weight of organ 1 and draws the coverage the target keeps.' }), more = figures(X, 'More of this plan');
    const COLS = [{ key: 'n', label: 'Beams', num: true, rowHeader: true }, { key: 'f', label: 'Objective', num: true }, { key: 'v', label: 'Target V95 %', num: true }, { key: 'c', label: 'Target CV %', num: true }, { key: 'm', label: 'Organ 1 mean %', num: true }, { key: 'r', label: 'Roughness', num: true }];
    const table = BL.ui.table({ id: 'mlc-inv-table', caption: 'Plan quality against the number of beams', columns: COLS, rows: [], empty: 'Not run yet.' });
    const tradeBtn = BL.ui.button({ id: 'mlc-trade', label: 'Trade-off curve', size: 'small', onClick: () => startJob('trade', tradeBtn) }), studyBtn = BL.ui.button({ id: 'mlc-beamstudy', label: 'Beam-number study', size: 'small', onClick: () => startJob('beams', studyBtn) });
    X.panes([{ id: 'plan', title: 'Dose (white: target, other outlines: organs)', short: 'Dose', el: cv, caption: 'Parallel beams, 2D slice, 18 cm across.' }, { id: 'dvh', title: 'Dose-volume histograms', short: 'DVH', el: chD.box }]);
    wb.trace({ chart: chD });
    chT.set({ x: { label: 'organ 1 mean dose (% of prescription)' }, y: { label: 'target D95 (% of prescription)', min: 50, max: 105 }, series: [], empty: 'Press “Trade-off curve” to draw it.', label: 'Trade-off between target coverage and organ dose' });
    panels(X, [BL.ui.panel('Fluence of one beam', chP.box, {}), BL.ui.panel('Objective value', chO.box, {}), BL.ui.panel('Trade-off: target coverage against organ 1 dose', [note, chT.box], { actions: [tradeBtn] }), BL.ui.panel('Number of beams', [h('p', { class: 'small', text: 'Runs the same objective with 2, 3, 5, 7 and 9 beams.' }), table], { actions: [studyBtn] }), more.el,
      about('What this shows', ['The slice has a target, one or two organs at risk and normal tissue. Each beam is a row of beamlets whose weights (the fluence) the optimiser chooses. The dose in a pixel is the sum over beamlets of weight times a pixel-beamlet factor: the overlap of the pixel with the beamlet, widened by scatter, attenuated with depth. The objective is a sum of quadratic penalties over pixels: the target is penalised for being under the prescription or more than 5% over it; an organ is penalised only for dose above its limit; normal tissue is penalised above half the prescription. The weights say how much each term matters, so they set the trade-off. The optimiser is projected gradient descent: step down the gradient, set negative weights to zero (a beam cannot remove dose), and accept a step only if the objective falls. So the objective never rises.', 'Why the fluence is noisy: many different fluence patterns give almost the same dose, because the beams overlap and the dose blurs them. The optimiser is free to choose any of them, and the high-frequency parts of the pattern are cheap in dose and slow to settle, so they are left as noise. A penalty on the difference between neighbouring beamlets (the smoothing slider) removes the noise at a small cost in the objective. Smooth fluence is also easier to deliver with leaves. Turn smoothing to zero and run for a few hundred iterations to see it.'])]);

    // Run and the two studies are computations in frame slices (ui.loop): they go on under paused or reduced motion, which then see
    // only the end, and rest while the page is hidden. The page also runs by itself when it opens and after a change; such a run
    // ends quietly (no move of the focus), a run the trainee started ends as every run does.
    // the icon carries the button where the bar has no room for its word
    const label = () => runBtn.setLabel(running ? 'Pause' : 'Run', running ? 'pause' : 'play');
    const share = () => 'Iteration ' + st.opt.iter + ' of ' + pi.iters;
    function busyNow() {
      if (job) wb.busy(true, { label: job.name, value: job.i, max: job.n, by: job.by, text: job.name + ': ' + job.i + ' of ' + job.n });
      else if (running) wb.busy(true, { label: 'Optimisation', value: st.opt.iter, max: pi.iters, stop: true, text: share() });
    }
    // the end of the run line: done says so and stores the curve; said is the sentence
    function rest(done, said) { if (job || running) { busyNow(); return; } wb.busy(false, done ? { say: said } : { done: false }); status(X, st && st.opt ? share() : ''); }
    function wake() { if (!loop) loop = BL.ui.loop(tick, { host: wb.stageEl, busy: () => running || !!job }); else loop.wake(); }
    function go() { running = true; label(); busyNow(); wake(); }
    function tick(ts, f) {
      if (job) jobStep();
      if (running) {
        if (st.opt.iter < pi.iters) { const n = st.opt.iter; st.opt.step(Math.min(3, pi.iters - n)); if (st.opt.iter === n) running = false; }
        if (st.opt.iter >= pi.iters) running = false;
        if (running) { if (f.draw) draw(true); busyNow(); }
        else {
          const by = mine, s = M.planStats(st.P, st.opt.D), said = 'Optimisation finished: target V95 ' + pct(s[0].v95, 1) + ' %, organ 1 mean dose ' + pct(s[1].mean, 0) + ' %.';
          mine = false; label(); draw(true); rest(by, said); if (!by && X.ran) say(said); X.ran = true;
        }
      }
      if (!running && !job && loop) { loop.off(); loop = null; }
    }
    X.stop = () => { running = false; job = null; if (loop) loop.off(); loop = null; if (wb.root.isConnected) wb.busy(false, { done: false }); };
    function setProblem() {
      st.P = M.makeProblem(st.pat, st.infl, { wO: [pi.w1, pi.w2], limO: [pi.lim1 / 100, pi.lim2 / 100], wN: pi.wN, lam: pi.lam * 0.002 });
      const x = st.opt ? st.opt.x : new Float64Array(st.infl.nc).fill(0.05);
      st.opt = M.optimiser(st.P, x); st.opt.iter = 0; draw(true);
      mine = false; go();
    }
    function flat() { st.opt = M.optimiser(st.P, new Float64Array(st.infl.nc).fill(0.05)); st.opt.iter = 0; }
    function rebuild() { const pat = M.makePatient(pi.scenario); st = { pat: pat, infl: M.buildInfluence(pat, pi.nb, {}), opt: null }; setProblem(); }
    function draw(quiet) {
      const o = st.opt, P = st.P, infl = st.infl, D = o.D, stt = M.planStats(P, D), tg = stt[0], oars = stt.filter(s => s.role === 'oar');
      plan.redraw();
      strip(X, [['Target coverage, V95', pct(tg.v95, 1), '%', 'of the target at 95% dose or more'], ['Target dose, D95', pct(tg.d95, 0), '%', 'of the prescription'], ['Organ 1 mean dose', pct(oars[0].mean, 0), '%', 'of the prescription'], ['Organ 1 above limit', pct(oars[0].vlim, 0), '%', 'of the organ, limit ' + pi.lim1 + '%'], ['Iterations', String(o.iter), '', 'a run stops at ' + pi.iters]], quiet);
      const items = [['Objective', o.f.toExponential(2), ''], ['Target homogeneity (CV)', pct(tg.cv, 1), '%', 'SD over mean'], ['Fluence roughness', fmt.fix(M.roughness(o.x, infl.nk, infl.nb), 2), '', 'beamlet to beamlet']];
      oars.slice(1).forEach((s, i) => { items.push(['Organ ' + (i + 2) + ' mean dose', pct(s.mean, 0), '%', 'of the prescription']); items.push(['Organ ' + (i + 2) + ' above limit', pct(s.vlim, 0), '%', 'of the organ, limit ' + pi.lim2 + '%']); });
      more.set(items);
      const dm = 1.4, series = [{ name: 'Target', color: '--s1', pts: M.dvh(D, P.st[0].q, dm) }];
      let k = 1; for (let i = 1; i < P.st.length - 1; i++) series.push({ name: 'Organ ' + (k++), color: i === 1 ? '--s2' : '--s3', pts: M.dvh(D, P.st[i].q, dm) });
      series.push({ name: 'Normal tissue', color: '--s4', pts: M.dvh(D, P.st[P.st.length - 1].q, dm), dash: [4, 3] });
      chD.set({ x: { label: 'dose (fraction of prescription)', min: 0, max: dm }, y: { label: 'volume (%)', min: 0, max: 100 }, series: series, label: 'Dose-volume histograms' });
      const b = Math.min(infl.nb - 1, pi.beam), pts = []; for (let kk = 0; kk < infl.nk; kk++) pts.push([(kk - (infl.nk - 1) / 2) * infl.bw, o.x[b * infl.nk + kk]]);
      chP.set({ x: { label: 'position across the beam (cm), beam at ' + fmt.fix(infl.angles[b], 0) + ' degrees' }, y: { label: 'beamlet weight', min: 0 }, series: [{ name: 'Fluence', color: '--s1', pts: pts, type: 'step' }], label: 'Fluence profile of the chosen beam' });
      chO.set({ x: { label: 'iteration' }, y: { label: 'objective', log: true, decades: 4 }, series: [{ name: 'Objective', color: '--s1', pts: o.hist.map((v, i) => [i, Math.max(v, 1e-12)]) }], label: 'Objective value against iteration' });
      X.snap = { stats: stt, f: o.f };
    }
    // a study runs one plan a frame, so the page stays responsive
    function startJob(kind, by) {
      if (job) return;
      if (kind === 'trade') job = { kind: 'trade', name: 'Trade-off curve', ws: [0.03, 0.1, 0.3, 1, 3, 10, 30, 100], i: 0, n: 8, pts: [], nb: pi.nb, x: Float64Array.from(st.opt.x), by: by };
      else { job = { kind: 'beams', name: 'Beam-number study', nbs: [2, 3, 5, 7, 9], i: 0, n: 5, rows: [], by: by }; table.setRows([]); }
      busyNow(); wake();
    }
    function jobStep() {
      const J = job;
      if (J.kind === 'trade') {
        if (J.nb !== pi.nb) Object.assign(J, { nb: pi.nb, i: 0, pts: [], x: Float64Array.from(st.opt.x) });      // another number of beams is another plan: the curve starts again
        const w = J.ws[J.i++], P = M.makeProblem(st.pat, st.infl, { wO: [w, pi.w2], limO: [pi.lim1 / 100, pi.lim2 / 100], wN: pi.wN, lam: pi.lam * 0.002 }), o = M.optimiser(P, J.x);
        o.step(150); J.x = o.x; const s = M.planStats(P, o.D); J.pts.push([100 * s[1].mean, 100 * s[0].d95, w]);
        chT.set({ x: { label: 'organ 1 mean dose (% of prescription)' }, y: { label: 'target D95 (% of prescription)', min: 50, max: 105 }, series: [{ name: 'Weight sweep', color: '--s1', pts: J.pts.map(p => [p[0], p[1]]) }], label: 'Trade-off between target coverage and organ dose' });
        note.textContent = 'Organ 1 weight swept from 0.03 to 100 (' + J.i + ' of ' + J.ws.length + ' done, 150 iterations each, warm start). Points to the left spare the organ and lose coverage.';
      } else {
        const nb = J.nbs[J.i++], pat = st.pat, infl = M.buildInfluence(pat, nb, {}), P = M.makeProblem(pat, infl, { wO: [pi.w1, pi.w2], limO: [pi.lim1 / 100, pi.lim2 / 100], wN: pi.wN, lam: pi.lam * 0.002 }), o = M.optimise(P, new Float64Array(infl.nc).fill(0.05), 200), s = M.planStats(P, o.D);
        J.rows.push({ n: String(nb), f: o.f.toExponential(2), v: pct(s[0].v95, 0), c: pct(s[0].cv, 1), m: pct(s[1].mean, 0), r: fmt.fix(M.roughness(o.x, infl.nk, nb), 2) });
        table.setRows(J.rows.slice());
      }
      if (J.i >= J.n) { job = null; if (J.by) J.by.removeAttribute('aria-disabled'); rest(false); say(J.name + ' finished.'); } else busyNow();
    }
    X.last = null; rebuild();
  }

  // ======================================================================================================
  // topic 5: arcs
  // ======================================================================================================
  function tabVmat(X) {
    const wb = X.wb, pv = S.vmat, upd = k => v => { pv[k] = v; save(); update(); };
    const cpBox = slider('mlc-vcp', 'Control point shown', 0, 47, 1, () => pv.cp, upd('cp'), '', 0);
    X.dock([BL.ui.group('Arc', [slider('mlc-vmod', 'Modulation', 0, 1, 0.05, () => pv.mod, upd('mod'), '', 2), slider('mlc-vncp', 'Control points', 8, 48, 1, () => pv.ncp, upd('ncp'), '', 0),
      slider('mlc-vmu', 'Arc monitor units', 50, 600, 10, () => pv.MU, upd('MU'), 'MU', 0), cpBox], { id: 'mlc-arc-group' }),
      fold('Machine limits', [slider('mlc-vgantry', 'Maximum gantry speed', 1, 8, 0.5, () => pv.gantryMax, upd('gantryMax'), 'deg/s', 1),
        slider('mlc-vdr', 'Maximum dose rate', 100, 1000, 50, () => S.mach.doseRate, v => { S.mach.doseRate = v; save(); update(); }, 'MU/min', 0),
        slider('mlc-vleaf', 'Maximum leaf speed', 0.2, 6, 0.1, () => S.mach.leafMax, v => { S.mach.leafMax = v; save(); update(); }, 'cm/s', 1)], { id: 'mlc-arclim-group', open: true })]);
    let cps = null; const ci = () => Math.min(cps.length - 1, pv.cp), WORDS = 'Opening at the chosen control point';
    const here = () => 'Control point ' + ci() + ' of ' + (cps.length - 1) + ', gantry ' + fmt.fix(cps[ci()].ang, 1) + ' degrees, ' + fmt.fix(cps[ci()].mu, 1) + ' MU so far, opening ' + fmt.fix(M.apertureShape(cps[ci()].a, cps[ci()].b, S.geo.leafW).area, 1) + ' cm²';
    let far = 0;                                 // the farthest leaf tip of the arc: the picture keeps one scale from control point to control point
    const V = bevStage(X, 'mlc-vbev', { label: WORDS, reach: () => far, keys: 'Left and Right step through the arc, Home and End go to its first and last control point.', get: () => (cps ? { a: cps[ci()].a, b: cps[ci()].b, leafW: S.geo.leafW, jaw: S.mach.jaw } : { a: [0], b: [0], leafW: S.geo.leafW, jaw: S.mach.jaw }), describe: () => (cps ? here() + '.' : ''),
      onKey(ev) {
        const k = ev.key; if (ev.ctrlKey || ev.altKey || ev.metaKey) return false;
        const to = k === 'ArrowLeft' ? ci() - 1 : k === 'ArrowRight' ? ci() + 1 : k === 'Home' ? 0 : k === 'End' ? cps.length - 1 : null; if (to === null) return false;
        cpBox.set(clamp(to, 0, cps.length - 1), true); say(here() + '.'); return true;
      } });
    X.offs.push(BL.ui.keys.describe({ id: 'mlc-vbev-step', keys: ['ArrowLeft', 'ArrowRight', 'Home', 'End'], label: 'Step to the control point before or after (Home and End: the first and the last)', where: WORDS }));
    const chL = stageChart(X), chA = stageChart(X), more = figures(X, 'What sets the time');
    const table = BL.ui.table({ id: 'mlc-cp-table', caption: 'Control points of the arc', long: true, columns: [{ key: 'i', label: 'CP', num: true, rowHeader: true }, { key: 'a', label: 'Angle (deg)', num: true }, { key: 'mu', label: 'MU so far', num: true }, { key: 'ar', label: 'Area (cm²)', num: true }, { key: 'p', label: 'Perimeter (cm)', num: true }, { key: 'mv', label: 'Leaf move (cm)', num: true }, { key: 't', label: 'Time (s)', num: true }, { key: 'by', label: 'Held by' }], rows: [] });
    X.panes([{ id: 'bev', title: WORDS, short: 'Opening', el: V.el }, { id: 'limits', title: 'Percent of each limit', short: 'Limits', el: chL.box }, { id: 'area', title: 'Opening area', short: 'Area', el: chA.box }]);
    wb.trace({ chart: chL });
    panels(X, [more.el, BL.ui.panel('Control points', table, { span: 'all' }), about('Limits, time and complexity', ['An arc is a list of control points. Each has a gantry angle, the monitor units delivered so far, and a leaf position for every leaf. Between two control points everything changes at a steady rate, and the machine takes the longest of three times: the gantry needs the angle change divided by its top speed; the dose rate needs the monitor units divided by its top rate; the leaves need the largest leaf move divided by their top speed. The slowest of the three sets that interval, and the chart shows how close each limit is, as a percentage of its maximum. A plan that asks for many MU per degree is held by the dose rate; one whose leaves move a long way between control points is held by the leaf speed; otherwise the gantry speed sets the arc time.', 'Modulation complexity index (defined here, not a published score): for each opening, the shape term is perimeter squared divided by 4 pi times the area, which is 1 for a circle and larger for narrow or ragged openings; it is averaged over control points weighted by the MU of each. The motion term is the mean over control points of the largest leaf move to the next control point, divided by the mean width of the open leaf pairs. The index is shape x (1 + motion). A larger value means smaller, more ragged openings and bigger leaf moves, which are harder to deliver and to calculate accurately. Other published definitions exist (see the reading list).'])]);
    function update() {
      const mach = { gantryMax: pv.gantryMax, doseRateMax: S.mach.doseRate, leafMax: S.mach.leafMax };
      cps = M.makeArc({ ncp: pv.ncp, mod: pv.mod, MU: pv.MU, leafW: S.geo.leafW, rows: NR }); far = cps.reduce((m, q) => Math.max(m, Math.max.apply(null, Array.from(q.a, Math.abs)), Math.max.apply(null, Array.from(q.b, Math.abs))), 0);
      const del = M.arcDelivery(cps, mach), cx = M.complexity(cps, S.geo.leafW); X.last = { cps: cps, del: del, cx: cx };
      const cn = del.count, slow = Math.abs(del.time - del.idealTime) < 1e-6 * del.time ? 0 : del.time / del.idealTime - 1, at = ci();
      if (S.mach.doseRate < DEFAULT.mach.doseRate || pv.MU > DEFAULT.vmat.MU) W3.step('mlc-arc-limit', 0);     // the trainee lowered the dose rate or raised the MU
      if (cn.doserate > cn.gantry && cn.doserate > cn.leaf) { W3.step('mlc-arc-limit', 1); W3.done('mlc-arc-limit', { stars: 1 + (slow > 0.1 ? 1 : 0) + (slow > 0.5 ? 1 : 0), value: 100 * slow, unit: '%' }); } else W3.prog('mlc-arc-limit', Math.min(0.9, cn.doserate / Math.max(1, cn.gantry + cn.leaf + cn.doserate)));
      V.st.redraw(); V.st.say(); status(X, here());
      strip(X, [['Arc delivery time', fmt.fix(del.time, 1), 's', 'gantry alone: ' + fmt.fix(del.idealTime, 1) + ' s'], ['Slowed by the limits', pct(slow, 0), '%', 'over the gantry alone'], ['Complexity index', fmt.fix(cx.mci, 2), '', 'shape and motion'], ['Shape term', fmt.fix(cx.shape, 2), '', 'a circle gives 1'], ['Motion term', fmt.fix(cx.motion, 2), '', 'leaf move over opening']]);
      more.set([['Gantry limit alone', fmt.fix(del.idealTime, 1), 's', 'the least time for this arc'], ['Intervals set by: gantry', String(cn.gantry), '', 'of ' + del.rows.length], ['Set by: dose rate', String(cn.doserate), '', 'of ' + del.rows.length], ['Set by: leaves', String(cn.leaf), '', 'of ' + del.rows.length]]);
      const a = [], b = [], c = [], mark = [{ x: cps[at].ang, label: 'CP ' + at }];
      del.rows.forEach(r => { const ang = cps[r.i].ang; a.push([ang, 100 * r.gantry / mach.gantryMax]); b.push([ang, 100 * r.doseRate / mach.doseRateMax]); c.push([ang, 100 * r.leaf / mach.leafMax]); });
      chL.set({ x: { label: 'gantry angle (degrees)' }, y: { label: 'percent of each limit', min: 0, max: 105 }, series: [{ name: 'Gantry speed', color: '--s1', pts: a }, { name: 'Dose rate', color: '--s2', pts: b }, { name: 'Leaf speed', color: '--s3', pts: c }], marks: mark, label: 'Gantry speed, dose rate and leaf speed as percent of their limits' });
      chA.set({ x: { label: 'gantry angle (degrees)' }, y: { label: 'opening area (cm²)', min: 0 }, series: [{ name: 'Area', color: '--s4', pts: cps.map(cp => [cp.ang, M.apertureShape(cp.a, cp.b, S.geo.leafW).area]) }], marks: mark, label: 'Opening area against gantry angle' });
      table.setRows(cps.map((cp, i) => { const sh = M.apertureShape(cp.a, cp.b, S.geo.leafW), r = del.rows[i]; return { key: String(i), i: String(i), a: fmt.fix(cp.ang, 1), mu: fmt.fix(cp.mu, 1), ar: fmt.fix(sh.area, 1), p: fmt.fix(sh.perim, 1), mv: r ? fmt.fix(r.trav, 2) : '–', t: r ? fmt.fix(r.t, 2) : '–', by: r ? { gantry: 'gantry', doserate: 'dose rate', leaf: 'leaves' }[r.limit] : '–' }; }));
    }
    update();
  }

  // ======================================================================================================
  // topic 6: verification
  // ======================================================================================================
  const CRIT = { '3-3': [3, 0.3, '3% / 3 mm'], '2-2': [2, 0.2, '2% / 2 mm'], '1-1': [1, 0.1, '1% / 1 mm'] };
  function tabVerify(X) {
    const wb = X.wb, pv = S.ver, upd = k => v => { pv[k] = v; save(); update(); };
    const ctl = [SEG('mlc-err', 'Injected error', [['none', 'None'], ['bank', 'Bank offset'], ['stuck', 'Stuck leaf'], ['trans', 'Transmission']], pv.err, v => { pv.err = v; save(); X.rebuild('mlc-err'); })];
    if (pv.err === 'bank') ctl.push(slider('mlc-errsize', 'Bank B offset', -0.5, 0.5, 0.05, () => pv.size, upd('size'), 'cm', 2));
    if (pv.err === 'stuck') ctl.push(slider('mlc-errrow', 'Row with the stuck leaf', 1, NR, 1, () => pv.row + 1, v => upd('row')(v - 1), '', 0), SEG('mlc-errbank', 'Which bank', [['A', 'Bank A'], ['B', 'Bank B']], pv.bank, upd('bank')), slider('mlc-errfrac', 'Sticks after this fraction of the MU', 0, 1, 0.05, () => (pv.frac !== undefined ? pv.frac : 0.3), upd('frac'), '', 2));
    if (pv.err === 'trans') ctl.push(slider('mlc-errtrans', 'Transmission, times the nominal', 1, 8, 0.5, () => (pv.tmul || 4), upd('tmul'), '×', 1));
    if (pv.err === 'none') ctl.push(h('p', { class: 'ui-hint', text: 'No error is injected: the two fluences are the same and every point passes.' }));
    X.dock([BL.ui.group('The error', ctl, { id: 'mlc-err-group' }),
      fold('Gamma criteria', [SEG('mlc-crit', 'Criterion', Object.keys(CRIT).map(k => [k, CRIT[k][2]]), pv.crit, upd('crit')), check('mlc-global', 'Global normalisation (otherwise local)', () => pv.global, upd('global')), slider('mlc-thr', 'Threshold: ignore points below, of the maximum', 0, 30, 1, () => pv.thr, upd('thr'), '%', 0)], { id: 'mlc-crit-group', open: true })]);
    let lastG = null; const over = (c, s) => { if (lastG) rowMark(lastG, Math.min(NR - 1, S.seq.row))(c, s); };
    const cG = mapStage(X, 'mlc-img-gamma', 'Gamma map', { over: over, describe: () => { const o = X.last && X.last.out && X.last.out[pv.crit]; return o ? 'Gamma at ' + CRIT[pv.crit][2] + ': ' + pct(o.pass, 1) + '% of ' + o.n + ' points pass, the largest is ' + M.gammaText(o.max, o.cap) + '.' : ''; } });
    const cR = mapStage(X, 'mlc-img-ref', 'Planned fluence', { over: over }), cM = mapStage(X, 'mlc-img-meas', 'Measured fluence', { over: over }), chD = stageChart(X);
    X.panes([{ id: 'gamma', title: 'Gamma (red: above 1)', short: 'Gamma', el: cG.el }, { id: 'planned', title: 'Planned', short: 'Planned', el: cR.el }, { id: 'measured', title: 'Measured', short: 'Measured', el: cM.el }, { id: 'row', title: 'Along the row', short: 'Row', el: chD.box }]);
    wb.trace({ chart: chD });
    wb.predictSlot(W3.predict({ id: 'mlc-pred-ver', prompt: 'For the error injected now, what share of points will pass at 3 % / 3 mm?', unit: '%', tolerance: 5, format: v => fmt.fix(v, 1) },
      () => (X.last && X.last.out ? 100 * X.last.out['3-3'].pass : NaN), (v, a) => { W3.pred.ver = { v: v, a: a }; W3.step('mlc-catch-stuck', 0); verCheck(); }));
    function verCheck() {
      const o = X.last && X.last.out; if (!o || pv.err !== 'stuck') return;
      W3.step('mlc-catch-stuck', 1);
      if (o[pv.crit].pass < 0.95) { const pr = W3.pred.ver; W3.step('mlc-catch-stuck', 2); W3.done('mlc-catch-stuck', { stars: 1 + (pr && Math.abs(pr.v - pr.a) <= 5 ? 1 : 0) + (o['3-3'].pass >= 0.95 ? 1 : 0), value: 100 * o[pv.crit].pass, unit: '%' }); }
    }
    const table = BL.ui.table({ id: 'mlc-ver-table', caption: 'Pass rate at each criterion', columns: [{ key: 'c', label: 'Criterion', rowHeader: true }, { key: 'p', label: 'Pass rate (%)', num: true }, { key: 'r', label: 'Result' }], rows: [] });
    panels(X, [BL.ui.panel('Which criteria find it', table, {}), BL.ui.panel('What is compared', h('p', { text: 'The plan is the sliding-window delivery from the sequencing tab (its pattern, leaf model and corrections). The "measured" fluence is the same delivery with the error.' }), {}), about('How gamma works', ['For every point of the planned fluence, gamma is the smallest value, over all points of the measured fluence within reach, of the square root of (distance / distance-to-agreement)² + (dose difference / dose tolerance)². A point passes when gamma is 1 or less: some measured point is close enough in space and dose. A bank offset moves every edge, so it is found by tight distance criteria; a stuck leaf is a large error confined to one row, which a 3 mm distance tolerance can hide when the neighbouring rows are similar (compare the criteria in the table); a transmission error is a small error over a large area, so it is found by a tight dose tolerance. A loose criterion hides errors that a tight one finds, and a tight one on a noisy measurement fails good plans. Local protocols set the criteria and the action level; TG-218 gives the usual practice for IMRT measurement-based QA. The 2D image here has no measurement noise, which a real detector array does.'])]);
    function errOf() {
      if (pv.err === 'bank') return { bankOff: pv.size };
      if (pv.err === 'stuck') return { stuck: { row: pv.row, bank: pv.bank, frac: pv.frac !== undefined ? pv.frac : 0.3 } };
      if (pv.err === 'trans') return { tScale: pv.tmul || 4 };
      return {};
    }
    const maxDiff = (a, b) => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; };
    function update() {
      const D = derived(), G = D.G, base = Object.assign({}, S.seq, { mode: 'sliding', gapErr: 0, tScale: 1 }), ref = computeSeq(D, base), meas = computeSeq(D, base, errOf());
      lastG = G; let mx = 0; for (const v of ref.F) if (v > mx) mx = v;
      const out = {};
      for (const k of Object.keys(CRIT)) out[k] = M.gamma2D(ref.F, meas.F, G, { dta: CRIT[k][1], dpct: CRIT[k][0], global: pv.global, threshold: pv.thr / 100 });
      const g = out[pv.crit], pass = g.pass, ok = pass >= 0.95; X.last = { out: out };
      cR.set(flu(G, ref.F), { map: 'dose', lo: 0, hi: mx, unit: 'MU' }); cM.set(flu(G, meas.F), { map: 'dose', lo: 0, hi: mx, unit: 'MU' }); cG.set(flu(G, g.gam), { map: 'gamma', lo: 0, hi: 2, unit: 'gamma' });
      status(X, 'Tolerance used here: 95%, the tolerance limit of TG-218 (its action limit is 90%). Your local protocol sets the real ones.', { kind: ok ? 'good' : 'bad', text: (ok ? 'Pass: ' : 'Fail: ') + pct(pass, 1) + '% of points below 1' }, 'mlc-ver-chip');
      strip(X, [['Pass rate', pct(pass, 1), '%', 'at ' + CRIT[pv.crit][2] + ', against 95%', { state: ok ? 'good' : 'bad', stateLabel: ok ? 'Pass' : 'Fail' }], ['Largest gamma', M.gammaText(g.max, g.cap), '', 'over the points compared'], ['Largest dose difference', fmt.fix(maxDiff(ref.F, meas.F), 2), 'MU', 'measured against planned'], ['Points compared', String(g.n), '', 'at or above the threshold']]);
      const row = Math.min(NR - 1, S.seq.row), iy = Math.floor((row + 0.5) * G.sub), a = [], b = [], dd = [];
      for (let i = 0; i < G.nx; i++) { const x = G.x0 + (i + 0.5) * G.dx; a.push([x, ref.F[iy * G.nx + i]]); b.push([x, meas.F[iy * G.nx + i]]); dd.push([x, meas.F[iy * G.nx + i] - ref.F[iy * G.nx + i]]); }
      chD.set({ x: { label: 'x (cm), row ' + (row + 1) }, y: { label: 'fluence (MU)' }, series: [{ name: 'Planned', color: '--s1', pts: a }, { name: 'Measured', color: '--s2', pts: b }, { name: 'Difference', color: '--s3', pts: dd, dash: [4, 3] }], label: 'Planned and measured fluence along one row' });
      table.setRows(Object.keys(CRIT).map(k => ({ key: k, c: CRIT[k][2], p: pct(out[k].pass, 1), r: h('span', { class: 'chip ' + (out[k].pass >= 0.95 ? 'good' : 'bad'), text: out[k].pass >= 0.95 ? 'pass' : 'fail' }) })));
      verCheck();
    }
    update();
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
  // a published value as it is listed: when it lies outside the range of the page's control, the value used is said too
  const tookText = (v, used, lo, hi, d, unit) => fmt.fix(v, d) + unit + (Math.abs(v - used) > 1e-9 ? ' (this page takes ' + fmt.sig(lo, 3) + ' to ' + fmt.sig(hi, 3) + unit + '; ' + fmt.fix(used, d) + unit + ' is used)' : '');
  // applies a record to the leaf settings; returns what was set and what the record does not give
  function applyMachine(id) {
    const r = { id: id, set: [], missing: [], notes: [], refs: [], model: '' };
    if (!id || id === 'generic') { S.geo = Object.assign({}, DEFAULT.geo); S.mach.leafMax = DEFAULT.mach.leafMax; S.mach.interdig = DEFAULT.mach.interdig; S.machine = 'generic'; r.model = 'Generic teaching MLC'; r.notes.push('The page’s own typical values.'); return r; }
    const parts = id.split('~'), m = BL.machines && BL.machines.get(parts[0]), rec = m && m.mlc && (parts[1] === 'alt' ? m.mlc.alternative : m.mlc);
    if (!rec) { r.notes.push('This machine has no MLC record.'); return r; }
    S.machine = id; r.model = m.vendor + ' ' + m.model + ', ' + rec.model; r.refs = (rec.source || []).slice();
    const widths = [0.25, 0.5, 1];
    if (isNum(rec.widthAtIso)) { const w = widths.reduce((a, b) => (Math.abs(b - rec.widthAtIso) < Math.abs(a - rec.widthAtIso) ? b : a)); S.geo.leafW = w; r.set.push('leaf width ' + fmt.fix(rec.widthAtIso * 10, 2) + ' mm' + (Math.abs(w - rec.widthAtIso) > 1e-9 ? ' (the page offers 2.5, 5 and 10 mm; ' + fmt.fix(w * 10, 1) + ' mm is used)' : '')); } else r.missing.push('leaf width');
    if (isNum(rec.endRadius)) { S.geo.R = clamp(rec.endRadius, 3, 40); r.set.push('leaf end radius ' + tookText(rec.endRadius, S.geo.R, 3, 40, 1, ' cm')); } else r.missing.push('leaf end radius');
    if (isNum(rec.transmission)) { S.geo.tIntra = clamp(rec.transmission, 0.3, 4); r.set.push('transmission ' + tookText(rec.transmission, S.geo.tIntra, 0.3, 4, 2, '%')); } else r.missing.push('transmission');
    if (isNum(rec.thickness) && rec.thicknessUnit === 'cm') { S.geo.T = clamp(rec.thickness, 4, 9); r.set.push('leaf height ' + tookText(rec.thickness, S.geo.T, 4, 9, 2, ' cm')); }
    if (isNum(rec.maxSpeed)) { S.mach.leafMax = clamp(rec.maxSpeed, 0.2, 6); r.set.push('leaf speed ' + tookText(rec.maxSpeed, S.mach.leafMax, 0.2, 6, 1, ' cm/s')); } else r.missing.push('maximum leaf speed');
    if (typeof rec.interdigitation === 'boolean') { S.mach.interdig = rec.interdigitation; r.set.push('interdigitation ' + (rec.interdigitation ? 'allowed' : 'not allowed')); }
    if (isNum(rec.dlg)) r.notes.push('Recorded dosimetric leaf gap: ' + fmt.fix(rec.dlg, 2) + ' mm. This page works its own DLG out from the leaf end (see the collimator page), so the recorded value is for comparison and is not set.');
    if (rec.dlgNote) r.notes.push(rec.dlgNote);
    return r;
  }
  function machineGroup() {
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
    const load = BL.ui.button({ id: 'mlc-machine-load', label: 'Load its MLC parameters', icon: 'download', size: 'small', onClick: () => { const r = applyMachine(sel.value); if (!fits(S.bev)) S.bev = null; save(); show(r); if (cur) cur.rebuild(); } });
    return BL.ui.group('Machine', [sel, load, note], { id: 'mlc-machine-group', collapsible: true });
  }

  // ======================================================================================================
  // your own data: two dose planes, and a measured fluence against the calculated one
  // ======================================================================================================
  const OWNKEY = { a: 'mlc-own-plane-a', b: 'mlc-own-plane-b', f: 'mlc-own-fluence' };
  const OWNUI = { keep: false };
  const recall = k => { try { return BL.importer.recall(OWNKEY[k]); } catch (e) { return null; } };
  function keepOn(k, res) { try { BL.importer.remember(OWNKEY[k], res, OWNUI.keep); } catch (e) { /* the page still works without storage */ } }
  const keptOwn = () => { try { return BL.importer.kept().some(k => Object.values(OWNKEY).indexOf(k.key) >= 0); } catch (e) { return false; } };
  // data from the load window. Its own "Keep this data" tick turns the switch of the page on, and the switch is for every plane loaded here
  function takeIn(k, res, keep) {
    if (keep && !OWNUI.keep) { OWNUI.keep = true; for (const other of Object.keys(OWNKEY)) { const r = other === k ? null : recall(other); if (r) keepOn(other, r); } }
    keepOn(k, res);
  }
  function clearOwn() { for (const k of Object.keys(OWNKEY)) { try { BL.importer.forget(OWNKEY[k]); } catch (e) { /* nothing kept */ } } }
  const infoOf = r => (r ? r.name + ': ' + (r.nx || r.width) + ' × ' + (r.ny || r.height) + ' points' + (r.spacing && r.spacing[0] ? ', ' + fmt.sig(r.spacing[0], 3) + ' mm' : ', spacing not given (1 mm assumed)') + (r.nz > 1 ? ', slice ' + (Math.floor(r.nz / 2) + 1) + ' of ' + r.nz : '') : 'nothing loaded');

  // the analysis half, shared by both pages. cfg: { id, state, unit, what, names: [reference, evaluated], emptyText,
  // data() -> { ref: plane, evl: Float64Array, notes: [strings] } | null }
  function compareBody(X, cfg) {
    const P = cfg.state, id = cfg.id, now = cfg.data(), has = !!now, wb = X.wb;
    const rowOf = ref => clamp(P.row >= 0 ? P.row : Math.floor(ref.ny / 2), 0, ref.ny - 1);      // the row of the profile: the middle one until the trainee names another
    const upd = k => v => { P[k] = v; save(); update(); };
    const mG = mapStage(X, id + '-img-gamma', 'Gamma map');
    const mR = has ? mapStage(X, id + '-img-ref', cfg.names[0]) : null, mE = has ? mapStage(X, id + '-img-evl', cfg.names[1]) : null, mD = has ? mapStage(X, id + '-img-diff', 'Difference: ' + cfg.names[1] + ' minus ' + cfg.names[0]) : null;
    const chA = has ? paperChart(X, { aspect: 0.45 }) : null, assume = h('div', { id: id + '-assume' });
    // without data the stage holds one empty picture and the line that says what to load
    X.panes(has ? [{ id: 'gamma', title: 'Gamma', el: mG.el, caption: 'The white line is gamma 1.' }, { id: 'ref', title: cfg.names[0], el: mR.el }, { id: 'evl', title: cfg.names[1], el: mE.el }, { id: 'diff', title: 'Difference', el: mD.el }]
      : [{ id: 'gamma', title: 'Gamma', el: mG.el, caption: h('span', { id: id + '-emptynote', text: cfg.emptyText }) }]);
    const ctl = [
      BL.ui.slider({ id: id + '-dd', label: 'Dose criterion', min: 0.5, max: 10, step: 0.5, value: P.dd, unit: '%', onChange: upd('dd') }),
      BL.ui.slider({ id: id + '-dta', label: 'Distance criterion', min: 0.5, max: 10, step: 0.5, value: P.dta, unit: 'mm', onChange: upd('dta') }),
      BL.ui.slider({ id: id + '-thr', label: 'Threshold: ignore points below, of the maximum', min: 0, max: 50, step: 1, value: P.thr, unit: '%', decimals: 0, onChange: upd('thr') }),
      BL.ui.toggle({ id: id + '-global', label: 'Global normalisation (otherwise local)', value: P.global, onChange: v => upd('global')(!!v) }),
      BL.ui.button({ id: id + '-teach', label: 'Set the teaching criteria (' + M.TEACH.dd + ' % / ' + M.TEACH.dta + ' mm, ' + M.TEACH.thr + ' % threshold)', size: 'small', kind: 'quiet', onClick: () => { Object.assign(P, { dd: M.TEACH.dd, dta: M.TEACH.dta, thr: M.TEACH.thr, global: true }); save(); X.rebuild(id + '-dd'); } })];
    if (has) ctl.push(BL.ui.number({ id: id + '-row', label: 'Row for the profile', min: 1, max: now.ref.ny, step: 1, value: rowOf(now.ref) + 1, empty: false, onChange: v => upd('row')(v - 1) }));
    const table = has ? BL.ui.table({ id: id + '-crit', caption: 'Pass rate at each criterion', columns: [{ key: 'c', label: 'Criterion', rowHeader: true }, { key: 'p', label: 'Pass rate (%)', num: true }, { key: 'r', label: 'Against ' + M.TEACH.pass + ' %' }], rows: [] }) : null;
    if (has) { wb.trace({ chart: chA }); panels(X, [BL.ui.panel('Profile', chA.box, { id: id + '-profile' }), BL.ui.panel('Which criteria pass', table, {}), BL.ui.panel('What this analysis assumes', assume, { span: 'all' })]); }
    function update() {
      const d = cfg.data();
      const HELP = 'The share of evaluated points with gamma of 1 or less. Compared here with ' + M.TEACH.pass + ' %, a teaching value; your local protocol sets the real limits.';
      if (!d) {
        mG.set(null);
        strip(X, [['Gamma pass rate', '—', '%', 'Awaiting input data', { id: id + '-pass', help: 'No comparison has been calculated. ' + cfg.emptyText }],
          ['Gamma criterion', P.dd + ' / ' + P.dta, '% / mm', P.global ? 'global normalisation' : 'local normalisation'],
          ['Dose threshold', String(P.thr), '%', 'of the reference maximum']], true);
        status(X, 'Awaiting input data: no gamma result yet'); X.last = { cmp: null }; return;
      }
      const r = M.comparePlanes(d.ref, d.evl, { dd: P.dd, dta: P.dta, thr: P.thr, global: P.global }), ok = r.ok, st = ok ? 'good' : 'bad', at = P.dd + ' % / ' + P.dta + ' mm';
      strip(X, [['Gamma pass rate', fmt.fix(100 * r.pass, 1), '%', 'against ' + M.TEACH.pass + ' % (teaching tolerance)', { id: id + '-pass', state: st, stateLabel: ok ? 'Pass' : 'Fail', help: HELP }], ['Largest gamma', M.gammaText(r.max, r.cap), '', 'at ' + at, { id: id + '-gmax' }],
        ['Largest difference', fmt.sig(r.maxDiff, 3), cfg.unit, 'against ' + cfg.names[0].toLowerCase().replace('plane a', 'plane A'), { id: id + '-dmax' }], ['Mean difference', fmt.sig(r.meanDiff, 3), cfg.unit, 'over points evaluated', { id: id + '-dmean' }], ['Points evaluated', String(r.n), '', 'threshold and above', { id: id + '-n' }]]);
      status(X, 'Teaching tolerance: ' + M.TEACH.pass + ' % of points', { kind: st, text: (ok ? 'Pass: ' : 'Fail: ') + fmt.fix(100 * r.pass, 1) + ' % of points with gamma of 1 or less, at ' + at + ' (' + (P.global ? 'global' : 'local') + ')' }, id + '-chip');
      const ref = d.ref, v = ref.v, mx = r.refMax || 1, dm = Math.max(1e-12, r.maxDiff);
      mR.set(gridOf(ref, v), { map: 'dose', lo: 0, hi: mx, unit: cfg.unit, iso: [0.5 * mx] }); mE.set(gridOf(ref, d.evl), { map: 'dose', lo: 0, hi: mx, unit: cfg.unit, iso: [0.5 * mx] });
      mD.set(gridOf(ref, r.diff), { map: 'diff', lo: -dm, hi: dm, unit: cfg.unit }); mG.set(gridOf(ref, r.gam), { map: 'gamma', lo: 0, hi: 2, unit: 'gamma', iso: [1] });
      const row = rowOf(ref), a = [], b = [], dd = [];
      for (let i = 0; i < ref.nx; i++) { const x = ref.x0 + i * ref.dx; a.push([x, v[row * ref.nx + i]]); b.push([x, d.evl[row * ref.nx + i]]); dd.push([x, r.diff[row * ref.nx + i]]); }
      chA.set({ x: { label: 'x', unit: 'cm' }, y: { label: cfg.what, unit: cfg.unit }, series: [{ name: cfg.names[0], color: '--s1', pts: a }, { name: cfg.names[1], color: '--s1', pts: b, dash: [5, 3] }, { name: 'Difference', color: '--s3', pts: dd, dash: [2, 3] }], label: 'Profile along row ' + (row + 1) + ': ' + cfg.names[0] + ' solid, ' + cfg.names[1] + ' dashed' });
      const big = ref.nx * ref.ny > 40000;
      table.setRows([[3, 3], [3, 2], [2, 2], [1, 1]].map(c => { const q = (c[0] === P.dd && c[1] === P.dta) ? r : (big ? null : M.comparePlanes(d.ref, d.evl, { dd: c[0], dta: c[1], thr: P.thr, global: P.global })); return { key: c.join('-'), c: c[0] + ' % / ' + c[1] + ' mm', p: q ? fmt.fix(100 * q.pass, 1) : '–', r: q ? (q.ok ? 'pass' : 'fail') : 'not run (large grid)' }; }));
      BL.clear(assume); for (const t of d.notes) assume.appendChild(prose(t));
      X.last = { cmp: r, ref: ref, evl: d.evl, notes: d.notes };
    }
    return { controls: ctl, update: update, has: has };
  }

  function dataPanel(X, slots) {
    const keepTg = BL.ui.toggle({ id: 'mlc-own-keep', label: 'Keep my data on this device', value: OWNUI.keep, help: 'Off: the data stays in this browser tab until you leave or reload. On: a copy is kept in this browser (not uploaded anywhere) so you can come back to it.', onChange: v => { OWNUI.keep = !!v; for (const k of Object.keys(OWNKEY)) { const r = recall(k); if (r) keepOn(k, r); } } });
    const clear = BL.ui.button({ id: 'mlc-own-clear', label: 'Clear my data', icon: 'close', kind: 'quiet', size: 'small', onClick: () => { clearOwn(); BL.toast('Your data was cleared.'); X.rebuild(); } });
    return BL.ui.group('Your data', [].concat(slots, [keepTg, clear, BL.importer.privacyNote()]), { id: 'mlc-data-group' });
  }

  // ---- two dose planes ----
  function tabOwnGamma(X) {
    const P = S.own;
    const slot = (k, label) => {
      const r = recall(k);
      return h('div', { class: 'stack' }, BL.ui.button({ id: 'mlc-own-load-' + k, label: (r ? 'Replace ' : 'Load ') + label, icon: 'plus', size: 'small', kind: r ? 'quiet' : undefined, onClick: () => BL.importer.open({ accept: ['dose', 'table'], title: 'Load ' + label,
        help: 'A DICOM RT Dose file or a table of one plane of dose in gray (a matrix, or x, y, dose columns). A three-dimensional file uses its middle slice.', sample: () => M.samplePlanes()[k],
        onData: res => { let q = res; if (q.kind === 'table') { try { q = BL.importer.gridFromTable(q, 'dose'); } catch (e) { BL.toast('That table could not be read as a plane.'); return; } } takeIn(k, q, res.keep); X.rebuild(); } }) }),
      h('p', { class: 'ui-hint', id: 'mlc-own-info-' + k, text: infoOf(r) }));
    };
    const data = () => {
      const a = recall('a'), b = recall('b'); if (!a || !b) return null;
      const pa = M.planeFromResult(a), pb = M.planeFromResult(b); if (!pa || !pb) return null;
      const rs = M.resamplePlane(pb, pa), notes = ['Both planes are read as absorbed dose in gray (DICOM RT Dose is in gray; a table is taken as gray as it stands, so convert centigray first).',
        rs.same ? 'The two planes share one grid, so nothing was interpolated.' : 'The grids differ: plane B was interpolated (bilinear) onto the grid of plane A by position' + (pa.spacingGiven && pb.spacingGiven ? '' : ', and a table without spacing is taken as 1 mm per point starting at 0') + (rs.outside ? '; ' + rs.outside + ' points of A lie outside B and count as zero dose' : '') + '.',
        (P.global ? 'Global: the dose tolerance is ' + P.dd + ' % of the maximum of plane A' : 'Local: the dose tolerance is ' + P.dd + ' % of plane A at each point') + '; points of A below ' + P.thr + ' % of its maximum are not evaluated. The search for the best match runs out to twice the distance criterion.',
        (pa.nz > 1 || pb.nz > 1) ? 'A three-dimensional file is compared on its middle slice only.' : 'Plane A is the reference; plane B is the evaluated plane.'];
      return { ref: pa, evl: rs.v, notes: notes };
    };
    const cb = compareBody(X, { id: 'mlc-own', state: P, unit: 'Gy', what: 'dose', names: ['Plane A', 'Plane B'], emptyText: 'Load two dose planes (DICOM RT Dose or tables), or press "Use both samples" to see the analysis on synthetic planes. Nothing leaves this browser.', data: data });
    X.wb.own(BL.ui.button({ id: 'mlc-own-sample', label: 'Use both samples', icon: 'grid', size: 'small', kind: cb.has ? 'quiet' : undefined, onClick: () => { const s = M.samplePlanes(); keepOn('a', s.a); keepOn('b', s.b); X.rebuild(); } }));
    X.dock([dataPanel(X, [slot('a', 'plane A (reference)'), slot('b', 'plane B (evaluated)')]), fold('Gamma criteria', cb.controls, { open: true })]);
    cb.update();
  }

  // ---- a measured fluence against the calculated one ----
  function tabOwnFluence(X) {
    const P = S.fl, D = derived(), cal = computeSeq(D, S.seq), G = D.G, calcPlane = { nx: G.nx, ny: G.ny, dx: G.dx, dy: G.dy, x0: G.x0 + G.dx / 2, y0: G.dy / 2, v: Float64Array.from(cal.F) };
    const r = recall('f');
    const load = BL.ui.button({ id: 'mlc-own-load-f', label: (r ? 'Replace the ' : 'Load a ') + 'measured fluence', icon: 'plus', size: 'small', kind: r ? 'quiet' : undefined, onClick: () => BL.importer.open({ accept: ['image', 'table'], title: 'Load a measured fluence',
      help: 'An image (DICOM RT Image or EPID image, TIFF, PNG) or a table of one 2D map. Set the pixel size below if the file does not give it.', sample: () => M.sampleMeasured(cal.F, G),
      onData: res => { let q = res; if (q.kind === 'table') { try { q = BL.importer.gridFromTable(q, 'image'); } catch (e) { BL.toast('That table could not be read as an image.'); return; } } takeIn('f', q, res.keep); X.rebuild(); } }) });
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
    const cb = compareBody(X, { id: 'mlc-fl', state: P, unit: 'MU', what: 'fluence', names: ['Calculated', 'Measured'], emptyText: 'Load a measured fluence (EPID image, film scan or table), or use the sample, to compare it with the fluence this page calculates for the current delivery. Nothing leaves this browser.', data: data });
    const upd = k => v => { P[k] = v; save(); cb.update(); };
    const setup = fold('Alignment and scale', [
      BL.ui.number({ id: 'mlc-fl-pixel', label: 'Pixel size (0 = from the file)', min: 0, max: 5, step: 0.1, value: P.pix, unit: 'mm', onChange: upd('pix') }),
      BL.ui.slider({ id: 'mlc-fl-sx', label: 'Shift of your image, x', min: -5, max: 5, step: 0.1, value: P.sx, unit: 'mm', onChange: upd('sx') }),
      BL.ui.slider({ id: 'mlc-fl-sy', label: 'Shift of your image, y', min: -5, max: 5, step: 0.1, value: P.sy, unit: 'mm', onChange: upd('sy') }),
      BL.ui.seg({ id: 'mlc-fl-norm', label: 'Normalise your image to the calculation by', items: [['max', 'Maximum'], ['mean', 'Mean above half'], ['none', 'Nothing']], value: P.norm, onChange: upd('norm') }),
      BL.ui.toggle({ id: 'mlc-fl-flip', label: 'Flip your image top to bottom', value: P.flip, onChange: v => upd('flip')(!!v) })], { open: true });
    X.wb.own(BL.ui.button({ id: 'mlc-fl-sample', label: 'Use the sample', icon: 'grid', size: 'small', kind: cb.has ? 'quiet' : undefined, onClick: () => { keepOn('f', M.sampleMeasured(cal.F, G)); X.rebuild(); } }));
    X.dock([dataPanel(X, [h('div', { class: 'stack' }, load, h('p', { class: 'ui-hint', id: 'mlc-own-info-f', text: infoOf(r) }))]), setup, fold('Gamma criteria', cb.controls, { open: true })]);
    cb.update();
  }

  // ======================================================================================================
  // the view
  // ======================================================================================================
  const TABS = [['col', 'Leaves', tabCol], ['seq', 'Sequencing', tabSeq], ['dose', 'Dose and gaps', tabDose], ['inv', 'Inverse plan', tabInv], ['vmat', 'Arcs', tabVmat], ['ver', 'Verify', tabVerify], ['own', 'Your planes', tabOwnGamma], ['fl', 'Your fluence', tabOwnFluence]];
  // one line under the stage: where to start on each page
  const TRY = { col: 'choose “Dosimetric leaf gap” under View, predict the gap, then change the leaf end radius and watch it fall.', seq: 'pick “Concave target”, then switch between sliding window and step and shoot and compare the error and the beam-on time.',
    dose: 'predict what a 1 mm gap error does to a 1 cm gap, check it, then find the gap error that costs 3 %.', inv: 'press Run and watch the organ dose fall; then raise the organ 1 weight and see what the target coverage pays.',
    vmat: 'lower the maximum dose rate until the “Held by” column changes from gantry to dose rate.', ver: 'choose “Stuck leaf” and tighten the gamma criterion until the plan fails.',
    own: 'load two dose planes, or use the samples, to see gamma between them.', fl: 'load a measured fluence, or use the sample, to compare it with the calculation.' };
  const PRE = { leaf: { tab: 'col', mode: 'leaf' }, tongue: { tab: 'col', mode: 'tongue' }, dlg: { tab: 'col', mode: 'dlg' }, sliding: { tab: 'seq', seq: { mode: 'sliding' } }, stepshoot: { tab: 'seq', seq: { mode: 'step' } }, inverse: { tab: 'inv' }, vmat: { tab: 'vmat' }, verify: { tab: 'ver', ver: { err: 'bank' } }, gap: { tab: 'dose' }, owngamma: { tab: 'own' }, ownfluence: { tab: 'fl' } };
  // the set-up a topic shows: the address and the switcher follow the topic and, on two of them, the view chosen in the dock
  const SETUP = { dose: () => 'gap', inv: () => 'inverse', vmat: () => 'vmat', ver: () => 'verify', own: () => 'owngamma', fl: () => 'ownfluence', col: () => S.mode, seq: () => (S.seq.mode === 'step' ? 'stepshoot' : 'sliding') };
  const setupOf = t => (SETUP[t] || SETUP.col)();
  // What the page takes from the kit in its own way: a chart fills its pane, clear of its edges; three panes stand as one wide picture
  // over two, or, with a beam's-eye view first, as one tall picture beside two; at compact the panes grow with their pictures.
  // the topic row costs the stage a little of its height: four pixels less over it keep the stage at half of the view
  const CSS = ['.mlc-chart{height:100%;box-sizing:border-box;padding:0 var(--sp-1)}', '#mlc .wb-topics{margin-top:var(--sp-1)}', '#mlc .wb-toolbar .wb-pane-switch{flex-wrap:nowrap;max-width:none}',
    '#mlc .wb-stage-body[data-layout="four"]:not(:has(> .wb-pane:nth-child(4)))>.wb-pane:first-child{grid-column:1/-1}',
    '#mlc .wb-stage-body[data-layout="four"]:not(:has(> .wb-pane:nth-child(4)))>.wb-pane:nth-child(2){border-left:0;border-top:1px solid var(--screen-line)}',
    '#mlc .wb-stage-body[data-layout="four"]:not(:has(> .wb-pane:nth-child(4)))>.wb-pane:nth-child(3){border-left:1px solid var(--screen-line)}',
    '#mlc .wb-stage-body[data-layout="four"]:not(:has(> .wb-pane:nth-child(4)))>#mlc-pane-bev:first-child{grid-column:1;grid-row:1/-1}',
    '#mlc .wb-stage-body[data-layout="four"]:not(:has(> .wb-pane:nth-child(4)))>#mlc-pane-bev:first-child~.wb-pane{grid-column:2;border-left:1px solid var(--screen-line)}',
    '#mlc .wb-stage-body[data-layout="four"]:not(:has(> .wb-pane:nth-child(4)))>#mlc-pane-bev:first-child+.wb-pane{border-top:0}',
    '#view[data-tier="compact"] #mlc .wb-stage-body.has-panes{height:auto}#view[data-tier="compact"] #mlc .wb-pane-box{overflow:visible}'].join('\n');
  let cur = null;
  BL.views.mlc = {
    enter(root, arg) {
      BL.addStyle('mlc', CSS); W3.add(MISSIONS);
      try { S = merge(JSON.parse(JSON.stringify(DEFAULT)), BL.store.get('mlc', {})); } catch (e) { S = merge(JSON.parse(JSON.stringify(DEFAULT)), {}); }
      if (!fits(S.bev)) S.bev = null;
      if (keptOwn()) OWNUI.keep = true;          // a copy is kept on this device, so the switch says so
      const known = arg && PRE[arg] ? String(arg) : null, presets = { view: 'mlc', current: known };
      const wb = BL.ui.workbench({ id: 'mlc', section: 'mlc', eyebrow: 'Planning', title: 'MLC and IMRT', purpose: 'How a multileaf collimator makes a modulated beam, how that beam is delivered and optimised, and how it is checked, with your own measurements.',
        presets: presets, missions: true, stage: 'screen', stageTitle: 'Leaves',
        limits: 'Everything is two-dimensional. The leaf model is geometric (a rounded end, transmission and a groove), with no head-scatter model and no beam divergence. Dose is the fluence blurred by a Gaussian and multiplied by the depth dose, not a convolution-superposition calculation. The numbers are typical of the physics; a named machine contributes only the published leaf parameters listed under Machine.',
        about: [h('p', { text: 'The inverse planner is a teaching slice with parallel beams and one attenuation coefficient. Gamma on your own planes and fluence runs the same function as the verification page. The pass mark of ' + M.TEACH.pass + ' % at ' + M.TEACH.dd + ' % / ' + M.TEACH.dta + ' mm is a teaching value, not a protocol: your local protocol sets the real criteria and limits.' }),
          h('p', null, 'Reading: ', ['mlc_convery', 'mlc_bortfeld', 'mlc_losasso', 'mlc_webb', 'mlc_engel', 'mlc_otto', 'mlc_mcniven', 'mlc_low', 'tg218', 'icru83'].map((k, i) => { const r = BL.REFS[k]; return r ? h('span', { class: 'small' }, (i ? '; ' : '') + r.cite) : null; }))] });
      // a set-up sets its topic and its values when it is picked; going back to it leaves the trainee's values as they are
      const apply = a => { if (!PRE[a]) return; S = merge(S, PRE[a]); if (PRE[a].tab === 'col') S.bev = null; };
      if (!wb.setup(known, apply) && known) { const q = Object.assign({}, PRE[known]); delete q.ver; S = merge(S, q); }     // the address still names the topic and the view
      if (!TABS.some(t => t[0] === S.tab)) S.tab = 'col';
      root.appendChild(wb.root);
      // the frame under the head is the topics' panel; the read-outs keep the id they have always had, by topic
      const body = wb.root.querySelector('.wb-body'), ro = h('div'), titleEl = wb.root.querySelector('.wb-toolbar-label'); body.id = 'mlc-body';
      wb.strip.el.insertBefore(ro, wb.tiles); ro.appendChild(wb.tiles);
      const machine = machineGroup(), others = fold('Your data', [h('p', { class: 'ui-hint', text: 'Two pages take your own measurements: "Your dose planes" (gamma between two planes) and "Your fluence" (a measured map against the calculated one).' }),
        BL.ui.button({ id: 'mlc-clear-all', label: 'Clear my data', icon: 'close', kind: 'quiet', size: 'small', onClick: () => { clearOwn(); BL.toast('Your data was cleared.'); } })], { id: 'mlc-others-group' });
      const tabs = wb.topics(BL.ui.tabs({ id: 'mlc-tab', label: 'Pages of the MLC lab', items: TABS.map(t => [t[0], t[1]]), value: S.tab, panel: body, hash: v => 'mlc-' + setupOf(v), onChange: v => show(v) }));
      wb.notice(BL.ui.notice({ id: 'mlc-machine-notice' }));
      // the switcher names the set-up the page now shows, and the address goes with it (no second entry in the history)
      function follow() {
        const id = setupOf(S.tab); if (presets.current === id) return;
        presets.current = id; wb.chips.setCurrent(id); BL.link('mlc-' + id);
        try { requestAnimationFrame(() => { const I = BL.ui.workbenchNow && BL.ui.workbenchNow(); if (I && I.wb === wb && I.snapNow) I.snapNow(); }); } catch (e) { /* Reset set-up then stays away */ }
      }
      let X = null, first = true;
      function stop() { if (!X) return; if (X.stop) X.stop(); for (const c of X.charts) c.destroy(); for (const s of X.stages) s.destroy(); for (const f of X.offs) if (f) f(); X = null; }
      // two pictures stand side by side while each has the width its text asks for, so a larger text shows fewer at a time
      const PANE = () => Math.round(BL.ui.px(380));
      // by: the id of the dock's control whose change builds the page again
      function show(t, by) {
        const was = presets.current, moved = !X || X.tab !== t, had = document.activeElement && document.activeElement.id;
        stop(); S.tab = t; save();
        wb.trace(null); wb.clearOwn(); wb.predictSlot(null); wb.words(null); BL.clear(wb.rail); BL.clear(wb.panels);
        if (moved) wb.strip.clear();
        if (String(tabs.value) !== t) tabs.value = t;
        const def = TABS.find(x => x[0] === t) || TABS[0];
        ro.id = 'mlc-' + def[0] + '-readouts'; if (titleEl) titleEl.textContent = def[1];
        X = { wb: wb, tab: t, charts: [], stages: [], offs: [], last: null, live: !moved, rebuild: by => show(S.tab, by), follow: follow, panes: list => { const P = wb.panes(list.map(p => Object.assign({ min: PANE() }, p))), sw = BL.$('mlc-pane-switch'); if (sw) list.forEach((p, i) => { const b = p.short && sw.querySelector('[data-v="' + i + '"]'); if (b) b.textContent = p.short; }); return P; },
          dock(groups) { for (const g of groups.concat([machine], t === 'own' || t === 'fl' ? [] : [others])) wb.rail.appendChild(g); } };
        cur = X; wb.hint('Try this: ' + TRY[t]);
        def[2](X);
        if (known || !first) follow();
        first = false;
        // the control that built its page again is gone before the kit hears of the change: the new one of that name says it
        if (by && !moved && was === presets.current) { const e = BL.$(by); if (e && wb.rail.contains(e)) e.dispatchEvent(new CustomEvent('bl:control', { bubbles: true, detail: {} })); }
        // another text size: the pictures are laid out again; the address and the set-up stay as they are
        const size = PANE(), at = X; X.offs.push(BL.onTheme(() => { if (PANE() !== size) setTimeout(() => { if (cur === at && PANE() !== size) { first = true; show(S.tab); } }, 0); }));
        // a control that builds its page again keeps the focus
        if (had && document.activeElement !== BL.$(had)) { const e = BL.$(had); if (e && wb.root.contains(e)) { try { e.focus({ preventScroll: true }); } catch (er) { /* the page is still usable */ } } }
      }
      show(S.tab);
      if (arg && !known) BL.unknownArg('mlc', arg);
      BL.mlc.ui = { show: show, stop: stop, get state() { return S; }, get tab() { return cur; } };
    },
    leave() { if (BL.mlc.ui && BL.mlc.ui.stop) BL.mlc.ui.stop(); cur = null; },
  };
})();
