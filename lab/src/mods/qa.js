/* Beamline Lab machine QA, part 1: the analysis functions (BL.qa), the page with its tabs, and the isocentre, MLC,
   gamma and tolerance tabs. Part 2 (qa_tests.js) adds the beam, mechanical, imaging and QA-day tabs.

   Everything here is synthetic: images are computed from a small geometric model with hidden faults, then analysed by
   the same functions a trainee can call. Lengths are in mm at the isocentre plane, angles in degrees.

   BL.qa.rng(seed)                               repeatable random numbers (.gauss(), .range(a, b), .int(n))
   BL.qa.lsq(A, b)                               least squares; columns that cannot be separated are reported in .used
   BL.qa.linfit(xs, ys)                          straight line: { slope, intercept, r2 }
   BL.qa.image(w, h, px)                         { w, h, px, data }; pixel (i, j) is at u = (i - (w-1)/2) px, v = ((h-1)/2 - j) px
   BL.qa.centroid(img, { thr, invert, r, u0, v0 })   intensity-weighted centroid above (or below) a threshold
   BL.qa.fieldCentre(img)                        centre, edges and area of the 50% field outline, to a fraction of a pixel
   BL.qa.ballCentre(img, field)                  centre of the ball shadow inside the field
   BL.qa.wlTruth(cfg, G, C, T), wlImage(cfg, G, C, T, o), wlAnalyse(img), wlSolve([{ G, C, T, du, dv }])
   BL.qa.starImage(lines, o), starFind(img), starSolve(lines)     spokes { ang, off } and the smallest circle touching all
   BL.qa.picketErrors(faults, cfg, gantry, seed), picketImage(cfg, err, o), picketAnalyse(img, cfg)
   BL.qa.sweepReadings(o, gaps, seed), dlgFit(gaps, readings, RT, L)
   BL.qa.gamma1d(x, ref, ev, o), gamma2d(ref, ev, o)   o = { dd %, dta mm, local, thr %, norm, cap }
   BL.qa.controlLimits(values), shewhart(values, centre, sigma), profileStats(points)
*/
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt, RAD = Math.PI / 180;

  // wave 3: missions, predictions and the first-screen hint. Every call is guarded, so the page works without the framework.
  const W3 = {
    missions(list) { for (const m of list) { try { if (BL.addMission) BL.addMission(m); } catch (e) { /* the page works without missions */ } } },
    done(id, o) { try { if (BL.missions && BL.missions.complete) BL.missions.complete(id, o || {}); } catch (e) { /* ignore */ } },
    step(id, i) { try { if (BL.missions && BL.missions.step) BL.missions.step(id, i); } catch (e) { /* ignore */ } },
    progress(id, f, n) { try { if (BL.missions && BL.missions.progress) BL.missions.progress(id, f, n); } catch (e) { /* ignore */ } },
    predict(o) { try { return BL.ui && BL.ui.predict ? BL.ui.predict(o) : null; } catch (e) { return null; } },
    // a prediction about something the page can work out at once: it is revealed when the trainee locks the guess in (a click or Enter)
    predictNow(o, actualFn, onReveal) {
      const p = W3.predict(o); if (!p || !p.el || !p.el.addEventListener) return p;
      let shown = false; const reset0 = p.reset;
      p.reset = function () { shown = false; try { return reset0 ? reset0.apply(p, arguments) : undefined; } catch (e) { return undefined; } };
      const go = () => setTimeout(() => {
        if (shown) return; let g = null; try { g = W3.num(p.value()); } catch (e) { g = null; } if (g === null) return;
        let a = NaN; try { a = actualFn(); } catch (e) { a = NaN; }
        if (!isFinite(a)) return;
        try { p.reveal(a); shown = true; } catch (e) { return; }
        if (onReveal) { try { onReveal(g, a); } catch (e) { /* a mission never breaks a page */ } }
      }, 0);
      p.el.addEventListener('click', go); p.el.addEventListener('keydown', ev => { if (ev.key === 'Enter') go(); });
      return p;
    },
    celebrate(el, k) { try { if (el && BL.ui && BL.ui.celebrate) BL.ui.celebrate(el, k || 'small'); } catch (e) { /* ignore */ } },
    num(v) { return typeof v === 'number' && isFinite(v) ? v : null; },
    stars(n) { return Math.max(1, Math.min(3, n)); },
  };
  const qa = BL.qa = { tabs: {}, presets: {} };

  // ---------- small numerical tools ----------
  const erf = x => { const s = x < 0 ? -1 : 1, a = Math.abs(x), t = 1 / (1 + 0.3275911 * a); return s * (1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a)); };
  qa.erf = erf;
  const cosd = a => { const v = Math.cos(a * RAD); return Math.abs(v) < 1e-12 ? 0 : v; }, sind = a => { const v = Math.sin(a * RAD); return Math.abs(v) < 1e-12 ? 0 : v; };
  // A 32-bit shift-register generator (Marsaglia's xorshift), so that a "machine" can be rebuilt from its seed.
  qa.rng = function (seed) {
    let s = Math.imul((seed | 0) ^ 0x2545f491, 0x9e3779b1) | 0; if (s === 0) s = 0x1234567;
    const f = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
    for (let i = 0; i < 12; i++) f();
    f.gauss = () => { let u = f(); if (u < 1e-12) u = 1e-12; return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * f()); };
    f.range = (a, b) => a + (b - a) * f(); f.int = n => Math.floor(f() * n); f.sign = () => (f() < 0.5 ? -1 : 1);
    return f;
  };
  // Least squares by Gram-Schmidt, taking the columns in order. A column that is a combination of the earlier ones
  // cannot be told apart from them with these data: it is left out (its unknown stays 0) and flagged in `used`.
  qa.lsq = function (A, b, tol) {
    const m = A.length, n = m ? A[0].length : 0, Q = [], R = [], used = [], idx = [];
    for (let k = 0; k < n; k++) {
      const v = new Float64Array(m); let n0 = 0;
      for (let i = 0; i < m; i++) { v[i] = A[i][k]; n0 += v[i] * v[i]; }
      const r = new Array(Q.length).fill(0);
      for (let pass = 0; pass < 2; pass++) for (let q = 0; q < Q.length; q++) { let d = 0; for (let i = 0; i < m; i++) d += Q[q][i] * v[i]; r[q] += d; for (let i = 0; i < m; i++) v[i] -= d * Q[q][i]; }
      let n1 = 0; for (let i = 0; i < m; i++) n1 += v[i] * v[i];
      if (!(n0 > 1e-18) || !(n1 > (tol || 1e-8) * n0)) { used.push(false); continue; }
      const nn = Math.sqrt(n1); for (let i = 0; i < m; i++) v[i] /= nn;
      r.push(nn); Q.push(v); R.push(r); idx.push(k); used.push(true);
    }
    const p = Q.length, y = new Float64Array(p), xs = new Float64Array(p), x = new Array(n).fill(0);
    for (let q = 0; q < p; q++) { let d = 0; for (let i = 0; i < m; i++) d += Q[q][i] * b[i]; y[q] = d; }
    for (let q = p - 1; q >= 0; q--) { let s = y[q]; for (let c = q + 1; c < p; c++) s -= R[c][q] * xs[c]; xs[q] = s / R[q][q]; }
    for (let q = 0; q < p; q++) x[idx[q]] = xs[q];
    const resid = []; let ss = 0;
    for (let i = 0; i < m; i++) { let f = 0; for (let k = 0; k < n; k++) f += A[i][k] * x[k]; resid.push(b[i] - f); ss += (b[i] - f) * (b[i] - f); }
    return { x: x, used: used, resid: resid, rms: m ? Math.sqrt(ss / m) : 0 };
  };
  qa.linfit = function (xs, ys) {
    const n = xs.length; let sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (let i = 0; i < n; i++) { sx += xs[i]; sy += ys[i]; sxx += xs[i] * xs[i]; sxy += xs[i] * ys[i]; }
    const slope = (n * sxy - sx * sy) / (n * sxx - sx * sx), intercept = (sy - slope * sx) / n;
    let sr = 0, st = 0; for (let i = 0; i < n; i++) { const f = intercept + slope * xs[i]; sr += (ys[i] - f) * (ys[i] - f); st += (ys[i] - sy / n) * (ys[i] - sy / n); }
    return { slope: slope, intercept: intercept, r2: st > 0 ? 1 - sr / st : 1, rms: Math.sqrt(sr / n) };
  };
  const interp = (pts, x) => { const n = pts.length; if (x <= pts[0][0]) return pts[0][1]; if (x >= pts[n - 1][0]) return pts[n - 1][1]; let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (pts[m][0] <= x) lo = m; else hi = m; } const a = pts[lo], b = pts[hi]; return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); };
  qa.interp = interp;

  // ---------- images ----------
  qa.image = (w, hh, px) => ({ w: w, h: hh, px: px, data: new Float32Array(w * hh) });
  const U = (img, i) => (i - (img.w - 1) / 2) * img.px, V = (img, j) => ((img.h - 1) / 2 - j) * img.px;
  qa.at = function (img, u, v) {                              // bilinear sample at a position in mm
    let fi = u / img.px + (img.w - 1) / 2, fj = (img.h - 1) / 2 - v / img.px;
    fi = Math.max(0, Math.min(img.w - 1.001, fi)); fj = Math.max(0, Math.min(img.h - 1.001, fj));
    const i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j, d = img.data, k = j * img.w + i;
    return (1 - b) * ((1 - a) * d[k] + a * d[k + 1]) + b * ((1 - a) * d[k + img.w] + a * d[k + img.w + 1]);
  };
  qa.levels = function (img) {                                 // robust dark and bright levels
    const d = img.data, step = Math.max(1, Math.floor(d.length / 6000)), s = [];
    for (let i = 0; i < d.length; i += step) s.push(d[i]);
    s.sort((a, b) => a - b);
    return { lo: s[Math.floor(0.02 * (s.length - 1))], hi: s[Math.floor(0.98 * (s.length - 1))] };
  };
  qa.centroid = function (img, o) {
    o = o || {}; const d = img.data, thr = o.thr || 0; let sw = 0, su = 0, sv = 0, n = 0;
    for (let j = 0; j < img.h; j++) for (let i = 0; i < img.w; i++) {
      const u = U(img, i), v = V(img, j);
      if (o.r && (u - (o.u0 || 0)) * (u - (o.u0 || 0)) + (v - (o.v0 || 0)) * (v - (o.v0 || 0)) > o.r * o.r) continue;
      const wgt = o.invert ? thr - d[j * img.w + i] : d[j * img.w + i] - thr;
      if (wgt > 0) { sw += wgt; su += wgt * u; sv += wgt * v; n++; }
    }
    return sw > 0 ? { u: su / sw, v: sv / sw, sum: sw, n: n } : null;
  };
  // The field outline at half height. Each row gives a left and a right edge, each column a top and a bottom edge,
  // found by linear interpolation between pixels; the centre is the centroid of the area those edges enclose.
  qa.fieldCentre = function (img, o) {
    o = o || {};
    const d = img.data, w = img.w, hh = img.h, lv = o.levels || qa.levels(img), level = o.level === undefined ? (lv.lo + lv.hi) / 2 : o.level, rows = [], cols = [];
    let A = 0, Su = 0, B = 0, Sv = 0;
    for (let j = 0; j < hh; j++) {
      const r = j * w; let a = -1, b = -1;
      for (let i = 1; i < w; i++) if (d[r + i] >= level && d[r + i - 1] < level) { a = i - 1 + (level - d[r + i - 1]) / (d[r + i] - d[r + i - 1]); break; }
      if (a < 0) continue;
      for (let i = w - 2; i >= 0; i--) if (d[r + i] >= level && d[r + i + 1] < level) { b = i + (d[r + i] - level) / (d[r + i] - d[r + i + 1]); break; }
      if (b <= a) continue;
      A += b - a; Su += (b - a) * (a + b) / 2; rows.push([j, a, b]);
    }
    for (let i = 0; i < w; i++) {
      let a = -1, b = -1;
      for (let j = 1; j < hh; j++) if (d[j * w + i] >= level && d[(j - 1) * w + i] < level) { a = j - 1 + (level - d[(j - 1) * w + i]) / (d[j * w + i] - d[(j - 1) * w + i]); break; }
      if (a < 0) continue;
      for (let j = hh - 2; j >= 0; j--) if (d[j * w + i] >= level && d[(j + 1) * w + i] < level) { b = j + (d[j * w + i] - level) / (d[j * w + i] - d[(j + 1) * w + i]); break; }
      if (b <= a) continue;
      B += b - a; Sv += (b - a) * (a + b) / 2; cols.push([i, a, b]);
    }
    if (!(A > 0) || !(B > 0)) return null;
    // mean edge positions over the middle half of the rows and columns (for fields square to the image)
    const mid = (list, k) => { const n = list.length, a = Math.floor(n / 4), b = Math.max(a + 1, Math.ceil(3 * n / 4)); let s = 0; for (let q = a; q < b; q++) s += list[q][k]; return s / (b - a); };
    const ui = x => (x - (w - 1) / 2) * img.px, vj = y => ((hh - 1) / 2 - y) * img.px;
    return { u: ui(Su / A), v: vj(Sv / B), area: A * img.px * img.px, side: Math.sqrt(A) * img.px, level: level, lo: lv.lo, hi: lv.hi,
      x1: ui(mid(rows, 1)), x2: ui(mid(rows, 2)), y2: vj(mid(cols, 1)), y1: vj(mid(cols, 2)) };
  };
  // The ball shadow: inside a disc well clear of the field edges, weight every pixel by how far it falls below
  // half the depth of the shadow. The weights depend only on the pixel value, so they are symmetric about the ball.
  qa.ballCentre = function (img, f, o) {
    o = o || {};
    const r = o.r || Math.max(2, f.side / 2 - (o.margin || 3)), d = img.data; let mn = Infinity;
    for (let j = 0; j < img.h; j++) for (let i = 0; i < img.w; i++) { const u = U(img, i) - f.u, v = V(img, j) - f.v; if (u * u + v * v <= r * r && d[j * img.w + i] < mn) mn = d[j * img.w + i]; }
    if (!isFinite(mn) || !(f.hi - mn > 0.05 * (f.hi - f.lo))) return null;
    const c = qa.centroid(img, { thr: mn + (o.frac || 0.5) * (f.hi - mn), invert: true, r: r, u0: f.u, v0: f.v });
    return c ? { u: c.u, v: c.v, depth: (f.hi - mn) / f.hi, n: c.n } : null;
  };

  // ---------- Winston-Lutz ----------
  // Room axes (IEC 61217 fixed system): x to the patient's left for a head-first supine patient, y towards the gantry,
  // z up. At gantry angle G the source sits at (sin G, 0, cos G); the image axes are u = (cos G, 0, -sin G) and v = y.
  const WL0 = { ball: [0, 0, 0], sag: 0, coll: [0, 0], couch: [0, 0], field: 20, ballD: 5, sad: 1000 };
  qa.wlTruth = function (cfg, G, C, T) {
    const c = Object.assign({}, WL0, cfg), cg = cosd(G), sg = sind(G), cc = cosd(C), sc = sind(C), ct = cosd(T), st = sind(T);
    const dx = c.ball[0] - c.couch[0], dy = c.ball[1] - c.couch[1];          // the ball turns with the couch about the couch axis
    const x = c.couch[0] + dx * ct - dy * st, y = c.couch[1] + dx * st + dy * ct, z = c.ball[2];
    const mag = c.sad / (c.sad - (x * sg + z * cg));                          // projected back to the isocentre plane
    return { room: [x, y, z], ball: [(x * cg - z * sg) * mag, y * mag],
      field: [c.coll[0] * cc - c.coll[1] * sc, c.coll[0] * sc + c.coll[1] * cc - c.sag * cg] };
  };
  qa.wlImage = function (cfg, G, C, T, o) {
    o = o || {};
    const c = Object.assign({}, WL0, cfg), n = o.n || 160, px = o.px || 0.25, img = qa.image(n, n, px), t = qa.wlTruth(c, G, C, T);
    const cc = cosd(C), sc = sind(C), hw = c.field / 2, s = (o.pen || 0.9) * Math.SQRT2, R = c.ballD / 2, mu = 0.8 / c.ballD, leak = 0.02, rnd = o.noise ? qa.rng(o.seed || 1) : null;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const u = U(img, i), v = V(img, j), du = u - t.field[0], dv = v - t.field[1], p = du * cc + dv * sc, q = -du * sc + dv * cc;
      let I = leak + (1 - leak) * 0.25 * (erf((hw - p) / s) + erf((hw + p) / s)) * (erf((hw - q) / s) + erf((hw + q) / s));
      const bu = u - t.ball[0], bv = v - t.ball[1];
      if (bu * bu + bv * bv < (R + px) * (R + px)) {                          // average the ball's transmission over the pixel
        let a = 0;
        for (let b = 0; b < 16; b++) { const x = bu + ((b & 3) - 1.5) * px / 4, y = bv + ((b >> 2) - 1.5) * px / 4, rr = x * x + y * y; a += rr < R * R ? Math.exp(-mu * 2 * Math.sqrt(R * R - rr)) : 1; }
        I *= a / 16;
      }
      img.data[j * n + i] = rnd ? I + o.noise * rnd.gauss() : I;
    }
    img.meta = { G: G, C: C, T: T };
    return img;
  };
  qa.wlAnalyse = function (img) {
    const f = qa.fieldCentre(img); if (!f) return null;
    const b = qa.ballCentre(img, f); if (!b) return null;
    return { field: f, ball: b, du: b.u - f.u, dv: b.v - f.v, dist: Math.hypot(b.u - f.u, b.v - f.v) };
  };
  // meas: [{ G, C, T, du, dv }], the ball centre minus the field centre in each image. One linear model:
  //   du = xT cos G - z sin G - (eu cos C - ev sin C),   dv = yT - (eu sin C + ev cos C) + S cos G
  // with (xT, yT) the ball (x, y) turned by the couch angle T about a couch axis at (cx, cy). Unknowns in order:
  // ball x, y, z; field-centre offset from the collimator axis eu, ev; couch axis cx, cy; in-plane gantry sag S.
  qa.wlSolve = function (meas) {
    const A = [], b = [];
    for (const m of meas) {
      const cg = cosd(m.G), sg = sind(m.G), cc = cosd(m.C), sc = sind(m.C), ct = cosd(m.T), st = sind(m.T);
      A.push([ct * cg, -st * cg, -sg, -cc, sc, (1 - ct) * cg, st * cg, 0]); b.push(m.du);
      A.push([st, ct, 0, -sc, -cc, -st, 1 - ct, cg]); b.push(m.dv);
    }
    const s = qa.lsq(A, b, 1e-8), x = s.x, u = s.used, nan = k => (u[k] ? x[k] : NaN);
    // what is left of each image when the ball offset is taken out: how far that beam axis passes from the fitted point
    let iso = 0, all = 0, raw = 0;
    const per = meas.map((m, i) => {
      const ru = b[2 * i] - (A[2 * i][0] * x[0] + A[2 * i][1] * x[1] + A[2 * i][2] * x[2]), rv = b[2 * i + 1] - (A[2 * i + 1][0] * x[0] + A[2 * i + 1][1] * x[1]), d = Math.hypot(ru, rv);
      if (Math.abs(sind(m.T)) < 1e-9 && cosd(m.T) > 0) iso = Math.max(iso, d);
      all = Math.max(all, d); raw = Math.max(raw, Math.hypot(m.du, m.dv));
      return { ru: ru, rv: rv, d: d, fit: Math.hypot(s.resid[2 * i], s.resid[2 * i + 1]) };
    });
    return { ball: [nan(0), nan(1), nan(2)], shift: [-nan(0), -nan(1), -nan(2)], coll: [nan(3), nan(4)], couch: [nan(5), nan(6)], sag: nan(7), used: u,
      per: per, isoRadius: iso, maxAll: all, maxRaw: raw, rms: s.rms };
  };

  // ---------- star shot ----------
  // A spoke is the line of points p with p . n = off, where n = (-sin ang, cos ang); it runs along (cos ang, sin ang).
  qa.starImage = function (lines, o) {
    o = o || {};
    const n = o.n || 220, px = o.px || 0.5, img = qa.image(n, n, px), sig = o.sigma || 0.8, rnd = o.noise ? qa.rng(o.seed || 1) : null;
    const L = lines.map(l => [-sind(l.ang), cosd(l.ang), l.off]);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const u = U(img, i), v = V(img, j); let I = 0.03;
      for (const l of L) { const d = u * l[0] + v * l[1] - l[2]; if (d > -5 * sig && d < 5 * sig) I += Math.exp(-d * d / (2 * sig * sig)); }
      img.data[j * n + i] = rnd ? I + o.noise * rnd.gauss() : I;
    }
    return img;
  };
  // Walk round a circle, find where each spoke crosses it (centroid of each peak), and join opposite crossings.
  qa.starFind = function (img, o) {
    o = o || {};
    const half = (Math.min(img.w, img.h) - 1) / 2 * img.px, R = o.radius || 0.82 * half, N = 2880, prof = new Float64Array(N);
    let mx = -Infinity, mn = Infinity;
    for (let k = 0; k < N; k++) { const a = 2 * Math.PI * k / N, v = qa.at(img, R * Math.cos(a), R * Math.sin(a)); prof[k] = v; if (v > mx) mx = v; if (v < mn) mn = v; }
    const thr = mn + 0.4 * (mx - mn), pts = [];
    let k0 = 0; while (k0 < N && prof[k0] >= thr) k0++;
    if (k0 === N) return { lines: [], points: 0, radius: R };
    let sw = 0, sa = 0, open = false;
    for (let s = 1; s <= N; s++) { const wv = prof[(k0 + s) % N] - thr; if (wv > 0) { sw += wv; sa += wv * (k0 + s); open = true; } else if (open) { pts.push(2 * Math.PI * (sa / sw) / N); sw = 0; sa = 0; open = false; } }
    const lines = [];
    if (pts.length >= 2 && pts.length % 2 === 0) {
      const m = pts.length / 2;
      for (let i = 0; i < m; i++) {
        const x1 = R * Math.cos(pts[i]), y1 = R * Math.sin(pts[i]), x2 = R * Math.cos(pts[i + m]), y2 = R * Math.sin(pts[i + m]);
        let ang = Math.atan2(y2 - y1, x2 - x1); if (ang < 0) ang += Math.PI; if (ang >= Math.PI - 1e-9) ang -= Math.PI;
        lines.push({ ang: ang / RAD, off: -x1 * Math.sin(ang) + y1 * Math.cos(ang) });
      }
      lines.sort((p, q) => p.ang - q.ang);
    }
    return { lines: lines, points: pts.length, radius: R };
  };
  // The smallest circle that touches every spoke. It is pinned by three spokes, so try every three, on either side.
  qa.starSolve = function (lines) {
    const L = lines.map(l => [-sind(l.ang), cosd(l.ang), l.off]), n = L.length;
    if (n < 2) return null;
    const worst = (x, y) => { let m = 0; for (const l of L) m = Math.max(m, Math.abs(x * l[0] + y * l[1] - l[2])); return m; };
    let best = null;
    const take = (x, y) => { if (!isFinite(x) || !isFinite(y)) return; const w = worst(x, y); if (!best || w < best.radius) best = { x: x, y: y, radius: w }; };
    const s = qa.lsq(L.map(l => [l[0], l[1]]), L.map(l => l[2]), 1e-10);
    if (s.used[0] && s.used[1]) take(s.x[0], s.x[1]);
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) for (let k = j + 1; k < n; k++) for (let sg = 0; sg < 4; sg++) {
      const a = L[i], b = L[j], c = L[k], s2 = sg & 1 ? -1 : 1, s3 = sg & 2 ? -1 : 1;
      // n . c - sign * r = off for each of the three: a 3 x 3 system in (x, y, r), solved by Cramer's rule
      const det = a[0] * (b[1] * -s3 - -s2 * c[1]) - a[1] * (b[0] * -s3 - -s2 * c[0]) + -1 * (b[0] * c[1] - b[1] * c[0]);
      if (Math.abs(det) < 1e-12) continue;
      const dx = a[2] * (b[1] * -s3 - -s2 * c[1]) - a[1] * (b[2] * -s3 - -s2 * c[2]) + -1 * (b[2] * c[1] - b[1] * c[2]);
      const dy = a[0] * (b[2] * -s3 - -s2 * c[2]) - a[2] * (b[0] * -s3 - -s2 * c[0]) + -1 * (b[0] * c[2] - b[2] * c[0]);
      take(dx / det, dy / det);
    }
    return best;
  };

  // ---------- picket fence ----------
  // Bank A carries the left tip of each gap (x = picket - gap/2 + error), bank B the right tip. Positive is towards +x.
  const PF0 = { pairs: 40, leafW: 5, pickets: [-60, -40, -20, 0, 20, 40, 60], gap: 2, sigma: 0.8, trans: 0.015, px: 0.5, open: 1 };
  qa.PF0 = PF0;
  qa.picketErrors = function (f, cfg, gantry, seed) {
    const c = Object.assign({}, PF0, cfg), rnd = qa.rng(seed || 7), sag = (f.sag || 0) * sind(gantry || 0), A = [], B = [];
    for (let p = 0; p < c.pairs; p++) {
      const a = [], b = [];
      for (let k = 0; k < c.pickets.length; k++) {
        let ea = sag + (f.noise || 0) * rnd.gauss(), eb = sag + (f.noise || 0) * rnd.gauss();
        if (f.bank && f.bank.mm) { if (f.bank.bank === 'A') ea += f.bank.mm; else eb += f.bank.mm; }
        if (f.leaf && f.leaf.mm && f.leaf.pair === p && (f.leaf.picket === undefined || f.leaf.picket === null || f.leaf.picket === k)) { if (f.leaf.bank === 'A') ea += f.leaf.mm; else eb += f.leaf.mm; }
        a.push(ea); b.push(eb);
      }
      A.push(a); B.push(b);
    }
    return { A: A, B: B };
  };
  qa.picketImage = function (cfg, err, o) {
    o = o || {};
    const c = Object.assign({}, PF0, cfg), px = c.px, hh = Math.round(c.pairs * c.leafW / px), w = Math.round((c.pickets[c.pickets.length - 1] - c.pickets[0] + 40) / px), img = qa.image(w, hh, px);
    const s = c.sigma * Math.SQRT2, rnd = o.noise ? qa.rng(o.seed || 3) : null, row = new Float32Array(w);
    for (let p = 0; p < c.pairs; p++) {
      for (let i = 0; i < w; i++) {
        const x = U(img, i); let I = 0;
        for (let k = 0; k < c.pickets.length; k++) if (Math.abs(x - c.pickets[k]) < 14) I += 0.5 * (erf((x - (c.pickets[k] - c.gap / 2 + err.A[p][k])) / s) - erf((x - (c.pickets[k] + c.gap / 2 + err.B[p][k])) / s));
        row[i] = c.trans + (c.open - c.trans) * Math.max(0, I);
      }
      const j0 = Math.round(p * c.leafW / px), j1 = Math.round((p + 1) * c.leafW / px);
      for (let j = j0; j < j1; j++) for (let i = 0; i < w; i++) img.data[j * w + i] = rnd ? row[i] + o.noise * rnd.gauss() : row[i];
    }
    return img;
  };
  // For each leaf pair and picket: the centre of the peak gives the mean of the two tip errors, and the area under the
  // peak (which blurring does not change) gives the gap width, so the difference of the two. Together: each tip.
  qa.picketAnalyse = function (img, cfg) {
    const c = Object.assign({}, PF0, cfg), px = img.px, w = img.w, nk = c.pickets.length, half = nk > 1 ? (c.pickets[1] - c.pickets[0]) / 2 : 10;
    const out = { A: [], B: [], centre: [], width: [], leafA: [], leafB: [], worst: { mm: 0, pair: -1, picket: -1, bank: 'A' } };
    let sa = 0, sb = 0, n = 0;
    for (let p = 0; p < c.pairs; p++) {
      const j0 = p * c.leafW / px, j1 = (p + 1) * c.leafW / px, ja = Math.ceil(j0 + 0.2 * (j1 - j0)), jb = Math.floor(j1 - 0.2 * (j1 - j0) - 1e-9), prof = new Float64Array(w);
      let nr = 0;
      for (let j = ja; j <= jb && j < img.h; j++) { nr++; for (let i = 0; i < w; i++) prof[i] += img.data[j * w + i]; }
      for (let i = 0; i < w; i++) prof[i] /= nr || 1;
      const a = [], b = [], ce = [], wi = []; let la = 0, lb = 0;
      for (let k = 0; k < nk; k++) {
        const xk = c.pickets[k], i0 = Math.max(0, Math.ceil((xk - half) / px + (w - 1) / 2)), i1 = Math.min(w - 1, Math.floor((xk + half) / px + (w - 1) / 2));
        let bg = 0; for (let q = 0; q < 4; q++) bg += prof[i0 + q] + prof[i1 - q]; bg /= 8;
        let s0 = 0, pk = 0; for (let i = i0; i <= i1; i++) { const v = prof[i] - bg; s0 += v; if (v > pk) pk = v; }
        let c0 = 0, c1 = 0; for (let i = i0; i <= i1; i++) { const v = prof[i] - bg - 0.1 * pk; if (v > 0) { c0 += v; c1 += v * U(img, i); } }
        const cen = c0 > 0 ? c1 / c0 - xk : NaN, wid = s0 * px / (c.open - bg), ea = cen - (wid - c.gap) / 2, eb = cen + (wid - c.gap) / 2;
        a.push(ea); b.push(eb); ce.push(cen); wi.push(wid); la += ea; lb += eb; sa += ea; sb += eb; n++;
        if (Math.abs(ea) > Math.abs(out.worst.mm)) out.worst = { mm: ea, pair: p, picket: k, bank: 'A' };
        if (Math.abs(eb) > Math.abs(out.worst.mm)) out.worst = { mm: eb, pair: p, picket: k, bank: 'B' };
      }
      out.A.push(a); out.B.push(b); out.centre.push(ce); out.width.push(wi); out.leafA.push(la / nk); out.leafB.push(lb / nk);
    }
    out.bankA = sa / n; out.bankB = sb / n;
    return out;
  };

  // ---------- sweeping gap ----------
  // Reading for a gap g swept at constant speed over a distance L: the open beam is seen for (g + dlg) / L of the
  // delivery, and leaf transmission RT for the part of the travel when the axis is covered, 1 - g / L.
  qa.sweepReadings = function (o, gaps, seed) {
    const rnd = qa.rng(seed || 5), L = o.L || 120, RT = o.open * o.trans, nz = () => 1 + (o.noise || 0) * rnd.gauss();
    return { gaps: gaps.slice(), L: L, open: o.open * nz(), RT: RT * nz(), R: gaps.map(g => (o.open / L * (g + o.dlg) + RT * (1 - g / L)) * nz()) };
  };
  qa.dlgFit = function (gaps, R, RT, L) {
    const corr = gaps.map((g, i) => R[i] - RT * (1 - g / L)), f = qa.linfit(gaps, corr);
    return { corrected: corr, slope: f.slope, intercept: f.intercept, dlg: f.intercept / f.slope, r2: f.r2 };
  };

  // ---------- gamma ----------
  // Low et al. (1998): gamma at a reference point is the smallest combined distance, in units of the two criteria, to
  // the evaluated distribution. Here the evaluated distribution is taken as straight lines (1D) or flat triangles (2D)
  // between its samples, and the distance to each piece is exact, so no fine resampling is needed (the geometric
  // method of Ju et al. 2008).
  function gammaSetup(R, o) {
    let mx = 0; for (let i = 0; i < R.length; i++) if (R[i] > mx) mx = R[i];
    return { mx: mx, norm: o.norm || mx, cut: (o.thr === undefined ? 10 : o.thr) / 100 * mx, ddf: (o.dd || 3) / 100, dta: o.dta || 3, cap: o.cap || 2 };
  }
  qa.gamma1d = function (x, ref, ev, o) {
    o = o || {};
    const n = x.length, S = gammaSetup(ref, o), dx = Math.abs(x[1] - x[0]), K = Math.ceil(S.cap * S.dta / dx) + 1, g = new Float64Array(n);
    let np = 0, ne = 0, gm = 0, gs = 0;
    for (let i = 0; i < n; i++) {
      if (!(S.mx > 0) || ref[i] < S.cut) { g[i] = NaN; continue; }
      const del = S.ddf * (o.local ? Math.max(ref[i], 1e-9 * S.mx) : S.norm); let best = (ev[i] - ref[i]) / del; best *= best;
      for (let j = Math.max(0, i - K); j < Math.min(n - 1, i + K) && best > 0; j++) {
        const A = (x[j] - x[i]) / S.dta, Bq = (x[j + 1] - x[j]) / S.dta, C = (ev[j] - ref[i]) / del, E = (ev[j + 1] - ev[j]) / del;
        let lam = -(A * Bq + C * E) / (Bq * Bq + E * E); lam = lam < 0 ? 0 : lam > 1 ? 1 : lam;
        const p = A + lam * Bq, q = C + lam * E, v = p * p + q * q; if (v < best) best = v;
      }
      const gv = Math.min(S.cap, Math.sqrt(best)); g[i] = gv; ne++; if (gv <= 1 + 1e-9) np++; if (gv > gm) gm = gv; gs += gv;
    }
    return { gamma: g, n: ne, pass: ne ? np / ne : NaN, max: gm, mean: ne ? gs / ne : NaN, norm: S.norm };
  };
  // squared distance from the origin to a segment and to a triangle in three dimensions
  function seg2(ax, ay, az, bx, by, bz) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, dd = dx * dx + dy * dy + dz * dz;
    let t = dd > 0 ? -(ax * dx + ay * dy + az * dz) / dd : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const px = ax + t * dx, py = ay + t * dy, pz = az + t * dz; return px * px + py * py + pz * pz;
  }
  function tri2(ax, ay, az, bx, by, bz, cx, cy, cz) {
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az, e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    const a11 = e1x * e1x + e1y * e1y + e1z * e1z, a12 = e1x * e2x + e1y * e2y + e1z * e2z, a22 = e2x * e2x + e2y * e2y + e2z * e2z;
    const b1 = -(ax * e1x + ay * e1y + az * e1z), b2 = -(ax * e2x + ay * e2y + az * e2z), det = a11 * a22 - a12 * a12;
    if (det > 1e-300) {
      const s = (b1 * a22 - b2 * a12) / det, t = (a11 * b2 - a12 * b1) / det;
      if (s >= 0 && t >= 0 && s + t <= 1) { const px = ax + s * e1x + t * e2x, py = ay + s * e1y + t * e2y, pz = az + s * e1z + t * e2z; return px * px + py * py + pz * pz; }
    }
    return Math.min(seg2(ax, ay, az, bx, by, bz), seg2(ax, ay, az, cx, cy, cz), seg2(bx, by, bz, cx, cy, cz));
  }
  qa.gamma2d = function (ref, ev, o) {
    o = o || {};
    // ref.py (optional) is the pixel height when it differs from the width ref.px; both in millimetres, as is o.dta
    const w = ref.w, hh = ref.h, R = ref.data, E = ev.data, S = gammaSetup(R, o), s = ref.px / S.dta, sy = (ref.py || ref.px) / S.dta, sm = Math.min(s, sy), K = Math.ceil(S.cap / sm), g = new Float32Array(w * hh);
    let np = 0, ne = 0, gm = 0, gs = 0;
    for (let j = 0; j < hh; j++) for (let i = 0; i < w; i++) {
      const k = j * w + i, r = R[k];
      if (!(S.mx > 0) || r < S.cut) { g[k] = NaN; continue; }
      const del = S.ddf * (o.local ? Math.max(r, 1e-9 * S.mx) : S.norm); let best = (E[k] - r) / del; best *= best;
      for (let ring = 0; ring <= K && best > 0; ring++) {
        if (ring * sm * ring * sm >= best) break;                    // nothing further out can be closer
        const c0 = i - ring - 1, c1 = i + ring, r0 = j - ring - 1, r1 = j + ring;
        for (let cj = r0; cj <= r1; cj++) {
          if (cj < 0 || cj >= hh - 1) continue;
          const edge = cj === r0 || cj === r1;
          for (let ci = c0; ci <= c1; ci += edge ? 1 : c1 - c0) {
            if (ci < 0 || ci >= w - 1) continue;
            const x0 = (ci - i) * s, y0 = (cj - j) * sy, x1 = x0 + s, y1 = y0 + sy, q = cj * w + ci;
            const z00 = (E[q] - r) / del, z10 = (E[q + 1] - r) / del, z01 = (E[q + w] - r) / del, z11 = (E[q + w + 1] - r) / del;
            let v = tri2(x0, y0, z00, x1, y0, z10, x1, y1, z11); if (v < best) best = v;
            v = tri2(x0, y0, z00, x0, y1, z01, x1, y1, z11); if (v < best) best = v;
          }
        }
      }
      const gv = Math.min(S.cap, Math.sqrt(best)); g[k] = gv; ne++; if (gv <= 1 + 1e-6) np++; if (gv > gm) gm = gv; gs += gv;
    }
    return { gamma: g, w: w, h: hh, px: ref.px, n: ne, pass: ne ? np / ne : NaN, max: gm, mean: ne ? gs / ne : NaN, norm: S.norm };
  };

  // ---------- control charts ----------
  // Individuals chart: sigma is estimated from the mean moving range. For two normal values the expected absolute
  // difference is 2 sigma / sqrt(pi), so sigma = MR-bar x sqrt(pi) / 2 and the limits are the mean +- 2.66 MR-bar.
  qa.controlLimits = function (v) {
    const n = v.length; let m = 0, mr = 0, ss = 0;
    for (const a of v) m += a; m /= n || 1;
    for (let i = 1; i < n; i++) mr += Math.abs(v[i] - v[i - 1]); mr /= Math.max(1, n - 1);
    for (const a of v) ss += (a - m) * (a - m);
    const sigma = mr * Math.sqrt(Math.PI) / 2;
    return { n: n, mean: m, mrbar: mr, sigma: sigma, ucl: m + 3 * sigma, lcl: m - 3 * sigma, sd: n > 1 ? Math.sqrt(ss / (n - 1)) : 0 };
  };
  // Run rules: 1 one point beyond 3 sigma; 2 two of three in a row beyond 2 sigma on one side; 3 four of five in a row
  // beyond 1 sigma on one side; 4 eight in a row on one side of the centre line.
  qa.shewhart = function (v, centre, sigma) {
    const out = [], z = v.map(a => (a - centre) / sigma);
    for (let i = 0; i < z.length; i++) {
      const hit = [];
      if (Math.abs(z[i]) > 3) hit.push(1);
      for (const sg of [1, -1]) {
        const count = (len, lim) => { let c = 0; for (let k = i - len + 1; k <= i; k++) if (sg * z[k] > lim) c++; return c; };
        if (i >= 2 && sg * z[i] > 2 && count(3, 2) >= 2 && hit.indexOf(2) < 0) hit.push(2);
        if (i >= 4 && sg * z[i] > 1 && count(5, 1) >= 4 && hit.indexOf(3) < 0) hit.push(3);
        if (i >= 7 && count(8, 0) === 8 && hit.indexOf(4) < 0) hit.push(4);
      }
      if (hit.length) out.push({ i: i, rules: hit, z: z[i] });
    }
    return out;
  };
  // Field width at half the central value, and flatness and symmetry over the central 80% of that width, both taken
  // about the central axis: flatness = 100 (max - min) / (max + min); symmetry = 100 max |D(x) - D(-x)| / D(0).
  qa.profileStats = function (pts) {
    const cax = interp(pts, 0), half = cax / 2; let L = NaN, R = NaN;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      if (isNaN(L) && a[1] < half && b[1] >= half) L = a[0] + (half - a[1]) / (b[1] - a[1]) * (b[0] - a[0]);
      if (a[1] >= half && b[1] < half) R = a[0] + (a[1] - half) / (a[1] - b[1]) * (b[0] - a[0]);
    }
    const width = R - L, lim = 0.4 * width; let mx = -Infinity, mn = Infinity, sym = 0;
    for (let k = 0; k <= 200; k++) { const t = lim * k / 200, a = interp(pts, t), b = interp(pts, -t); mx = Math.max(mx, a, b); mn = Math.min(mn, a, b); sym = Math.max(sym, Math.abs(a - b)); }
    return { cax: cax, left: L, right: R, width: width, centre: (L + R) / 2, flat: 100 * (mx - mn) / (mx + mn), sym: 100 * sym / cax, max: mx, min: mn };
  };

  // ---------- tolerances used on these pages ----------
  // src: a key in REFS below, or 'teach' for a value chosen by this program for teaching. `v` is the number the
  // simulators compare with. Values with a source were read from that document on 1 December 2026.
  qa.TOL = {};
  qa.addTol = function (list) { for (const t of list) qa.TOL[t.id] = t; };
  qa.tol = id => (qa.TOL[id] ? qa.TOL[id].v : NaN);
  qa.SOURCES = {
    mppg8b: 'AAPM MPPG 8.b (Krauss et al. 2023)',
    teach: 'This program’s teaching value',
  };

  // ---------- shared page pieces ----------
  BL.addStyle('qa', '.qa-verdict,.qa-acts{display:flex;flex-wrap:wrap;gap:var(--sp-2);align-items:center}' +
    '.qa-cell{width:calc(84px * var(--ts))}.wb-stage-body.qa-sheet{height:auto;max-height:none;overflow:visible;padding:var(--sp-3) var(--sp-4) var(--sp-4)}' +
    '#view:not([data-tier="compact"]) #qa-wb{--wb-chrome:194px}#view[data-tier="compact"] #qa-wb .wb-stage-body.has-panes:has(.wb-pane:not([hidden]) .chart){height:max(var(--stage-h),calc(240px + 128px * var(--ts)))}#view[data-tier="compact"] #qa-wb .wb-pane-layout{display:none}#qa-wb .wb-tiles .ui-tile-label .sym{text-transform:none;letter-spacing:0;white-space:nowrap}');       // with a tab row the stage would end just under half of the view: it takes the gap under the strip; on a phone a pane holds its whole chart (the legend, the tools and 240 px of plot), and one pane is all it has room for, so there is no choice of layout
  const KIT = BL.ui, ui = qa.ui = {};
  // a button of the kit: kind 'primary', 'quiet' or none; size 'small' or none
  // the main action carries a glyph, because a narrow toolbar shows the glyph alone
  ui.btn = (id, text, fn, kind, size) => KIT.button({ id: id, label: text, icon: kind === 'primary' && size === 'small' ? (/-open$/.test(id) ? 'plus' : 'play') : undefined, kind: kind || undefined, size: size || undefined, onClick: fn });
  // head: a column is a label (text) or [label] (numbers); a cell is a value or a node
  ui.table = (head, rows, id, caption, o) => KIT.table(Object.assign({ id: id, caption: caption || null, columns: head.map(c => (typeof c === 'string' ? { label: c } : { label: c[0], num: true })), rows: rows.map(r => r.map(c => (c === null || c === undefined ? '' : c))) }, o || {}));
  ui.chip = (kind, text) => h('span', { class: 'chip ' + kind, text: text });
  ui.pass = (ok, yes, no) => ui.chip(ok ? 'good' : 'bad', ok ? (yes || 'within tolerance') : (no || 'out of tolerance'));
  ui.mm = (v, d) => (isFinite(v) ? (+v.toFixed(d === undefined ? 2 : d) === 0 ? '' : v > 0 ? '+' : '−') + Math.abs(v).toFixed(d === undefined ? 2 : d) : '–');
  ui.faults = (id, kids) => KIT.group('Set the faults yourself', kids, { id: id, collapsible: true, open: false, hint: 'For a supervisor or a tutorial.' });
  ui.para = text => h('p', { text: text });
  ui.note = (text, id) => h('p', { class: 'small muted', id: id || null, text: text });

  // ---- one image on the stage. Pixels stay square: the picture is drawn at the largest whole number of screen pixels a pixel that
  // fits (nearest neighbour), times the zoom, or in quarter steps and smoothed where the whole number would leave a fifth of the room
  // empty; with a frame, a scale bar and, where the values matter, a colour bar. ghost: what to draw while there is no image. Lengths are mm at the isocentre plane, (0, 0) at the middle of the image.
  // qa.stageImage({ id, label, keys, describe, attrs, onPointer(kind, u, v, ev, m), onKey(ev, S), overlay(m, S), scale: false, ghost: { w, h, draw(m, S) } })
  //   -> { el, mount(), set({ img, lo, hi, invert, map, bar: { min, max, ticks, label, map } } | null, emptyText), draw(), tools(prefix), destroy() }
  // overlay gets the mapping m: { c, X(u), Y(v), S(mm) } in CSS pixels. The text of the picture follows the text size.
  qa.stageImage = function (o) {
    const can = h('canvas', Object.assign({ id: o.id, role: 'img', 'aria-label': o.label }, o.attrs || {}));
    let pic = null, off = null, words = 'No image yet.', S = null, m = null;
    const grey = KIT.colormap('gray');
    function plate() {
      const img = pic.img, lo = pic.lo === undefined ? 0 : pic.lo, hi = pic.hi === undefined ? 1 : pic.hi;
      off = document.createElement('canvas'); off.width = img.w; off.height = img.h;
      const oc = off.getContext('2d'); if (!oc) return;
      const id = oc.createImageData(img.w, img.h), d = id.data;
      for (let k = 0; k < img.data.length; k++) {
        const v = img.data[k];
        if (pic.map) { const col = pic.map(v); d[4 * k] = col[0]; d[4 * k + 1] = col[1]; d[4 * k + 2] = col[2]; }
        else { let t = (v - lo) / (hi - lo); t = t < 0 ? 0 : t > 1 ? 1 : t; if (pic.invert) t = 1 - t; const g = Math.round(255 * t); d[4 * k] = g; d[4 * k + 1] = g; d[4 * k + 2] = g; }
        d[4 * k + 3] = 255;
      }
      oc.putImageData(id, 0, 0);
    }
    function paint(c, St) {
      m = null;
      if (!pic && o.ghost) {
        const g = o.ghost, f = 3.2 * KIT.px(14), k = Math.min((St.w - 32) / g.w, (St.h - 24 - f) / g.h), x0 = St.w / 2, y0 = 12 + k * g.h / 2 + (St.h - 24 - f - k * g.h) / 2;
        c.save(); c.strokeStyle = BL.css('--screen-line'); c.lineWidth = 1; c.strokeRect(x0 - k * g.w / 2, y0 - k * g.h / 2, k * g.w, k * g.h); c.restore();
        g.draw({ c: c, X: u => x0 + k * u, Y: v => y0 - k * v, S: mm => k * mm }, St);
        St.text(words, St.w / 2, St.h - f / 2, { align: 'center', baseline: 'middle', size: 14, color: BL.css('--screen-dim') }); return;
      }
      if (!pic) { St.text(words, St.w / 2, St.h / 2, { align: 'center', baseline: 'middle', size: 14, color: BL.css('--screen-dim') }); return; }
      const img = pic.img, tx = KIT.px(12), foot = tx + 20, room = pic.bar ? KIT.px(34) + 34 : 0;
      const fit = r => Math.min((St.w - 24 - r) / img.w, (St.h - 10 - foot) / img.h) * St.dpr, whole = k => (k < 1 ? Math.max(0.05, k) : Math.floor(k) / k >= 0.8 ? Math.floor(k) : Math.floor(4 * k) / 4);
      const bar = pic.bar && (fit(room) >= 0.7 * fit(0) || St.w >= 520), s = whole(fit(bar ? room : 0)) / St.dpr, z = St.view.k;
      const W = img.w * s, H = img.h * s, ox = Math.round((St.w - W - (bar ? room : 0)) / 2), oy = Math.round(Math.max(10, (St.h - foot - H) / 2));
      const px = i => z * (ox + i * s) + St.view.x, py = j => z * (oy + j * s) + St.view.y;
      c.save(); c.imageSmoothingEnabled = (s * St.dpr) % 1 > 1e-6; if (off) c.drawImage(off, px(0), py(0), z * W, z * H); c.restore();
      c.save(); c.strokeStyle = BL.css('--screen-line'); c.lineWidth = 1; c.strokeRect(px(0) - 0.5, py(0) - 0.5, z * W + 1, z * H + 1); c.restore();
      m = { c: c, X: u => px(u / img.px + (img.w - 1) / 2 + 0.5), Y: v => py((img.h - 1) / 2 - v / img.px + 0.5), S: mm => mm / img.px * s * z,
        u: x => (((x - St.view.x) / z - ox) / s - 0.5 - (img.w - 1) / 2) * img.px, v: y => ((img.h - 1) / 2 - (((y - St.view.y) / z - oy) / s - 0.5)) * img.px, w: img.w * img.px, h: img.h * img.px };
      if (o.overlay) o.overlay(m, St);
      if (o.scale !== false) {
        const per = s * z / img.px, L = KIT.nice(Math.min(110, 0.45 * St.w) / per), x = Math.max(12, Math.round(px(0))), y = Math.min(St.h - 10, Math.round(py(img.h) + tx + 6)), col = BL.css('--screen-ink');
        const line = () => { c.beginPath(); c.moveTo(x, y); c.lineTo(x + L * per, y); c.moveTo(x + 1, y - 4); c.lineTo(x + 1, y + 4); c.moveTo(x + L * per - 1, y - 4); c.lineTo(x + L * per - 1, y + 4); c.stroke(); };
        c.save(); c.strokeStyle = BL.css('--screen'); c.lineWidth = 5; line(); c.strokeStyle = col; c.lineWidth = 2; line(); c.restore();
        St.text(L >= 10 ? fmt.sig(L / 10, 2) + ' cm' : fmt.sig(L, 2) + ' mm', x + L * per + 8, y, { size: 12, mono: true, baseline: 'middle', color: col });
      }
      if (bar) {
        const b = pic.bar, bh = Math.max(60, Math.min(170, H * 0.6)), bx = Math.min(St.w - room + 6, Math.round(ox + W + 14)), by = oy + (b.label ? tx + 10 : 8);
        if (z > 1) { c.save(); c.fillStyle = BL.css('--screen'); c.fillRect(bx - 8, 0, St.w - bx + 8, by + bh + 14); c.restore(); }
        St.colorBar(b.map || grey, { x: bx, y: by, w: 12, h: bh, min: b.min, max: b.max, ticks: b.ticks });
        if (b.label) St.text(b.label, bx, oy + tx, { size: 12, halo: false, color: BL.css('--screen-dim') });
      }
    }
    const so = { zoom: true, pan: false, maxZoom: 8, pad: 0, height: () => 720, draw: paint, describe: () => (o.describe ? o.describe(!!pic) : '') || (pic ? '' : words), keys: o.keys,
      onPointer: o.onPointer ? (kind, w, ev, p) => (m ? o.onPointer(kind, m.u(p[0]), m.v(p[1]), ev, m) : false) : undefined, onKey: o.onKey,
      onView: St => { const z = St.view.k > 1.001; if (!z && (St.view.x || St.view.y)) { St.view = { k: 1, x: 0, y: 0 }; St.redraw(); } so.pan = z && !o.onPointer; can.style.touchAction = so.pan ? 'none' : 'pan-x pan-y'; } };
    const V = { el: can };
    V.mount = () => { if (!S) S = KIT.stage(can, so); return V; };
    V.set = (p, empty) => { pic = p && p.img ? p : null; if (empty) words = empty; if (pic) plate(); if (S) S.drawNow(); return V; };
    V.draw = () => { if (S) S.drawNow(); };
    V.tools = prefix => (S ? S.tools(prefix) : []);
    V.destroy = () => { if (S) S.destroy(); S = null; };
    return V;
  };
  // marks on an image: each line on a dark edge, so it shows on a bright field and on a dark one
  const edged = (c, col, w, path) => { c.save(); c.lineCap = 'round'; c.beginPath(); path(); c.strokeStyle = BL.css('--screen'); c.lineWidth = w + 2.5; c.globalAlpha = 0.75; c.stroke(); c.globalAlpha = 1; c.strokeStyle = col; c.lineWidth = w; c.stroke(); c.restore(); };
  const cross = (m, u, v, col, r) => { const c = m.c, x = m.X(u), y = m.Y(v); edged(c, col, 1.5, () => { c.moveTo(x - r, y); c.lineTo(x + r, y); c.moveTo(x, y - r); c.lineTo(x, y + r); }); };
  const ring = (m, u, v, col, rmm) => { const c = m.c; edged(c, col, 1.5, () => { c.moveTo(m.X(u) + m.S(rmm), m.Y(v)); c.arc(m.X(u), m.Y(v), m.S(rmm), 0, 2 * Math.PI); }); };
  ui.cross = cross; ui.ring = ring; ui.edged = edged;

  const store = () => Object.assign({}, BL.store.get('qa', {}));
  const save = patch => BL.store.set('qa', Object.assign(store(), patch));
  qa.save = save; qa.saved = store;
  // one plain sentence for the status region when an analysis is worked out again (guarded, so the page works without it)
  const say = t => { try { if (BL.ui && BL.ui.announceResults) BL.ui.announceResults(t); } catch (e) { /* ignore */ } };
  qa.say = say;
  const newSeed = () => 1 + Math.floor(Math.random() * 2147483000);

  const mended = t => t.split(/(<sub>[^<]*<\/sub>)/).filter(Boolean).map(q => (q.indexOf('<sub>') === 0 ? h('sub', { text: q.slice(5, -6) }) : q));
  const marked = s => (/[{<]/.test(s) ? h('span', null, String(s).split(/(\{[^}]*\})/).filter(Boolean).map(q => (q[0] === '{' ? h('span', { class: 'sym' }, mended(q.slice(1, -1))) : mended(q)))) : s);

  // ---------- the bench of a test ----------
  // Every test is one set-up with its own address (#qa-<arg>). A test registers itself with
  //   qa.test({ arg, tab, kind, name, group, title, short, stage, limits, more, about(), surface, fresh(), build(P) })
  // build puts its controls in the dock, its actions in the toolbar and its picture on the stage once, and returns draw(), which
  // brings the read-outs, the pictures and the analysis up to date; a control's change runs its set and then P.draw(). fresh()
  // puts the test back to its start: it runs when the set-up is picked, not on going back. The topic tabs in the head and the
  // "Test" choice in the dock (qa.kinds) open another test in place, with its address, and keep what was measured (qa.go).
  const TESTS = qa.tests = [], KINDS = qa.kinds = {};
  const PURPOSE = 'Each test runs on a simulated linac with faults you cannot see. Take the measurement, analyse it, compare with tolerance, and say what you would do.';
  qa.test = t => { TESTS.push(t); return t; };
  function bench(root, t) {
    const wb = KIT.workbench({ id: 'qa-wb', section: 'qa', eyebrow: 'Beam lab', title: 'Machine QA', purpose: PURPOSE, stageTitle: t.stage || t.name, stage: t.surface ? 'surface' : undefined, limits: t.limits || null,
      aboutMore: t.more || undefined, about: t.about ? t.about() : null, presets: { view: 'qa', current: t.arg } });
    root.appendChild(wb.root);
    const P = { wb: wb, test: t, parts: [], paint: null }, UPD = [];
    let tileKey = '', tiles = [], main = null, traced = false;
    // controls: each reads its value through get and is set back to it at every draw; a set that returns false changes nothing
    const ctl = (make, o, more) => {
      const el = make(Object.assign({}, o, more, { value: o.get(), onChange: v => { if (o.set(v) !== false) P.draw(); } }));
      UPD.push(() => { const v = o.get(); if (String(el.value) !== String(v)) el.set(v, false); });
      return el;
    };
    P.num = o => ctl(KIT.number, o); P.seg = o => ctl(KIT.seg, o, { size: 'small' }); P.select = o => ctl(KIT.select, o); P.toggle = o => ctl(KIT.toggle, o, { check: true });
    P.group = (title, kids, o) => wb.rail.appendChild(KIT.group(title, kids, o));
    P.dock = el => wb.rail.appendChild(el);
    P.acts = (...b) => h('div', { class: 'qa-acts' }, b);
    P.own = (...b) => { for (const x of b) for (const y of [].concat(x)) if (y) wb.own(y); };
    // a run: it computes at once; the lamp, the stored run, the focus and the one sentence said come from the frame
    P.run = (label, job, sentence) => { wb.busy(true, { label: label }); let ok = false; try { job(); P.draw(); ok = true; } finally { wb.busy(false, { done: ok, say: (ok && sentence && sentence()) || undefined }); } };
    // pictures: one on the stage, or panes side by side (a chart is made when it is first drawn, in its place)
    P.image = o => { const V = qa.stageImage(o); P.parts.push(V); return V; };
    P.chart = (id, label) => {
      let ch = null; const box = h('div', { id: id, class: 'qa-plot' });
      const C = { el: box, get chart() { return ch; }, set: spec => { if (!ch) ch = new BL.Chart(box, { fill: true }); ch.set(Object.assign({ label: label }, spec)); return C; }, destroy: () => { if (ch) ch.destroy(); ch = null; } };
      P.parts.push(C); return C;
    };
    P.trace = C => { main = C; };
    P.show = V => { wb.stage.appendChild(V.el); if (V.mount) V.mount(); return V; };
    // a pane is [id, title, picture, caption, short name for the switch of a narrow page]
    P.panes = (list, o) => { wb.panes(list.map(p => ({ id: p[0], title: p[1], short: p[4] || p[1], el: p[2].el, caption: p[3] || null, min: 340 })), o); for (const p of list) if (p[2].mount) p[2].mount(); };
    P.sheet = el => { wb.stage.classList.add('qa-sheet'); wb.stage.appendChild(el); return el; };
    // the strip: the same tiles are brought up to date; other tiles take their place. The strip writes labels in capitals, so a
    // symbol or a unit in a label stands in braces, 'Largest {kV} to {MV} distance', and keeps its own letters
    P.tiles = (list, lead) => {
      list = (list || []).filter(Boolean);
      // before there is anything to read, the strip keeps its place: the read-out to come, empty, with what fills it
      if (!list.length && t.lead) list = [{ id: 'qa-lead-empty', label: t.lead, value: null, unit: '', sub: t.leadSub || 'load your data, or try the sample' }];
      if (!list.length) { if (tileKey) wb.strip.clear(); tileKey = ''; return; }
      const key = list.map(x => x.id + '=' + x.label).join('|');
      if (key !== tileKey) { tileKey = key; tiles = list.map(x => KIT.tile(Object.assign({}, x, { label: marked(x.label) }))); wb.strip.set(tiles, { lead: lead || 0 }); return; }
      list.forEach((x, i) => tiles[i].update({ value: x.value, unit: x.unit || '', sub: x.sub || '', state: x.state || '', stateLabel: x.stateLabel || '' }));
    };
    P.state = (text, kind, chip) => wb.status(text || null, chip ? { chip: { kind: kind, text: chip } } : undefined);
    // the analysis: built again at each draw; the focus stays on the control with the same id, and what was open stays open
    P.panels = list => {
      const a = document.activeElement, fid = a && a.id && wb.panels.contains(a) ? a.id : '';
      const open = Array.from(wb.panels.querySelectorAll('details')).filter(d => d.open && d.id).map(d => d.id);
      BL.clear(wb.panels); for (const p of list) if (p) wb.panels.appendChild(p);
      for (const id of open) { const d = BL.$(id); if (d) d.open = true; }
      if (fid) { const n = BL.$(fid); if (n && n.focus) { try { n.focus({ preventScroll: true }); } catch (e) { /* not essential */ } } }
    };
    P.reveal = (id, get, set, truth) => ui.btn(id, (get() ? 'Hide the ' : 'Reveal the ') + (truth || 'faults'), () => { set(!get()); P.draw(); }, null, 'small');
    P.draw = () => {
      if (P.dead) return;
      for (const f of UPD) f();
      if (P.paint) P.paint();
      if (main && main.chart && !traced) { traced = true; wb.trace({ chart: main.chart, datum: null }); }
    };
    P.destroy = () => { P.dead = true; for (const x of P.parts) { try { x.destroy(); } catch (e) { console.error(e); } } if (P.off) P.off(); };
    // the "Test" choice of the topic
    const K = KINDS[t.tab], mates = TESTS.filter(x => x.tab === t.tab);
    if (K && mates.length > 1) P.group('Test', [KIT.seg({ id: K.id, ariaLabel: 'Test', size: 'small', items: mates.map(x => [x.kind, x.name]), value: t.kind, onChange: k => qa.go(mates.find(x => x.kind === k).arg, K.id + '-' + k) })]).addEventListener('bl:control', ev => ev.stopPropagation(), true);   // it opens another set-up: that set-up is not "changed" by it
    return P;
  }

  // ---------- topic: isocentre ----------
  const WL_SET = [[0, 0, 0], [90, 0, 0], [180, 0, 0], [270, 0, 0], [0, 90, 0], [0, 270, 0], [0, 0, 45], [0, 0, 90], [0, 0, 315], [0, 0, 270]];
  qa.WL_SET = WL_SET;
  qa.wlMachine = function (seed) {
    const r = qa.rng(seed), a = r.range(0, 360), b = r.range(0, 360);
    const collR = r() < 0.3 ? 0 : r.range(0.15, 0.6), couchR = r() < 0.3 ? 0 : r.range(0.2, 0.9);
    return { ball: [+r.range(-1.5, 1.5).toFixed(2), +r.range(-1.5, 1.5).toFixed(2), +r.range(-1.5, 1.5).toFixed(2)], sag: r() < 0.3 ? 0 : +r.range(0.2, 0.8).toFixed(2),
      coll: [+(collR * cosd(a)).toFixed(2), +(collR * sind(a)).toFixed(2)], couch: [+(couchR * cosd(b)).toFixed(2), +(couchR * sind(b)).toFixed(2)] };
  };
  const starMachine = function (seed, scatter) {
    const r = qa.rng(seed), lines = [], s = scatter === undefined ? (r() < 0.35 ? r.range(0.05, 0.3) : r.range(0.5, 1.8)) : scatter, cx = r.range(-1.5, 1.5), cy = r.range(-1.5, 1.5);
    for (let k = 0; k < 6; k++) { const ang = 30 * k + r.range(-1.5, 1.5); lines.push({ ang: ang, off: -cx * sind(ang) + cy * cosd(ang) + s * r.range(-1, 1) }); }
    return { lines: lines, scatter: s };
  };
  qa.starMachine = starMachine;
  KINDS.iso = { id: 'qa-iso-kind', key: 'isoKind' };
  // the state of the topic's tests: made anew when a set-up is picked, kept while the trainee moves between the tests
  function freshWl(st) {
    const sv = store();
    Object.assign(st, { seed: sv.wlSeed || 20261, cfg: null, shots: [], sel: -1, G: 0, C: 0, T: 0, noise: 0.01, marks: true, reveal: false, edits: 0, sawFail: false, predDone: false, pred: null });
    st.cfg = sv.wlCfg || qa.wlMachine(st.seed);
  }
  function freshStar(st) { st.star = { seed: store().starSeed || 771, what: 'coll', m: null, img: null, found: null, res: null, reveal: false }; }
  function isoState() {
    if (qa.iso) return qa.iso;
    const st = qa.iso = { kind: 'wl' };
    st.shoot = (G, C, T) => { const img = qa.wlImage(st.cfg, G, C, T, { noise: st.noise, seed: st.seed + 31 * st.shots.length + 7 }); st.shots.push({ G: G, C: C, T: T, img: img, res: qa.wlAnalyse(img), mark: null }); st.sel = st.shots.length - 1; };
    st.solve = () => { const m = st.shots.filter(s => s.res).map(s => ({ G: s.G, C: s.C, T: s.T, du: s.res.du, dv: s.res.dv })); return m.length ? qa.wlSolve(m) : null; };
    freshWl(st); freshStar(st);
    return st;
  }
  const wlDist = s => Math.hypot(s.mark[0] - s.res.ball.u, s.mark[1] - s.res.ball.v);

  qa.test({ arg: 'wl', tab: 'iso', kind: 'wl', name: 'Winston-Lutz', group: 'Isocentre', title: 'Winston-Lutz: find the ball and the isocentre', short: 'Winston-Lutz', hint: 'guess the isocentre radius, then press Acquire the standard set of 10.',
    more: 'What the test measures',
    limits: 'The ball is a perfect sphere, the field edges are a smooth error-function penumbra, and the detector does not sag or tilt. Sag is in-plane only and follows a pure cosine; real gantries are less tidy. The automatic tool takes the field centre from the half-height outline and the ball from a weighted centroid; on noise-free images it recovers an offset to better than 0.05 mm (tested), and noise adds a few hundredths of a millimetre.',
    about: () => [ui.para('The beam should pass through the same point in the room whatever the gantry, collimator and couch angles. A small dense ball is set to the room lasers or the imaging isocentre, and a small field is imaged with the ball in it. In each image the distance from the centre of the field to the centre of the ball is how far that beam axis passes from the ball.'),
      ui.para('A set-up error of the ball shows as a pattern: a lateral or vertical offset swings from side to side as the gantry turns (as the cosine and sine of the gantry angle), and a longitudinal offset moves every image the same way. Fitting that pattern gives the ball offset in three dimensions, and the opposite of it is the couch correction. What the fit cannot remove is the machine: the beam axes do not all meet. The largest distance left over is the radius of the sphere that every tested beam axis passes through, taken here about the least-squares point (the smallest possible sphere can be slightly smaller).'),
      ui.para('The other lines separate the usual causes. A field centre that is off the collimator rotation axis moves round a circle as the collimator turns. A couch axis that misses the isocentre carries the ball round a circle as the couch turns. Gantry sag moves the beam axis towards and away from the gantry in step with the cosine of the gantry angle.')],
    fresh: () => freshWl(isoState()),
    build(P) {
      const st = isoState(), wb = P.wb; st.kind = 'wl';
      if (!st.pred) st.pred = W3.predict({ id: 'qa-predict-iso', prompt: 'What isocentre radius will the standard set give?', unit: 'mm', tolerance: 0.3, format: v => fmt.fix(v, 2) });
      if (st.pred && st.pred.el) wb.predictSlot(st.pred.el);
      const revealIso = () => {
        if (!st.pred || st.predDone) return;
        const g = W3.num(st.pred.value()), sol = st.solve(); if (g === null || !sol || !isFinite(sol.isoRadius)) return;
        try { st.pred.reveal(sol.isoRadius); } catch (e) { /* ignore */ } st.predDone = true;
      };
      const fixMission = sol => {
        if (!sol || st.shots.length < 8) return;
        const tolR = qa.tol('iso-radius'), pass = sol.isoRadius <= tolR && sol.maxAll <= tolR;
        if (!pass) { st.sawFail = true; return; }
        if (st.sawFail && st.edits > 0) { const r = Math.max(sol.isoRadius, sol.maxAll); W3.step('qa-wl-fix', 2); W3.done('qa-wl-fix', { stars: r <= 0.25 ? 3 : r <= 0.5 ? 2 : 1, value: r, unit: 'mm', note: 'Isocentre radius ' + sol.isoRadius.toFixed(2) + ' mm, largest miss ' + sol.maxAll.toFixed(2) + ' mm' }); }
      };
      // ---- dock
      const Q = [[0, '0°'], [90, '90°'], [180, '180°'], [270, '270°']];
      P.group('Angles of the next image', [P.seg({ id: 'qa-wl-g', label: 'Gantry', items: Q, get: () => st.G, set: v => { st.G = +v; } }), P.seg({ id: 'qa-wl-c', label: 'Collimator', items: Q, get: () => st.C, set: v => { st.C = +v; } }),
        P.seg({ id: 'qa-wl-t', label: 'Couch', items: [[0, '0°'], [45, '45°'], [90, '90°'], [315, '315°'], [270, '270°']], get: () => st.T, set: v => { st.T = +v; } })],
        { hint: 'A 5 mm ball on the couch top stands in for the target. The field is 20 mm × 20 mm; each image is 40 mm across at 0.25 mm per pixel, scaled to the isocentre plane. The isocentre radius is that of gantry and collimator rotation.' });
      P.group('Picture and machine', [P.toggle({ id: 'qa-wl-marks', label: 'Show the centres the tool found', get: () => st.marks, set: v => { st.marks = v; } }),
        P.acts(ui.btn('qa-wl-new', 'A new machine', () => { st.edits = 0; st.sawFail = false; st.predDone = false; if (st.pred) { try { st.pred.reset(); } catch (e) { /* ignore */ } } st.seed = newSeed(); st.cfg = qa.wlMachine(st.seed); st.shots = []; st.sel = -1; st.reveal = false; save({ wlSeed: st.seed, wlCfg: null }); P.draw(); }, null, 'small'))]);
      // a fault entered again at its present value is not an edit
      const at = (path, k) => (k === undefined ? st.cfg[path] : st.cfg[path][k]);
      const F = (id, label, path, k, max) => P.num({ id: 'qa-wl-f-' + id, label: label, step: 0.1, min: -(max || 3), max: max || 3, unit: 'mm', get: () => at(path, k),
        set: v => { if (at(path, k) === v) return false; st.edits++; W3.step('qa-wl-fix', 1); if (k === undefined) st.cfg[path] = v; else { st.cfg[path] = st.cfg[path].slice(); st.cfg[path][k] = v; } st.shots = []; st.sel = -1; save({ wlCfg: st.cfg }); } });
      P.dock(ui.faults('qa-wl-faults', [F('bx', 'Ball x', 'ball', 0), F('by', 'Ball y', 'ball', 1), F('bz', 'Ball z', 'ball', 2), F('sag', 'Gantry sag', 'sag', undefined, 2), F('eu', 'Collimator u', 'coll', 0, 2), F('ev', 'Collimator v', 'coll', 1, 2),
        F('cx', 'Couch axis x', 'couch', 0, 2), F('cy', 'Couch axis y', 'couch', 1, 2),
        P.num({ id: 'qa-wl-f-noise', label: 'Image noise', step: 0.5, min: 0, max: 5, unit: '%', get: () => 100 * st.noise, set: v => { st.noise = v / 100; st.shots = []; st.sel = -1; } })]));
      // ---- stage: the portal image, and every image's offset beside it
      const probe = h('span', { id: 'qa-wl-probe' }), title = h('span', { id: 'qa-wl-title' });
      const now = () => st.shots[st.sel], kb = qa.wlKey = { u: 0, v: 0, on: false };
      const kbSay = t => { try { KIT.announce(t); } catch (e) { /* the page works without the announcer */ } };
      // marking the ball centre: a click, or the keyboard (focus the image, arrows move a cursor by one pixel, Shift by 1 mm, Space or Enter marks)
      const markAt = (u, v) => {
        const s = now(); if (!s) return;
        s.mark = [u, v]; P.draw();
        if (s.res) { const d = wlDist(s); W3.step('qa-wl-mark', 1); if (d <= 0.5) W3.step('qa-wl-mark', 2); if (d <= 0.5) W3.done('qa-wl-mark', { stars: d <= 0.15 ? 3 : d <= 0.3 ? 2 : 1, value: d, unit: 'mm', note: 'Your mark is ' + d.toFixed(2) + ' mm from the fitted ball centre' }); }
      };
      const view = P.image({ id: 'qa-wl-canvas', attrs: { role: 'group', tabindex: '0' },
        label: 'Winston-Lutz image: a square field with the shadow of a ball. Arrow keys move a cursor by 0.25 mm, with Shift by 1 mm; Space marks the ball centre.',
        describe: () => (now() ? title.textContent + '.' : 'No image yet. Acquire an image to begin.'),
        // before there is an image: a drawing of one, lit as the image will be, with its two outlines named
        ghost: { w: 40, h: 40, draw(m, S) {
          const c = m.c, grey = KIT.colormap('gray').css, line = BL.css('--screen-ink'), name = (t, y) => { const w = S.textWidth(t, { size: 13 }) + 12, H = KIT.px(13) + 8; c.save(); c.fillStyle = BL.css('--screen'); c.fillRect(m.X(0) - w / 2, y - H / 2, w, H); c.restore(); S.text(t, m.X(0), y, { align: 'center', baseline: 'middle', size: 13, halo: false, color: line }); };
          c.save(); c.fillStyle = grey(0.06); c.fillRect(m.X(-20), m.Y(20), m.S(40), m.S(40)); c.fillStyle = grey(0.86); c.fillRect(m.X(-10), m.Y(10), m.S(20), m.S(20));
          c.fillStyle = grey(0.5); c.beginPath(); c.arc(m.X(0), m.Y(0), m.S(2.5), 0, 2 * Math.PI); c.fill(); c.restore();
          edged(c, BL.css('--ss1'), 1.5, () => { c.rect(m.X(-10), m.Y(10), m.S(20), m.S(20)); }); edged(c, BL.css('--ss3'), 1.5, () => { c.moveTo(m.X(2.5), m.Y(0)); c.arc(m.X(0), m.Y(0), m.S(2.5), 0, 2 * Math.PI); });
          name('Field 20 mm', (m.Y(20) + m.Y(10)) / 2); name('Ball 5 mm', (m.S(7.5) > 1.6 * KIT.px(13) + 8 ? m.Y(-2.5) + m.Y(-10) : m.Y(-10) + m.Y(-20)) / 2);      // under the ball, or under the field where the picture is small
        } },
        overlay(m) {
          const s = now(); if (!s) return;
          if (s.res && st.marks) { cross(m, s.res.field.u, s.res.field.v, BL.css('--ss1'), 14); ring(m, s.res.ball.u, s.res.ball.v, BL.css('--ss3'), 2.5); cross(m, s.res.ball.u, s.res.ball.v, BL.css('--ss3'), 5); }
          if (s.mark) cross(m, s.mark[0], s.mark[1], BL.css('--ss4'), 9);
          if (kb.on) cross(m, kb.u, kb.v, BL.css('--screen-ink'), 12);
        },
        onPointer(kind, u, v, ev, m) { if (kind !== 'down' || !now() || Math.abs(u) > m.w / 2 || Math.abs(v) > m.h / 2) return false; markAt(u, v); return true; },
        onKey(ev) {
          const s = now(), k = ev.key, arrow = k === 'ArrowLeft' || k === 'ArrowRight' || k === 'ArrowUp' || k === 'ArrowDown', mark = k === ' ' || k === 'Spacebar' || k === 'Enter';
          if (!arrow && !mark) return false;
          if (!s) { kbSay('No image yet. Acquire an image first.'); return true; }
          if (mark) { markAt(kb.u, kb.v); kbSay('Marked at ' + ui.mm(kb.u) + ', ' + ui.mm(kb.v) + ' mm' + (s.res ? ': ' + Math.hypot(kb.u - s.res.ball.u, kb.v - s.res.ball.v).toFixed(2) + ' mm from the tool’s ball centre' : '') + '.'); return true; }
          const step = ev.shiftKey ? 1 : s.img.px, lim = s.img.w / 2 * s.img.px;
          if (k === 'ArrowLeft') kb.u -= step; else if (k === 'ArrowRight') kb.u += step; else if (k === 'ArrowUp') kb.v += step; else kb.v -= step;
          kb.u = Math.max(-lim, Math.min(lim, +kb.u.toFixed(4))); kb.v = Math.max(-lim, Math.min(lim, +kb.v.toFixed(4)));
          view.draw(); kbSay('Cursor at ' + ui.mm(kb.u) + ', ' + ui.mm(kb.v) + ' mm');
          return true;
        } });
      view.el.addEventListener('focus', () => { const s = now(); kb.on = true; if (s && s.mark) { kb.u = s.mark[0]; kb.v = s.mark[1]; } view.draw(); kbSay(s ? 'Cursor at ' + ui.mm(kb.u) + ', ' + ui.mm(kb.v) + ' mm. Arrow keys move it, Space marks the ball centre.' : 'No image yet. Acquire an image first.'); });
      view.el.addEventListener('blur', () => { kb.on = false; view.draw(); });
      const plot = P.chart('qa-wl-chart', 'Ball centre minus field centre for each image');
      P.panes([['image', 'Portal image', view, null, 'Image'], ['offsets', 'Offsets', plot]]);
      P.trace(plot);
      // ---- toolbar
      P.own(ui.btn('qa-wl-shoot', 'Acquire this image', () => P.run('Image', () => { st.shoot(st.G, st.C, st.T); W3.step('qa-wl-mark', 0); }, () => { const l = st.shots[st.shots.length - 1]; return 'Image ' + st.shots.length + ' acquired: ball to field centre ' + (l.res ? l.res.dist.toFixed(2) + ' mm' : 'not found') + '.'; }), 'primary', 'small'),
        ui.btn('qa-wl-set', 'Acquire the standard set of 10', () => P.run('Standard set', () => { st.shots = []; for (const a of WL_SET) st.shoot(a[0], a[1], a[2]); W3.step('qa-wl-fix', 0); W3.step('qa-wl-mark', 0); revealIso(); }, () => { const sl = st.solve(); return sl ? 'Standard set of 10 acquired: isocentre radius ' + sl.isoRadius.toFixed(2) + ' mm, largest miss ' + sl.maxAll.toFixed(2) + ' mm.' : 'Standard set of 10 acquired.'; }), null, 'small'),
        ui.btn('qa-wl-clear', 'Clear', () => { st.shots = []; st.sel = -1; P.draw(); }, 'quiet', 'small'), view.tools('qa-wl'));
      return () => {
        const s = now(), sol = st.solve(), tolR = qa.tol('iso-radius'), n = st.shots.length;
        fixMission(sol);
        title.textContent = s ? 'Image ' + (st.sel + 1) + ' of ' + n + ': gantry ' + s.G + '°, collimator ' + s.C + '°, couch ' + s.T + '°' : 'No image yet: this is a drawing of one';
        view.set(s ? { img: s.img, lo: 0, hi: 1.05, bar: { min: 0, max: 1.05, ticks: [0, 0.5, 1], label: 'Signal' } } : null, 'Press Acquire this image to begin.');
        const yTop = Math.max(0.6, 1.15 * st.shots.reduce((a, q) => Math.max(a, q.res ? Math.abs(q.res.du) : 0, q.res ? Math.abs(q.res.dv) : 0), 0));
        const pts = k => st.shots.map((q, i) => [i + 1, q.res ? q.res[k] : NaN]).filter(p => isFinite(p[1]));
        plot.set({ x: { label: 'image', name: 'image', min: 0.5, max: Math.max(10, n) + 0.5 }, y: { label: 'offset, mm', unit: 'mm', min: -yTop, max: yTop }, legendAlways: true, empty: 'Each image adds its offset here.',
          series: n ? [{ name: 'Across, Δu', color: '--ss1', pts: pts('du'), markers: 'circle' }, { name: 'Up, Δv', color: '--ss4', pts: pts('dv'), markers: 'square', dash: [5, 3] }] : [] });
        probe.textContent = !s ? '' : s.res ? 'Field centre (blue cross) ' + ui.mm(s.res.field.u) + ', ' + ui.mm(s.res.field.v) + ' mm; ball (green ring) ' + ui.mm(s.res.ball.u) + ', ' + ui.mm(s.res.ball.v) + ' mm' + (s.mark ? '; your mark is ' + wlDist(s).toFixed(2) + ' mm from the tool’s ball centre.' : '. Click the ball, or focus the image and use the arrow keys and Space, to mark its centre by eye.') : 'The tool could not find a field and a ball in this image.';
        if (!s) wb.words(null); else if (!probe.isConnected) wb.words(probe);
        const pic = document.getElementById('qa-wl-canvas');   // the picture is described by the line once the line is on the page
        if (pic) { if (probe.isConnected) pic.setAttribute('aria-describedby', 'qa-wl-probe'); else pic.removeAttribute('aria-describedby'); }
        const ok1 = sol && sol.isoRadius <= tolR, ok2 = sol && sol.maxAll <= tolR;
        const one = n < 2;                       // one image cannot show an isocentre: the ball offset takes up all of it
        P.state(title, ok1 && ok2 ? 'good' : 'bad', sol && !one ? (ok1 && ok2 ? 'Within tolerance' : 'Over tolerance') : '');
        P.tiles(!sol ? [] : one ? [{ id: 'qa-wl-t-this', label: 'This image', value: s && s.res ? s.res.dist.toFixed(2) : null, unit: 'mm', sub: 'ball to field centre' },
          { id: 'qa-wl-t-iso', label: 'Isocentre radius', value: null, unit: '', sub: 'needs images at other angles' }] : [{ id: 'qa-wl-t-iso', label: 'Isocentre radius', value: sol.isoRadius.toFixed(2), unit: 'mm', sub: 'gantry and collimator; tolerance ' + tolR + ' mm', state: ok1 ? 'good' : 'bad', stateLabel: ok1 ? 'Within' : 'Over' },
          { id: 'qa-wl-t-max', label: 'Largest miss, all images', value: sol.maxAll.toFixed(2), unit: 'mm', sub: 'with couch rotation; tolerance ' + tolR + ' mm', state: ok2 ? 'good' : 'bad', stateLabel: ok2 ? 'Within' : 'Over' },
          { id: 'qa-wl-t-raw', label: 'Largest raw distance', value: sol.maxRaw.toFixed(2), unit: 'mm', sub: 'before the ball offset is taken out' },
          { id: 'qa-wl-t-this', label: 'This image', value: s && s.res ? s.res.dist.toFixed(2) : null, unit: 'mm', sub: 'ball to field centre' }]);
        const an = [];
        if (!sol) an.push(h('p', { class: 'small dim', text: 'The analysis appears when there is at least one image.' }));
        else {
          const dir = (v, pos, neg) => (isFinite(v) ? Math.abs(v).toFixed(2) + ' mm ' + (v >= 0 ? pos : neg) : 'not determined'), b = v => (isFinite(v) ? ui.mm(v) + ' mm' : 'not determined');
          an.push(h('div', { class: 'qa-verdict', id: 'qa-wl-verdict' }, one ? h('span', { class: 'chip', text: 'one image: add other angles' }) : ui.pass(ok1, 'radius within ' + tolR + ' mm', 'radius over ' + tolR + ' mm'), one ? null : ui.pass(ok2, 'with couch rotation: within ' + tolR + ' mm', 'with couch rotation: over ' + tolR + ' mm')));
          an.push(h('p', { id: 'qa-wl-shift', text: 'Couch correction to put the ball on the isocentre: ' + dir(sol.shift[0], 'towards +x (patient left)', 'towards −x (patient right)') + ', ' + dir(sol.shift[1], 'towards the gantry', 'away from the gantry') + ', ' + dir(sol.shift[2], 'up', 'down') + '.' }));
          const diag = [['Ball, lateral (x)', b(sol.ball[0])], ['Ball, longitudinal (y)', b(sol.ball[1])], ['Ball, vertical (z)', b(sol.ball[2])],
            ['Field centre off the collimator axis', sol.used[3] || sol.used[4] ? (sol.used[3] ? ui.mm(sol.coll[0]) : '?') + ', ' + (sol.used[4] ? ui.mm(sol.coll[1]) : '?') + ' mm' : 'needs more images'],
            ['Couch axis off the isocentre', sol.used[5] && sol.used[6] ? ui.mm(sol.couch[0]) + ', ' + ui.mm(sol.couch[1]) + ' mm (radius ' + Math.hypot(sol.couch[0], sol.couch[1]).toFixed(2) + ')' : 'needs couch angles'],
            ['In-plane gantry sag (amplitude)', isFinite(sol.sag) ? ui.mm(sol.sag) + ' mm' : 'needs more gantry angles'], ['Left unexplained by the model (rms)', sol.rms.toFixed(3) + ' mm']];
          an.push(h('dl', { class: 'kv small', id: 'qa-wl-diag' }, diag.map(r => [h('dt', { text: r[0] }), h('dd', { text: r[1] })])));
          if (!sol.used[4] && sol.used[1]) an.push(ui.note('With one collimator angle an in-plane offset of the field centre cannot be told from a longitudinal offset of the ball: both move every image the same way. Add collimator 90° and 270°.'));
        }
        an.push(P.acts(P.reveal('qa-wl-reveal', () => st.reveal, v => { st.reveal = v; })));
        if (st.reveal) { const c = st.cfg; an.push(h('div', { class: 'callout', id: 'qa-wl-truth' }, h('p', { class: 'small', text: 'This machine: ball at ' + ui.mm(c.ball[0]) + ', ' + ui.mm(c.ball[1]) + ', ' + ui.mm(c.ball[2]) + ' mm (x, y, z); field centre off the collimator axis by ' + ui.mm(c.coll[0]) + ', ' + ui.mm(c.coll[1]) + ' mm; couch axis off the isocentre by ' + ui.mm(c.couch[0]) + ', ' + ui.mm(c.couch[1]) + ' mm; gantry sag amplitude ' + c.sag.toFixed(2) + ' mm. Image noise is ' + fmt.fix(100 * st.noise, 1) + '% of the open-field signal.' }))); }
        const rows = st.shots.map((q, i) => [KIT.button({ id: 'qa-wl-view-' + i, label: String(i + 1), size: 'small', kind: 'quiet', pressed: i === st.sel, ariaLabel: 'Show image ' + (i + 1), onClick: () => { st.sel = i; P.draw(); } }), q.G + '°', q.C + '°', q.T + '°', q.res ? ui.mm(q.res.du) : '–', q.res ? ui.mm(q.res.dv) : '–', q.res ? q.res.dist.toFixed(2) : '–']);
        P.panels([KIT.panel('Isocentre and causes', an, { id: 'qa-wl-analysis' }),
          KIT.panel('Images: ball centre minus field centre', [n ? ui.table(['View', ['Gantry'], ['Coll.'], ['Couch'], ['Δu, mm'], ['Δv, mm'], ['Distance, mm']], rows, 'qa-wl-list', 'Images: ball centre minus field centre', { frozen: false, stack: false }) : h('p', { class: 'small dim', text: 'No images yet. Four gantry angles are the least that will locate the ball in three dimensions.' }),
            h('p', { class: 'small dim', text: 'u is across the image (cross-plane), v is up the image, towards the gantry (in-plane).' })], { id: 'qa-wl-images' })]);
      };
    } });

  const STAR_WHAT = { coll: ['Collimator', 'A film flat on the couch at the isocentre; a narrow slit field is exposed at six collimator angles.'], gantry: ['Gantry', 'A film on edge in the plane of gantry rotation; a narrow slit field is exposed at six gantry angles.'], couch: ['Couch', 'A film flat on the couch; a narrow slit field is exposed at six couch angles.'] };
  qa.test({ arg: 'star', tab: 'iso', kind: 'star', name: 'Star shot', group: 'Isocentre', title: 'Star shot: the smallest circle', lead: 'Smallest circle, radius', leadSub: 'find the spokes to measure it', short: 'Star shot',
    more: 'What the test measures',
    limits: 'The spokes are ideal straight lines with a Gaussian cross-section; film response, scanner distortion and marking errors are not modelled. The three kinds of star differ here only in their description: the same generator draws them.',
    about: () => [ui.para('Each exposure leaves a line on the film along the central plane of the slit. If the axis of rotation were perfect and the slit were centred on it, all the lines would cross at one point. They do not quite: the smallest circle that touches every line is the usual measure of how well that rotation holds its centre. Its radius is compared with a tolerance; its centre, compared with a mark made at the lasers or the cross-hair before exposure, shows where the radiation centre sits relative to them.'),
      ui.para('The tool walks round a circle on the image, finds the centre of each bright crossing, joins opposite crossings into lines, and then tries every set of three lines to find the smallest circle. A star shot tests one rotation at a time in one plane; the Winston-Lutz test puts all three rotations together in three dimensions.')],
    fresh: () => freshStar(isoState()),
    build(P) {
      const st = isoState(), S = st.star, wb = P.wb; st.kind = 'star';
      if (!S.m) S.m = starMachine(S.seed);
      if (!S.img) S.img = qa.starImage(S.m.lines, { noise: 0.01, seed: S.seed });
      const fresh = () => { S.img = qa.starImage(S.m.lines, { noise: 0.01, seed: S.seed }); S.found = null; S.res = null; S.reveal = false; };
      const film = () => { S.seed = newSeed(); S.m = starMachine(S.seed); fresh(); save({ starSeed: S.seed }); };
      const what = h('p', { class: 'ui-hint', id: 'qa-star-about' });
      P.group('Exposure', [P.seg({ id: 'qa-star-what', label: 'Rotation tested', items: [['coll', 'Collimator'], ['gantry', 'Gantry'], ['couch', 'Couch']], get: () => S.what, set: v => { S.what = v; film(); } }), what, P.acts(ui.btn('qa-star-new', 'A new film', () => { film(); P.draw(); }, null, 'small'))]);
      P.dock(ui.faults('qa-star-faults', [P.num({ id: 'qa-star-f-scatter', label: 'Spread of the spokes', step: 0.1, min: 0, max: 3, unit: 'mm', get: () => +S.m.scatter.toFixed(2), set: v => { S.m = starMachine(S.seed, v); fresh(); } })]));
      const view = P.image({ id: 'qa-star-canvas', label: 'Star-shot image: six spokes crossing near the centre', describe: () => STAR_WHAT[S.what][0] + ' star shot, 110 mm across.' + (S.res ? ' The smallest circle has a radius of ' + S.res.radius.toFixed(2) + ' mm.' : ' Not analysed yet.'),
        overlay(m) { if (!S.found || !S.res) return; m.c.save(); m.c.setLineDash([4, 4]); ring(m, 0, 0, BL.css('--ss1'), S.found.radius); m.c.restore(); ring(m, S.res.x, S.res.y, BL.css('--ss4'), Math.max(S.res.radius, 0.4)); } });
      // the enlarged view: the fitted spokes and the smallest circle, 8 mm across, on a 1 mm grid
      const can = h('canvas', { id: 'qa-star-zoom', role: 'img', 'aria-label': 'Enlarged view of where the spokes cross' });
      const Z = { el: can, S: null, mount() { Z.S = KIT.stage(can, { zoom: false, pad: 0, height: () => 720, describe: () => (S.res ? 'The fitted spokes and the smallest circle that touches them all, radius ' + S.res.radius.toFixed(2) + ' mm, 8 mm across.' : 'Run the analysis to see the fitted spokes.'),
        draw(c, V) {
          const k = Math.min(V.w, V.h) / 8, x0 = V.w / 2, y0 = V.h / 2, cx = S.res ? S.res.x : 0, cy = S.res ? S.res.y : 0, X = u => x0 + (u - cx) * k, Y = v => y0 - (v - cy) * k, nx = Math.ceil(x0 / k), ny = Math.ceil(y0 / k);
          c.save(); c.strokeStyle = BL.css('--screen-grid'); c.lineWidth = 1; c.beginPath();
          for (let g = -nx; g <= nx; g++) { c.moveTo(x0 + g * k, 0); c.lineTo(x0 + g * k, V.h); } for (let g = -ny; g <= ny; g++) { c.moveTo(0, y0 + g * k); c.lineTo(V.w, y0 + g * k); }
          c.stroke(); c.restore();
          if (!S.found || !S.res) { V.text('Run the analysis to see the fitted spokes.', x0, y0, { align: 'center', baseline: 'middle', size: 14, color: BL.css('--screen-dim') }); return; }
          for (const l of S.found.lines) { const a = -sind(l.ang), b = cosd(l.ang), px = l.off * a, py = l.off * b; edged(c, BL.css('--screen-ink'), 1.2, () => { c.moveTo(X(px - 40 * b), Y(py + 40 * a)); c.lineTo(X(px + 40 * b), Y(py - 40 * a)); }); }
          edged(c, BL.css('--ss4'), 2, () => { c.moveTo(x0 + S.res.radius * k, y0); c.arc(x0, y0, S.res.radius * k, 0, 2 * Math.PI); });
          c.save(); c.strokeStyle = BL.css('--screen-ink'); c.lineWidth = 2; c.beginPath(); c.moveTo(14, V.h - 12); c.lineTo(14 + k, V.h - 12); c.stroke(); c.restore();
          V.text('1 mm', 14 + k + 8, V.h - 12, { mono: true, baseline: 'middle' });
        } }); }, destroy() { if (Z.S) Z.S.destroy(); } };
      P.parts.push(Z);
      P.panes([['film', 'Film', view], ['zoom', 'Enlarged', Z]]);
      P.own(ui.btn('qa-star-analyse', 'Find the spokes and the smallest circle', () => P.run('Analysis', () => { S.found = qa.starFind(S.img); S.res = S.found.lines.length >= 3 ? qa.starSolve(S.found.lines) : null; },
        () => (S.res ? 'Star shot analysed: smallest circle radius ' + S.res.radius.toFixed(2) + ' mm from ' + S.found.lines.length + ' spokes.' : 'Star shot analysed: three clean spokes were not found.')), 'primary', 'small'), view.tools('qa-star'));
      return () => {
        const tolS = qa.tol('star-radius'), ok = S.res && S.res.radius <= tolS;
        what.textContent = STAR_WHAT[S.what][1];
        view.set({ img: S.img, lo: 0, hi: 1.1 }); if (Z.S) Z.S.drawNow();
        P.state(STAR_WHAT[S.what][0] + ' star shot, 110 mm across, 0.5 mm per pixel', ok ? 'good' : 'bad', S.res ? (ok ? 'Within tolerance' : 'Over tolerance') : '');
        P.tiles(!S.found ? [] : [{ id: 'qa-star-t-r', label: 'Smallest circle, radius', value: S.res ? S.res.radius.toFixed(2) : null, unit: 'mm', sub: 'tolerance ' + tolS + ' mm', state: S.res ? (ok ? 'good' : 'bad') : '', stateLabel: ok ? 'Within' : 'Over' },
          { id: 'qa-star-t-c', label: 'Its centre', value: S.res ? ui.mm(S.res.x) + ', ' + ui.mm(S.res.y) : null, unit: 'mm', sub: 'from the middle of the film' }, { id: 'qa-star-t-n', label: 'Spokes found', value: String(S.found.lines.length), sub: 'six were exposed' }]);
        const out = [];
        if (S.res) {
          out.push(h('div', { class: 'qa-verdict', id: 'qa-star-verdict' }, ui.pass(ok, 'radius within ' + tolS + ' mm', 'radius over ' + tolS + ' mm')));
          out.push(ui.table([['Spoke'], ['Angle, °'], ['Passes the circle centre at, mm']], S.found.lines.map((l, i) => [i + 1, l.ang.toFixed(2), ui.mm(-S.res.x * sind(l.ang) + S.res.y * cosd(l.ang) - l.off)]), 'qa-star-list', 'The spokes found'));
        } else out.push(h('p', { class: 'small dim', text: S.found ? 'The tool could not find three clean spokes.' : 'Press “Find the spokes” to run the analysis. The enlarged view then shows the fitted spokes and the smallest circle that touches them all.' }));
        out.push(P.acts(P.reveal('qa-star-reveal', () => S.reveal, v => { S.reveal = v; }, 'truth')));
        if (S.reveal) { const t = qa.starSolve(S.m.lines); out.push(h('div', { class: 'callout', id: 'qa-star-truth' }, h('p', { class: 'small', text: 'The spokes were drawn so that the smallest circle touching all six has a radius of ' + t.radius.toFixed(2) + ' mm.' }))); }
        P.panels([KIT.panel('Spoke by spoke', out, { id: 'qa-star-result', span: 'all' })]);
      };
    } });

  // ---------- topic: MLC ----------
  qa.mlcMachine = function (seed) {
    const r = qa.rng(seed), f = { noise: 0.04, leaf: null, bank: null, sag: 0 }, kind = r.int(4);
    if (kind === 0 || kind === 3) f.leaf = { pair: 3 + r.int(34), bank: r() < 0.5 ? 'A' : 'B', mm: +(r.sign() * r.range(0.6, 1.8)).toFixed(2) };
    if (kind === 1) f.bank = { bank: r() < 0.5 ? 'A' : 'B', mm: +(r.sign() * r.range(0.4, 1.2)).toFixed(2) };
    if (kind === 2 || kind === 3) f.sag = +(r.sign() * r.range(0.4, 1.1)).toFixed(2);
    return f;
  };
  KINDS.mlc = { id: 'qa-mlc-kind', key: 'mlcKind' };
  const freshPf = st => { st.seed = store().pfSeed || 4401; st.f = qa.mlcMachine(st.seed); st.gantry = 0; st.img = null; st.res = null; st.reveal = false; st.tolPF = qa.tol('mlc-position'); };
  const freshDlg = st => { st.dlg = { seed: store().dlgSeed || 9917, m: null, data: null, fit: null, show: false, ans: '', checked: null, reveal: false }; };
  const freshSpd = st => { st.speed = { seed: store().spdSeed || 5521, data: null }; };
  function mlcState() {
    if (qa.mlc) return qa.mlc;
    const st = qa.mlc = { kind: 'picket' };
    st.acquire = () => { st.img = qa.picketImage(null, qa.picketErrors(st.f, null, st.gantry, st.seed), { noise: 0.004, seed: st.seed + st.gantry }); st.res = null; };
    st.analyse = () => { if (!st.img) st.acquire(); st.res = qa.picketAnalyse(st.img, null); return st.res; };
    freshPf(st); freshDlg(st); freshSpd(st);
    return st;
  }
  const BANKS = (A, B) => [{ name: 'Bank A', color: '--ss1', pts: A.map((v, i) => [i + 1, v]) }, { name: 'Bank B', color: '--ss4', pts: B.map((v, i) => [i + 1, v]), dash: [5, 3] }];

  qa.test({ arg: 'picket', tab: 'mlc', kind: 'picket', name: 'Picket fence', group: 'MLC', title: 'Picket fence: leaf by leaf', lead: 'Largest tip error', leadSub: 'press Analyse leaf by leaf', short: 'Picket fence',
    more: 'Reading a picket fence',
    limits: 'Leaf ends are modelled as sharp edges blurred by a Gaussian, with a flat 1.5% transmission and no interleaf leakage or tongue-and-groove; the gap width relies on knowing the open-field signal, which the synthetic image fixes at 1. The image is taken as perfectly centred on the collimator axis, so an offset of a whole bank is visible here; on a real panel that needs the panel position to be known.',
    about: () => [ui.para('The leaves stop at a row of positions and a narrow gap is exposed at each, so the image is a set of thin strips. The eye is very good at this pattern: a leaf that stops short or long makes a kink in every strip, and a gap that is wider or narrower than its neighbours is brighter or dimmer. Numbers come from each leaf pair’s row of the image, strip by strip.'),
      ui.para('Two things are measured for each peak. Its centre is the mean of the two tip positions. The area under it is proportional to the width of the gap, whatever the blur, so it gives the difference of the two tips. From the two together each tip is known: a peak that moves without changing brightness means both leaves moved together (a carriage or gravity shift); a peak that grows on one side means one leaf moved. A whole bank that is offset changes every gap by the same amount, which the eye cannot see but the bank means show. Repeat at gantry 90° and 270°: a shift that changes sign between them is the weight of the leaves.')],
    fresh: () => freshPf(mlcState()),
    build(P) {
      const st = mlcState(); st.kind = 'picket';
      if (!st.img) st.acquire();
      P.group('Delivery', [P.seg({ id: 'qa-pf-gantry', label: 'Gantry', items: [[0, '0°'], [90, '90°'], [180, '180°'], [270, '270°']], get: () => st.gantry, set: v => { st.gantry = +v; st.acquire(); } }),
        P.num({ id: 'qa-pf-tol', label: 'Tolerance', step: 0.1, min: 0.1, max: 3, unit: 'mm', get: () => st.tolPF, set: v => { st.tolPF = v; } }),
        P.acts(ui.btn('qa-pf-new', 'A new MLC', () => { st.seed = newSeed(); st.f = qa.mlcMachine(st.seed); st.reveal = false; st.acquire(); save({ pfSeed: st.seed }); P.draw(); }, null, 'small'))],
        { hint: 'Seven strips, each a nominal 2 mm gap, 20 mm apart, on 40 leaf pairs 5 mm wide. Bank A carries the left tip of each gap, bank B the right. Leaf pair 1 is at the top.' });
      const leaf = (d, p) => { st.f.leaf = Object.assign({ pair: 0, bank: 'A', mm: 0 }, st.f.leaf, p); st.acquire(); };
      P.dock(ui.faults('qa-pf-faults', [P.num({ id: 'qa-pf-f-pair', label: 'Leaf pair', step: 1, min: 1, max: 40, get: () => (st.f.leaf ? st.f.leaf.pair + 1 : 1), set: v => leaf(0, { pair: Math.round(v) - 1 }) }),
        P.seg({ id: 'qa-pf-f-bank', label: 'Bank', items: [['A', 'A'], ['B', 'B']], get: () => (st.f.leaf ? st.f.leaf.bank : 'A'), set: v => leaf(0, { bank: v }) }),
        P.num({ id: 'qa-pf-f-leaf', label: 'Leaf error', step: 0.1, min: -3, max: 3, unit: 'mm', get: () => (st.f.leaf ? st.f.leaf.mm : 0), set: v => leaf(0, { mm: v }) }),
        P.num({ id: 'qa-pf-f-bankmm', label: 'Bank B offset', step: 0.1, min: -3, max: 3, unit: 'mm', get: () => (st.f.bank && st.f.bank.bank === 'B' ? st.f.bank.mm : 0), set: v => { st.f.bank = { bank: 'B', mm: v }; st.acquire(); } }),
        P.num({ id: 'qa-pf-f-sag', label: 'Gravity shift', step: 0.1, min: -3, max: 3, unit: 'mm', get: () => st.f.sag, set: v => { st.f.sag = v; st.acquire(); } })]));
      const view = P.image({ id: 'qa-pf-canvas', label: 'Picket-fence image: seven bright strips across forty leaf pairs', describe: () => 'Picket fence at gantry ' + st.gantry + '°, 160 mm by 200 mm.' + (st.res ? ' The largest tip error is at leaf ' + (st.res.worst.pair + 1) + st.res.worst.bank + '.' : ' Not analysed yet.'),
        overlay(m) {       // the leaf with the largest error, found by the analysis: its row, between brackets
          const R = st.res; if (!R) return;
          const y0 = m.Y(m.h / 2 - 5 * R.worst.pair), y1 = m.Y(m.h / 2 - 5 * (R.worst.pair + 1)), xl = m.X(-m.w / 2), xr = m.X(m.w / 2), col = BL.css('--screen-accent');
          edged(m.c, col, 2, () => { m.c.moveTo(xl + 8, y0); m.c.lineTo(xl + 2, y0); m.c.lineTo(xl + 2, y1); m.c.lineTo(xl + 8, y1); m.c.moveTo(xr - 8, y0); m.c.lineTo(xr - 2, y0); m.c.lineTo(xr - 2, y1); m.c.lineTo(xr - 8, y1); });
        } });
      const plot = P.chart('qa-pf-chart', 'Mean tip error for each leaf pair, both banks');
      P.panes([['image', 'Portal image', view, null, 'Image'], ['tips', 'Tip errors', plot, null, 'Tips']]); P.trace(plot);
      P.own(ui.btn('qa-pf-analyse', 'Analyse leaf by leaf', () => P.run('Analysis', () => st.analyse(), () => { const R = st.res; return R ? 'Picket fence analysed: largest tip error ' + ui.mm(R.worst.mm) + ' mm at leaf ' + (R.worst.pair + 1) + R.worst.bank + '.' : ''; }), 'primary', 'small'), view.tools('qa-pf'));
      return () => {
        const R = st.res, tol = st.tolPF, bad = [];
        view.set({ img: st.img, lo: 0, hi: 0.75, bar: { min: 0, max: 0.75, ticks: [0, 0.25, 0.5, 0.75], label: 'Signal' } });
        if (R) for (let p = 0; p < R.A.length; p++) { const a = Math.max.apply(null, R.A[p].map(Math.abs)), b = Math.max.apply(null, R.B[p].map(Math.abs)); if (a > tol) bad.push((p + 1) + 'A'); if (b > tol) bad.push((p + 1) + 'B'); }
        const lim = R ? Math.max(1.3 * tol, 1.15 * Math.abs(R.worst.mm)) : 1;
        plot.set({ x: { label: 'leaf pair', name: 'pair', min: 1, max: 40 }, y: { label: 'mean tip error, mm', unit: 'mm', min: -lim, max: lim }, legendAlways: true, empty: 'Analyse the image to see each leaf.',
          series: !R ? [] : BANKS(R.leafA, R.leafB).concat([{ name: 'Tolerance', color: '--ss3', pts: [[1, tol], [R.A.length, tol]], dash: [2, 3], width: 1.2 }, { color: '--ss3', pts: [[1, -tol], [R.A.length, -tol]], dash: [2, 3], width: 1.2 }]) });
        P.state('Gantry ' + st.gantry + '°, 160 mm × 200 mm, 0.5 mm per pixel', bad.length ? 'bad' : 'good', R ? (bad.length ? 'Over tolerance' : 'Within tolerance') : '');
        P.tiles(!R ? [] : [{ id: 'qa-pf-t-worst', label: 'Largest tip error', value: ui.mm(R.worst.mm), unit: 'mm', sub: 'leaf ' + (R.worst.pair + 1) + R.worst.bank + ', strip ' + (R.worst.picket + 1) + '; tolerance ' + tol + ' mm', state: Math.abs(R.worst.mm) <= tol ? 'good' : 'bad', stateLabel: Math.abs(R.worst.mm) <= tol ? 'Within' : 'Over' },
          { id: 'qa-pf-t-n', label: 'Tips over tolerance', value: String(bad.length), sub: 'of ' + 2 * R.A.length }, { id: 'qa-pf-t-a', label: 'Bank A mean', value: ui.mm(R.bankA), unit: 'mm', sub: 'left tips' }, { id: 'qa-pf-t-b', label: 'Bank B mean', value: ui.mm(R.bankB), unit: 'mm', sub: 'right tips' }]);
        const out = [];
        if (R) {
          const w = R.worst.pair;
          out.push(h('div', { class: 'qa-verdict', id: 'qa-pf-verdict' }, ui.pass(!bad.length, 'every leaf within ' + tol + ' mm', bad.length + ' leaf' + (bad.length > 1 ? ' tips' : ' tip') + ' over ' + tol + ' mm'), bad.length ? h('span', { class: 'small muted', text: bad.length > 12 ? 'Most of a bank: look at the bank means.' : 'Leaves ' + bad.join(', ') }) : null));
          out.push(ui.table([['Strip'], ['Position, mm'], ['Leaf ' + (w + 1) + 'A, mm'], ['Leaf ' + (w + 1) + 'B, mm'], ['Gap width, mm']], qa.PF0.pickets.map((x, k) => [k + 1, x, ui.mm(R.A[w][k]), ui.mm(R.B[w][k]), R.width[w][k].toFixed(2)]), 'qa-pf-list', 'The worst leaf pair, strip by strip', { stack: false }));
        } else out.push(h('p', { class: 'small dim', text: 'Look at the image first: a strip that bends, or one that is brighter or dimmer in one row, is a leaf out of place. Then run the analysis.' }));
        out.push(P.acts(P.reveal('qa-pf-reveal', () => st.reveal, v => { st.reveal = v; })));
        if (st.reveal) { const f = st.f, parts = []; if (f.leaf) parts.push('leaf ' + (f.leaf.pair + 1) + f.leaf.bank + ' is out by ' + ui.mm(f.leaf.mm) + ' mm'); if (f.bank) parts.push('bank ' + f.bank.bank + ' is offset by ' + ui.mm(f.bank.mm) + ' mm'); if (f.sag) parts.push('both banks shift by ' + ui.mm(f.sag) + ' mm × sin(gantry angle) under gravity'); out.push(h('div', { class: 'callout', id: 'qa-pf-truth' }, h('p', { class: 'small', text: (parts.length ? 'This MLC: ' + parts.join('; ') + '.' : 'This MLC has no deliberate fault.') + ' Every tip also has a random positioning error of ' + f.noise + ' mm (one standard deviation).' }))); }
        P.panels([KIT.panel('The worst leaf pair, strip by strip', out, { id: 'qa-pf-result', span: 'all' })]);
      };
    } });

  qa.test({ arg: 'dlg', tab: 'mlc', kind: 'dlg', name: 'Sweeping gap and transmission', group: 'MLC', title: 'Sweeping gap: the dosimetric leaf gap', lead: 'Dosimetric leaf gap', leadSub: 'press Take the readings', short: 'Sweeping gap', stage: 'Sweeping gap',
    more: 'Why the gap is wider than it looks',
    limits: 'The model is exactly the straight line the analysis assumes, with random noise only: no dependence on field size, depth, off-axis position, chamber volume or leaf speed. The values of the gap and transmission are drawn from typical ranges for rounded-end MLCs and belong to no particular machine.',
    about: () => [ui.para('Rounded leaf ends let some beam through near the tip, so a pair of leaves set to a gap g behaves, for dose, like a slightly wider gap g + δ. That extra width δ is the dosimetric leaf gap (LoSasso, Chui and Ling, Medical Physics 25, 1919, 1998, introduced the idea as a leaf-gap offset). It matters most for sliding-window and VMAT fields built from many narrow gaps: an error of a few tenths of a millimetre in δ is a dose error of a few percent when the mean gap is about 1 cm, because the fractional error is roughly the error in δ divided by the mean gap.'),
      ui.para('The sweeping-gap test finds δ without imaging. A gap moving at constant speed exposes the chamber for a time proportional to g + δ, so the reading rises as a straight line with gap, and the line cuts the gap axis at −δ. The leaves also transmit a little for the rest of the travel, and that part must be taken off first. Leaf transmission itself is the closed-leaf reading divided by the open-field reading, averaged over the two banks.')],
    fresh: () => freshDlg(mlcState()),
    build(P) {
      const st = mlcState(), D = st.dlg, GAPS = [2, 4, 6, 10, 14, 16, 20]; st.kind = 'dlg';
      const make = () => { const r = qa.rng(D.seed); D.m = { dlg: +r.range(0.9, 2.3).toFixed(2), trans: +r.range(0.011, 0.019).toFixed(4), open: +r.range(18, 22).toFixed(2), noise: 0.0012, base: 0 }; D.m.base = +(D.m.dlg + (r() < 0.5 ? 0 : r.sign() * r.range(0.25, 0.5))).toFixed(2); };
      if (!D.m) make();
      const measure = st.measureDlg = () => { D.data = qa.sweepReadings(D.m, GAPS, D.seed); D.fit = qa.dlgFit(D.data.gaps, D.data.R, D.data.RT, D.data.L); D.checked = null; };
      P.group('The measurement', [P.acts(ui.btn('qa-dlg-new', 'A new MLC', () => { D.seed = newSeed(); D.data = null; D.fit = null; D.show = false; D.reveal = false; D.ans = ''; D.checked = null; make(); save({ dlgSeed: D.seed }); P.draw(); }, null, 'small'))],
        { hint: 'A Farmer-type chamber on the axis at 10 cm depth. Seven gaps are swept across a 120 mm travel at constant speed, each for the same monitor units, then the field is delivered open and with the leaves of each bank closed over the chamber.' });
      const ans = KIT.field('Your dosimetric leaf gap, mm', h('input', { class: 'input num', type: 'text', inputmode: 'decimal', id: 'qa-dlg-answer', autocomplete: 'off' }), { id: 'qa-dlg-answer' });
      const inp = ans.querySelector('#qa-dlg-answer'); inp.addEventListener('change', () => { D.ans = inp.value; });
      const mark = h('span', { id: 'qa-dlg-mark' });
      P.group('Your answer', [ans, P.acts(ui.btn('qa-dlg-check', 'Check', () => {
        D.ans = inp.value; const v = parseFloat(String(D.ans).replace(',', '.')); D.checked = isFinite(v) && D.fit ? Math.abs(v - D.fit.dlg) <= 0.05 : null; P.draw();
        say(!D.fit ? 'Take the readings first' : D.checked === true ? 'Your dosimetric leaf gap agrees with the fit' : D.checked === false ? 'Your dosimetric leaf gap does not agree with the fit: check again' : 'Enter a number for the dosimetric leaf gap');
      }, null, 'small'), mark)]);
      const plot = P.show(P.chart('qa-dlg-chart', 'Sweeping-gap readings against gap')); P.trace(plot);
      const go = ui.btn('qa-dlg-measure', 'Take the readings', () => P.run('Readings', measure, () => 'Readings taken for seven gaps: open field ' + D.data.open.toFixed(2) + ' nC, leaf transmission ' + (100 * D.data.RT / D.data.open).toFixed(2) + ' per cent.'), 'primary', 'small');
      const fit = ui.btn('qa-dlg-fit', 'Show the fit', () => { if (!D.data) { say('Take the readings first'); return; } D.show = !D.show; P.draw(); }, null, 'small');
      P.own(go, fit);
      return () => {
        const f = D.fit, on = D.data && D.show, dTol = qa.tol('dlg-change'), ok = f && Math.abs(f.dlg - D.m.base) <= dTol, col = i => [D.data.gaps[i], D.data.R[i]];
        go.setLabel(D.data ? 'Measure again' : 'Take the readings'); fit.setLabel(D.show ? 'Hide the fit' : 'Show the fit'); fit.hidden = !D.data;
        if (inp.value !== D.ans) inp.value = D.ans;
        BL.clear(mark); if (D.checked !== null && D.checked !== undefined) mark.appendChild(D.checked ? ui.chip('good', 'agrees with the fit') : ui.chip('bad', 'check again'));
        plot.set({ x: { label: 'nominal gap, mm', name: 'gap', unit: 'mm', min: on ? -4 : 0, max: 21 }, y: { label: on ? 'reading, nC' : 'reading as taken, nC', unit: 'nC', min: 0 }, legendAlways: true, empty: 'Take the readings to see them against the gap.', marks: on ? [{ x: -f.dlg, label: '−DLG' }] : [],
          series: !D.data ? [] : [{ name: 'Readings as taken', color: on ? '--ss2' : '--ss1', pts: D.data.gaps.map((g, i) => col(i)), width: 0.01, markers: on ? 'square' : 'circle' }].concat(!on ? [] : [{ name: 'Corrected for transmission', color: '--ss1', pts: D.data.gaps.map((g, i) => [g, f.corrected[i]]), width: 0.01, markers: 'circle' }, { name: 'Fitted line', color: '--ss4', pts: [[-f.dlg, 0], [21, f.intercept + f.slope * 21]], dash: [5, 3] }]) });
        P.state(D.data ? 'Seven sweeping gaps, one open field, both banks closed' : 'No readings yet', ok ? 'good' : 'bad', on ? (ok ? 'Within tolerance' : 'Over tolerance') : '');
        P.tiles(!D.data ? [] : [{ id: 'qa-dlg-t-gap', label: 'Dosimetric leaf gap', value: on ? f.dlg.toFixed(2) : null, unit: on ? 'mm' : '', sub: on ? 'planning system ' + D.m.base.toFixed(2) + ' mm' : 'work it out, then show the fit', state: on ? (ok ? 'good' : 'bad') : '', stateLabel: ok ? 'Agrees' : 'Differs' },
          { id: 'qa-dlg-t-open', label: 'Open field', value: D.data.open.toFixed(2), unit: 'nC', sub: 'the reading with no leaves' }, { id: 'qa-dlg-t-rt', label: 'Leaves closed', value: D.data.RT.toFixed(3), unit: 'nC', sub: 'both banks over the chamber' }, { id: 'qa-dlg-t-tr', label: 'Leaf transmission', value: (100 * D.data.RT / D.data.open).toFixed(2), unit: '%', sub: 'closed ÷ open' }]);
        const res = [];
        if (!D.data) res.push(h('p', { class: 'small dim', text: 'Take the readings first.' }));
        else {
          res.push(h('p', { class: 'prose', text: 'Work it out yourself first. From each reading take away the transmission through the leaves for the part of the travel when the chamber is covered, R_T × (1 − gap ÷ 120 mm). Fit a straight line to the corrected readings against gap. The dosimetric leaf gap is the intercept divided by the slope: the gap at which the line would reach zero, with its sign changed.' }));
          if (D.show) {
            res.push(h('div', { class: 'qa-verdict' }, ui.pass(ok, 'within ' + dTol + ' mm of the planning system', 'differs from the planning system by more than ' + dTol + ' mm')));
            res.push(h('dl', { class: 'kv small', id: 'qa-dlg-out' }, [['Slope', f.slope.toFixed(4) + ' nC/mm'], ['Intercept', f.intercept.toFixed(4) + ' nC'], ['Dosimetric leaf gap', f.dlg.toFixed(2) + ' mm'], ['Value in the planning system', D.m.base.toFixed(2) + ' mm']].map(r => [h('dt', { text: r[0] }), h('dd', { text: r[1] })])));
          }
          res.push(P.acts(P.reveal('qa-dlg-reveal', () => D.reveal, v => { D.reveal = v; }, 'truth')));
          if (D.reveal) res.push(h('div', { class: 'callout', id: 'qa-dlg-truth' }, h('p', { class: 'small', text: 'This MLC was built with a leaf gap of ' + D.m.dlg.toFixed(2) + ' mm and a transmission of ' + (100 * D.m.trans).toFixed(2) + '%. Each reading carries 0.12% noise, which moves the fitted gap by a few hundredths of a millimetre.' })));
        }
        P.panels([KIT.panel('Dosimetric leaf gap', res, { id: 'qa-dlg-result' }),
          D.data ? KIT.panel('The readings', [ui.table([['Sweeping gap, mm'], ['Reading, nC'], ['Transmission part, nC'], ['Corrected, nC']], D.data.gaps.map((g, i) => [g, D.data.R[i].toFixed(3), D.show ? (D.data.RT * (1 - g / D.data.L)).toFixed(3) : '–', D.show ? f.corrected[i].toFixed(3) : '–']), 'qa-dlg-list', 'The readings for each gap')], { id: 'qa-dlg-readings' }) : null]);
      };
    } });

  qa.test({ arg: 'speed', tab: 'mlc', kind: 'speed', name: 'Leaf speed', group: 'MLC', title: 'Leaf speed: a leaf that lags', lead: 'Largest loss of speed', leadSub: 'press Run the leaf speed test', short: 'Leaf speed',
    more: 'Why speed matters',
    limits: 'Speeds are drawn at random about one commissioned value with at most one slow leaf; acceleration, gravity and the dependence on gantry angle are left out.',
    about: () => [ui.para('In dynamic delivery the controller holds the beam when a leaf falls behind its planned position by more than a set distance. A leaf with a tired motor or a sticking track still reaches its positions, so a static picket fence looks perfect, but in a fast sliding-window or VMAT field it lags, the beam holds off, and the delivery slows or the interlock trips. Timing each leaf over a long travel finds it before the patients do.')],
    fresh: () => freshSpd(mlcState()),
    build(P) {
      const st = mlcState(), S = st.speed; st.kind = 'speed';
      const run = st.runSpeed = () => { const r = qa.rng(S.seed), nominal = 2.5, slow = r() < 0.7 ? 2 + r.int(36) : -1, drop = r.range(0.4, 1.1), A = [], B = [];
        for (let p = 0; p < 40; p++) { A.push(nominal + 0.03 * r.gauss() - (p === slow ? drop : 0)); B.push(nominal + 0.03 * r.gauss()); }
        S.data = { A: A, B: B, nominal: nominal, slow: slow, drop: drop }; };
      const worstOf = d => { let worst = 0, wi = ''; for (let p = 0; p < 40; p++) { if (d.nominal - d.A[p] > worst) { worst = d.nominal - d.A[p]; wi = (p + 1) + 'A'; } if (d.nominal - d.B[p] > worst) { worst = d.nominal - d.B[p]; wi = (p + 1) + 'B'; } } return { v: worst, leaf: wi }; };
      P.group('The measurement', [P.acts(ui.btn('qa-spd-new', 'A new MLC', () => { S.seed = newSeed(); S.data = null; save({ spdSeed: S.seed }); P.draw(); }, null, 'small'))], { hint: 'Every leaf is driven 100 mm at its commissioned speed and timed from the machine’s position record. Speed = distance ÷ time.' });
      const plot = P.show(P.chart('qa-spd-chart', 'Leaf speed for each leaf, both banks')); P.trace(plot);
      const go = ui.btn('qa-spd-run', 'Run the leaf speed test', () => P.run('Leaf speed test', run, () => 'Leaf speed test finished: largest loss of speed ' + worstOf(S.data).v.toFixed(2) + ' cm/s.'), 'primary', 'small');
      P.own(go);
      return () => {
        const d = S.data, tol = qa.tol('mlc-speed'), w = d ? worstOf(d) : null, ok = w && w.v <= tol;
        go.setLabel(d ? 'Run again' : 'Run the leaf speed test');
        plot.set({ x: { label: 'leaf pair', name: 'pair', min: 1, max: 40 }, y: { label: 'leaf speed, cm/s', unit: 'cm/s', min: 1, max: 3 }, legendAlways: true, empty: 'Run the test to see the speed of each leaf.',
          series: !d ? [] : BANKS(d.A, d.B).concat([{ name: 'Lowest acceptable', color: '--ss3', pts: [[1, d.nominal - tol], [40, d.nominal - tol]], dash: [2, 3], width: 1.2 }]) });
        P.state(d ? '80 leaves timed over 100 mm' : 'Not run yet', ok ? 'good' : 'bad', d ? (ok ? 'Within tolerance' : 'Over tolerance') : '');
        P.tiles(!d ? [] : [{ id: 'qa-spd-t-loss', label: 'Largest loss of speed', value: w.v.toFixed(2), unit: 'cm/s', sub: 'tolerance ' + tol + ' cm/s', state: ok ? 'good' : 'bad', stateLabel: ok ? 'Within' : 'Over' }, { id: 'qa-spd-t-leaf', label: 'Leaf', value: w.leaf || '–', sub: 'the slowest of 80' }, { id: 'qa-spd-t-nom', label: 'Commissioned speed', value: d.nominal.toFixed(2), unit: 'cm/s', sub: 'every leaf, when accepted' }]);
        P.panels([d ? KIT.panel('Against the tolerance', [h('div', { class: 'qa-verdict', id: 'qa-spd-verdict' }, ui.pass(ok, 'no leaf has lost more than ' + tol + ' cm/s', 'leaf ' + w.leaf + ' has lost more than ' + tol + ' cm/s'))], { id: 'qa-spd-result', span: 'all' }) : null]);
      };
    } });

  // ---------- topic: gamma ----------
  // The reference plan: three overlapping MLC-shaped segments on 20 leaf pairs of 5 mm, blurred at the edges.
  qa.gammaField = function (o) {
    o = o || {};
    const w = 120, hh = 100, px = 1, img = qa.image(w, hh, px), sx = o.shift || 0, k = o.output || 1, leaf = o.leaf || 0, s = 3 * Math.SQRT2, SEG = [[0.5, 0], [0.3, 1], [0.2, 2]];
    const tips = (p, q) => { const t = (p + 0.5) / 20; return q === 0 ? [-38 + 10 * Math.sin(3.1 * t), 36 - 8 * Math.sin(2.4 * t + 0.6)] : q === 1 ? [-18 + 9 * Math.cos(4.2 * t), 30 - 12 * t] : [-30 + 22 * t, 4 + 16 * Math.sin(3.0 * t)]; };
    const rows = [];
    for (let p = 0; p < 20; p++) { const row = new Float32Array(w); for (let i = 0; i < w; i++) { const x = U(img, i) - sx; let D = 0; for (const sgm of SEG) { const t = tips(p, sgm[1]), xr = t[1] + (p === 9 ? leaf : 0); D += sgm[0] * 0.5 * (erf((x - t[0]) / s) - erf((x - xr) / s)); } row[i] = D; } rows.push(row); }
    for (let j = 0; j < hh; j++) { const fp = j / 5 - 0.5, p0 = Math.max(0, Math.min(19, Math.floor(fp))), p1 = Math.min(19, p0 + 1), f = Math.max(0, Math.min(1, (fp - p0 - 0.3) / 0.4)); for (let i = 0; i < w; i++) img.data[j * w + i] = 100 * k * ((1 - f) * rows[p0][i] + f * rows[p1][i]); }
    return img;
  };
  qa.gammaProfile = function (o) {
    o = o || {};
    const x = [], d = [], s = 3 * Math.SQRT2, k = o.output || 1, sh = o.shift || 0, leaf = o.leaf || 0, box = (t, a, b) => 0.5 * (erf((t - a) / s) - erf((t - b) / s));
    for (let i = 0; i <= 240; i++) { const t = -60 + 0.5 * i; x.push(t); d.push(100 * k * (0.6 * box(t - sh, -40, 40) + 0.4 * box(t - sh, -15, 25 + leaf))); }
    return { x: x, d: d };
  };
  const GERR = { none: ['No error', {}], shift: ['3 mm shift', { shift: 3 }], output: ['3% output', { output: 1.03 }], leaf: ['One leaf out 2 mm', { leaf: 2 }] };
  const GCRIT = [[3, 3, false], [3, 2, false], [2, 2, false], [2, 2, true], [1, 1, false]];
  qa.GERR = GERR; qa.GCRIT = GCRIT;
  qa.gammaRun = function (dim, err, o) {
    if (dim === '1d') { const r = qa.gammaProfile({}), e = qa.gammaProfile(GERR[err][1]); return Object.assign(qa.gamma1d(r.x, r.d, e.d, o), { x: r.x, ref: r.d, ev: e.d }); }
    const r = qa.gammaField({}), e = qa.gammaField(GERR[err][1]); return Object.assign(qa.gamma2d(r, e, o), { ref: r, ev: e });
  };
  const gcol = qa.gammaColour = v => { if (!(v === v)) return [20, 26, 38]; const t = Math.min(1, v), a = Math.min(1, Math.max(0, v - 1)); return v <= 1 ? [Math.round(30 + 60 * t), Math.round(80 + 110 * t), Math.round(170 + 60 * t)] : [Math.round(235 + 20 * a), Math.round(150 - 100 * a), Math.round(60 - 20 * a)]; };
  // the gamma colours as a colour bar: ten even steps, so the change from passing to failing stands at 1
  qa.gammaBar = { min: 0, max: 2, ticks: [0, 1, 2], label: 'Gamma', map: { map: 'even', css: t => 'rgb(' + gcol(2 * t).join(',') + ')' } };
  KINDS.gamma = { id: 'qa-gamma-kind', key: 'gammaKind' };
  function gamState() { return qa.gam || (qa.gam = Object.assign({ dim: '2d', err: 'shift', dd: 3, dta: 3, thr: 10, local: false, table: null }, store().gamma || {}, { table: null })); }
  const freshGam = dim => () => { qa.gam = null; const g = gamState(); g.dim = dim; };
  // the comparison in one sentence: the error on show (or the shift) at 3% / 3 mm and at 2% / 2 mm
  const compared = st => { const e = ['shift', 'output', 'leaf'], k = Math.max(0, e.indexOf(st.err)), p = i => (100 * st.table[i][k]).toFixed(1) + '%'; return GERR[e[k]][0] + ': ' + p(0) + ' of the points pass at 3% / 3 mm, ' + p(2) + ' at 2% / 2 mm'; };
  const gammaTest = dim => ({
    more: 'What gamma is, and what it is not',
    limits: 'Both distributions are computed, not measured: no detector noise, no detector spacing, and both are on the same 1 mm grid (0.5 mm for the profile). The search is exact for straight-line (1D) or flat-triangle (2D) interpolation between samples and stops at γ = 2. The field is an invented three-segment pattern, not a clinical plan.',
    about: () => [ui.para('A dose difference alone fails everywhere in a steep gradient, where a tiny misalignment changes the dose a lot. A distance to agreement alone fails in flat regions. Gamma (Low, Harms, Mutic and Purdy, Medical Physics 25, 656, 1998) combines them: for each reference point, look over the evaluated distribution for the point that is closest when distance is counted in units of the distance criterion and dose difference in units of the dose criterion. γ = min √[(distance ÷ DTA)² + (dose difference ÷ ΔD)²], and the point passes if γ ≤ 1.'),
      ui.para('Two checks worth doing by hand. A pure shift s of a sharp edge gives γ = s ÷ DTA at the edge. A shift s of a ramp of gradient g gives γ = s ÷ √(DTA² + (ΔD ÷ g)²), always smaller. Both are tested for this implementation. Global normalisation measures the dose difference against one dose, usually the maximum, so 3% global is a very large error at a point receiving 20%; local normalisation measures it against the dose at that point and is far stricter in low doses.'),
      ui.para('The pass rate is one number for the whole field. It says nothing about where the failing points are or what they would do to the patient, and with loose criteria a systematic error can leave it untouched: try the 3% output error at 3% / 3 mm. Look at the map, tighten the criteria, and ask what error the test could not have seen.')],
    fresh: freshGam(dim),
    build(P) {
      const st = gamState(), wb = P.wb; st.dim = dim;
      const opts = () => ({ dd: st.dd, dta: st.dta, thr: st.thr, local: st.local });
      { const gp = W3.predictNow({ id: 'qa-predict-gamma', prompt: 'Before you start: a uniform 3 per cent output error is judged with 3 % / 3 mm criteria (global, 10 % threshold). What pass rate will gamma report?', unit: '%', tolerance: 5, format: v => fmt.fix(v, 1) }, () => 100 * qa.gammaRun(st.dim, 'output', { dd: 3, dta: 3, thr: 10, local: false }).pass);
        if (gp && gp.el) wb.predictSlot(h('div', { id: 'qa-predict' }, gp.el)); }
      const gammaMission = R => {
        if (st.err === 'none' || !(100 * R.pass < 95)) return;
        let clean; try { clean = qa.gammaRun(st.dim, 'none', opts()).pass; } catch (e) { return; }
        if (!(100 * clean >= 95)) return;
        let all = true; try { for (const e of ['shift', 'output', 'leaf']) if (!(100 * qa.gammaRun(st.dim, e, opts()).pass < 95)) all = false; } catch (e) { all = false; }
        W3.step('qa-gamma', 2);
        W3.done('qa-gamma', { stars: all ? 3 : st.dd >= 2 ? 2 : 1, value: 100 * R.pass, unit: '% pass', note: 'The ' + GERR[st.err][0].toLowerCase() + ' fails at ' + st.dd + '% / ' + st.dta + ' mm while the clean field passes at ' + (100 * clean).toFixed(1) + '%' });
      };
      const put = k => v => { st[k] = v; st.table = null; save({ gamma: { dim: st.dim, err: st.err, dd: st.dd, dta: st.dta, thr: st.thr, local: st.local } }); P.draw(); const R = st.last; if (R && isFinite(R.pass)) say('Gamma ' + st.dd + ' per cent, ' + st.dta + ' mm: pass rate ' + (100 * R.pass).toFixed(1) + ' per cent'); return false; };
      P.group('Delivered dose', [P.seg({ id: 'qa-g-err', label: 'Error in the delivered dose', items: Object.keys(GERR).map(k => [k, GERR[k][0]]), get: () => st.err, set: put('err') })]);
      P.group('Criteria', [P.num({ id: 'qa-g-dd', label: 'Dose criterion', step: 0.5, min: 0.5, max: 10, unit: '%', get: () => st.dd, set: put('dd') }), P.num({ id: 'qa-g-dta', label: 'Distance criterion', step: 0.5, min: 0.5, max: 10, unit: 'mm', get: () => st.dta, set: put('dta') }),
        P.num({ id: 'qa-g-thr', label: 'Low-dose threshold', step: 5, min: 0, max: 80, unit: '%', get: () => st.thr, set: put('thr') }),
        P.seg({ id: 'qa-g-norm', label: 'Dose difference as a share of', items: [['global', 'the maximum (global)'], ['local', 'the local dose']], get: () => (st.local ? 'local' : 'global'), set: v => put('local')(v === 'local') })]);
      let paint;
      if (dim === '2d') {
        const map = P.image({ id: 'qa-g-map', label: 'Gamma map', describe: () => 'Gamma map: ' + (100 * st.last.pass).toFixed(1) + ' per cent of the points pass.' }), ev = P.image({ id: 'qa-g-ev', label: 'Evaluated dose', describe: () => 'Evaluated (measured) dose, 120 mm by 100 mm.' }), ref = P.image({ id: 'qa-g-ref', label: 'Reference dose', describe: () => 'Reference (planned) dose, 120 mm by 100 mm.' });
        P.panes([['map', 'Gamma', map], ['ev', 'Evaluated', ev, null, 'Eval.'], ['ref', 'Reference', ref, null, 'Ref.']], { layout: 'two' });
        const dose = { min: 0, max: 105, ticks: [0, 50, 100], label: '%' };
        paint = R => { map.set({ img: { w: R.w, h: R.h, px: R.px, data: R.gamma }, map: gcol, bar: qa.gammaBar }); ev.set({ img: R.ev, lo: 0, hi: 105, bar: dose }); ref.set({ img: R.ref, lo: 0, hi: 105, bar: dose }); };
      } else {
        const c1 = P.chart('qa-g-chart', 'Reference and evaluated dose profiles'), c2 = P.chart('qa-g-gchart', 'Gamma along the profile');
        P.panes([['gamma', 'Gamma', c2], ['dose', 'Dose', c1]]); P.trace(c1);
        paint = R => {
          const x = { label: 'position, mm', name: 'position', unit: 'mm', min: R.x[0], max: R.x[R.x.length - 1] };
          c1.set({ x: x, y: { label: 'dose, % of reference maximum', unit: '%', min: 0 }, series: [{ name: 'Reference', color: '--ss1', pts: R.x.map((q, i) => [q, R.ref[i]]) }, { name: 'Evaluated', color: '--ss4', pts: R.x.map((q, i) => [q, R.ev[i]]), dash: [5, 3] }], legendAlways: true });
          c2.set({ x: x, y: { label: 'gamma', min: 0, max: 2.1 }, series: [{ name: 'Gamma', color: '--ss1', pts: R.x.map((q, i) => [q, R.gamma[i]]) }, { name: 'Pass limit', color: '--ss3', pts: [[R.x[0], 1], [R.x[R.x.length - 1], 1]], dash: [2, 3], width: 1.2 }], legendAlways: true, empty: 'No points above the threshold.' });
        };
      }
      const cmp = ui.btn('qa-g-table', 'Compare the criteria', () => P.run('Comparison', () => { st.table = GCRIT.map(c => ['shift', 'output', 'leaf'].map(e => qa.gammaRun(st.dim, e, { dd: c[0], dta: c[1], local: c[2], thr: 10 }).pass)); }, () => 'Criteria compared. ' + compared(st) + '. The table below has all five sets of criteria.'), 'primary', 'small');
      // the way from the sentence under the picture to the whole table, which stands below the first view
      const seeAll = ui.btn('qa-g-see', 'See the whole table', () => { const n = BL.$('qa-g-loose'); if (!n) return; n.setAttribute('tabindex', '-1'); try { n.scrollIntoView({ block: 'center', behavior: KIT.reduced && KIT.reduced() ? 'auto' : 'smooth' }); n.focus({ preventScroll: true }); } catch (e) { /* a convenience */ } }, 'quiet', 'small');
      P.own(cmp);
      return () => {
        const R = st.last = qa.gammaRun(st.dim, st.err, opts()), tolG = qa.tol('gamma-pass'), actG = qa.tol('gamma-action'), p = 100 * R.pass;
        if (st.err === 'output') W3.step('qa-gamma', 0);
        if (st.err !== 'none' && (st.dd < 3 || st.dta < 3 || st.local)) W3.step('qa-gamma', 1);       // the trainee tightened a criterion from the start values (3 % / 3 mm, global)
        gammaMission(R); paint(R);
        cmp.setLabel(st.table ? 'Recalculate the comparison' : 'Compare the criteria');
        const kind = p >= tolG ? 'good' : p >= actG ? 'warn' : 'bad', truth = st.err === 'none' ? 'No error was put in.' : 'The delivered dose really does contain this error: ' + GERR[st.err][0].toLowerCase() + '.';
        P.state(st.table ? compared(st) : st.dd + '% / ' + st.dta + ' mm, ' + (st.local ? 'local' : 'global') + ', threshold ' + st.thr + '%', kind, kind === 'good' ? 'Passes at ' + tolG + '%' : kind === 'warn' ? 'Investigate' : 'Below ' + actG + '%');
        P.tiles([{ id: 'qa-g-out', label: 'Pass rate (gamma ≤ 1)', value: isFinite(R.pass) ? p.toFixed(1) : null, unit: '%', sub: 'pass level ' + tolG + '%', state: kind, stateLabel: kind === 'good' ? 'Passes' : kind === 'warn' ? 'Investigate' : 'Fails' }, { id: 'qa-g-t-n', label: 'Points compared', value: String(R.n), sub: 'above the ' + st.thr + '% threshold' }, { id: 'qa-g-t-mean', label: 'Mean gamma', value: isFinite(R.mean) ? R.mean.toFixed(2) : null, sub: 'over those points' }, { id: 'qa-g-t-max', label: 'Largest gamma', value: R.max >= 2 ? '≥ 2' : R.max.toFixed(2), sub: 'the search stops at 2' }]);
        wb.words(st.table ? h('span', null, truth + ' ', seeAll) : truth);
        P.panels([KIT.panel('Against the pass level', [h('div', { class: 'qa-verdict', id: 'qa-g-verdict' }, kind === 'good' ? ui.chip('good', 'passes at ' + tolG + '%') : kind === 'warn' ? ui.chip('warn', 'between ' + actG + '% and ' + tolG + '%: investigate') : ui.chip('bad', 'below ' + actG + '%')),
            dim === '2d' ? ui.note('Gamma map: blue passes, orange to red fails, dark is below the threshold.') : null], { id: 'qa-g-result' }),
          KIT.panel('How loose criteria hide a real error', [h('p', { class: 'small muted', text: 'The same three errors, judged with five sets of criteria at a 10% threshold. Every one of them is a real error that a physicist would want to know about.' }),
            st.table ? ui.table(['Criteria', ['3 mm shift'], ['3% output'], ['One leaf out 2 mm']], GCRIT.map((c, i) => [c[0] + '% / ' + c[1] + ' mm ' + (c[2] ? 'local' : 'global')].concat(st.table[i].map(q => (100 * q).toFixed(1) + '%'))), 'qa-g-compare', 'Pass rates of five sets of criteria') : ui.note('Press Compare the criteria to fill the table.')], { id: 'qa-g-loose' })]);
      };
    } });
  qa.test(Object.assign(gammaTest('2d'), { arg: 'gamma', tab: 'gamma', kind: '2d', name: 'A field', group: 'Gamma', title: 'Gamma analysis playground', short: 'Gamma, a field', stage: 'Gamma' }));
  qa.test(Object.assign(gammaTest('1d'), { arg: 'gammaline', tab: 'gamma', kind: '1d', name: 'A profile', group: 'Gamma', title: 'Gamma along a profile', short: 'Gamma, a profile', stage: 'Gamma' }));

  // ---------- topic: tolerances ----------
  // Nothing is measured here, so there is no picture: the table is the page, on the stage's own surface.
  qa.test({ arg: 'tolerances', tab: 'tol', kind: '', name: 'Tolerances', group: 'Tolerances', title: 'The tolerances used here, and their sources', short: 'Tolerances', surface: true,
    more: 'The reports', limits: 'A value marked as a teaching value was chosen for this program so that the exercise works, and is not a recommendation. A clinic sets its own tolerances from the current reports, its equipment and its techniques.',
    about: () => { const refs = Object.keys(qa.CITES || {}).map(k => h('li', { text: qa.CITES[k] })); return refs.length ? h('ul', { class: 'prose small' }, refs) : null; },
    build(P) {
      const list = Object.keys(qa.TOL).map(k => qa.TOL[k]).sort((a, b) => (a.group || '').localeCompare(b.group || '') || a.test.localeCompare(b.test));
      const areas = ['All'].concat(Array.from(new Set(list.map(t => t.group || '')))), st = { area: 'All' };
      const hold = P.sheet(h('div', { id: 'qa-tol-hold' }));
      P.group('Area', [P.select({ id: 'qa-tol-area', label: 'Show the tolerances of', items: areas.map(a => [a, a === 'All' ? 'every area' : a]), get: () => st.area, set: v => { st.area = v; } })]);
      return () => {
        const rows = list.filter(t => st.area === 'All' || (t.group || '') === st.area);
        BL.clear(hold); hold.appendChild(ui.table(['Area', 'Test', ['Value used here'], 'Source', 'Note'], rows.map(t => [t.group || '', t.test, t.text || (t.v + ' ' + (t.unit || '')), qa.SOURCES[t.src] || t.src, t.note || '']), 'qa-tol-table', 'Tolerances used by the simulators'));
        P.state(rows.length + ' tolerances');
        P.wb.words('Every pass or fail on these pages comes from this table. A value marked with a report was read from that report; the text beside it says where.');
      };
    } });

  // ---------- the page ----------
  const TABS = [['iso', 'Isocentre'], ['mlc', 'MLC'], ['beam', 'Beam'], ['mech', 'Mechanical'], ['img', 'Imaging'], ['gamma', 'Gamma'], ['day', 'QA day'], ['own', 'My data'], ['tol', 'Tolerances']];
  const MISSIONS = [
    { id: 'qa-wl-mark', section: 'qa', title: 'Click the ball to 0.5 mm', level: 1, preset: 'wl',
      goal: 'Acquire a Winston-Lutz image and click on the centre of the ball shadow yourself. Your mark must land within 0.5 mm of where the analysis puts it.',
      steps: ['Acquire an image', 'Mark the centre of the ball shadow', 'Land within 0.5 mm of the tool\u2019s ball centre'], hint: 'A pixel is 0.25 mm: aim for the middle of the dark disc.',
      learn: 'Winston-Lutz analysis finds the ball and the field centre to a fraction of a pixel by fitting, which is why it can see a sub-millimetre error that your eye cannot.',
      stars: ['Within 0.5 mm', 'Within 0.3 mm', 'Within 0.15 mm'] },
    { id: 'qa-wl-fix', section: 'qa', title: 'Bring the isocentre inside 1 mm', level: 3, preset: 'wl',
      goal: 'Take the standard set of ten images on a faulty machine, read what is wrong from the analysis, set those faults to zero in the fault panel, and take the set again. The isocentre radius and the largest miss must both fall under tolerance.',
      steps: ['Acquire the standard set of 10', 'Enter the offsets the analysis found in the fault panel', 'Acquire again so the radius and the largest miss fall under tolerance'], hint: 'The couch correction line tells you how far the ball is from the isocentre.',
      learn: 'The ball offset, the collimator offset and the couch-axis offset are separate faults and each moves the images in a different pattern with the angles. A full set separates them; a single image cannot.',
      stars: ['Under 1 mm', 'Under 0.5 mm', 'Under 0.25 mm'] },
    { id: 'qa-gamma', section: 'qa', title: 'Catch the error loose criteria miss', level: 2, preset: 'gamma',
      goal: 'Choose gamma criteria so that a real 3 per cent output error fails (pass rate under 95 per cent) while the same field with no error still passes.',
      steps: ['Choose the 3% output error', 'Tighten the dose or distance criterion', 'Check that the clean field still passes'], hint: 'Try 2 % and 2 mm, or use local normalisation.',
      learn: 'At 3 % / 3 mm a uniform 3 per cent dose error can go unnoticed. Tighter criteria catch it, at the price of more false failures: the criteria have to be chosen for the errors you must not miss.',
      stars: ['Output error caught, clean field passes', 'Caught with a dose criterion of 2 % or more', 'The shift and the leaf error are caught too'] },
  ];
  W3.missions(MISSIONS); BL.qa.missions = MISSIONS;
  // Starting a mission puts the page back to its own set-up (the isocentre machine, its fault panel, the gamma criteria and the tab), whatever
  // the last visit left: a fault or a criterion set before Start is not the trainee's work. The view is entered again right after this event.
  if (BL.missions && BL.missions.on) BL.missions.on(ev => {
    if (!ev || ev.type !== 'start' || MISSIONS.every(m => m.id !== ev.id)) return;
    try { const sv = store(); for (const k of ['isoKind', 'wlSeed', 'wlCfg', 'starSeed', 'gamma', 'gammaKind', 'tab']) delete sv[k]; BL.store.set('qa', sv); } catch (e) { /* no storage: the page opens at its defaults anyway */ }
    qa.iso = null; qa.gam = null;
  });
  // The set-ups in the order of the topics (part 2 adds its tests, then calls this again). qa.presets: set-up -> [topic, test].
  qa.presets = {};
  qa.register = function () {
    const at = t => TABS.findIndex(x => x[0] === t.tab), list = TESTS.slice().sort((a, b) => at(a) - at(b));
    for (const t of list) qa.presets[t.arg] = [t.tab, t.kind];
    BL.PRESETS.qa = (BL.PRESETS.qa || []).filter(p => !qa.presets[p.id]);
    BL.addPresets('qa', list.map(t => ({ id: t.arg, title: t.title, group: t.group, short: t.short })).concat(TESTS.some(t => t.tab === 'own') ? [{ id: 'own', title: 'Your own data: images, tables and dose planes', group: 'My data', hidden: true }] : []));
  };
  BL.addSection('beamlab', 'qa', 'Machine QA', 60);
  qa.register();
  // which test an address opens: a set-up; a topic by its tab name (the test last open there); nothing: the test last open
  const testFor = arg => {
    const sv = store(), inTab = tab => { const L = TESTS.filter(t => t.tab === tab), K = KINDS[tab]; return L.find(t => K && t.kind === sv[K.key]) || L[0] || null; };
    if (arg === 'own') return inTab('own');
    return TESTS.find(t => t.arg === arg) || (TABS.some(t => t[0] === arg) ? inTab(arg) : null);
  };
  let here = null;
  function show(root, t) {
    if (here) { here.destroy(); here = null; }
    BL.clear(root);
    const K = KINDS[t.tab]; save(K ? { tab: t.tab, [K.key]: t.kind } : { tab: t.tab });
    const P = here = bench(root, t);
    P.root = root;
    P.wb.setup(t.arg, () => { if (t.fresh) t.fresh(); });
    const body = P.wb.root.querySelector('.wb-body');
    if (body && !body.id) body.id = 'qa-tab-panel';
    P.wb.topics(KIT.tabs({ id: 'qa-tab', items: TABS.filter(x => TESTS.some(y => y.tab === x[0])), value: t.tab, label: 'Machine QA tests', panel: body || undefined, onChange: v => qa.go((testFor(v) || t).arg, 'qa-tab-' + v) }));
    const hint = P.wb.hint(t.hint ? 'Try this: ' + t.hint : null); if (hint) hint.id = 'qa-try';
    P.paint = t.build(P);
    P.draw();
    return P;
  }
  // another test, in place: its own bench and its own address; no new page in the history, and what was measured stays
  qa.go = function (arg, focusId) {
    const t = TESTS.find(x => x.arg === arg), root = here && here.root; if (!t || !root) return;
    const a = document.activeElement, mine = !!(a && a !== document.body && root.contains(a));
    try { if (KIT.pageChanged) KIT.pageChanged(); } catch (e) { /* a convenience */ }
    show(root, t);
    try { BL.link('qa-' + t.arg, t.title); } catch (e) { /* the address is a convenience */ }
    if (mine && focusId) { const n = BL.$(focusId); if (n) { try { n.focus({ preventScroll: true }); } catch (e) { /* not essential */ } } }
  };
  BL.views.qa = {
    enter(root, arg) {
      const t = testFor(arg) || (arg ? null : testFor(store().tab)) || TESTS[0];
      show(root, t);
      if (arg && !testFor(arg)) BL.unknownArg('qa', arg);
    },
    leave() { if (here) { here.destroy(); here = null; } },
  };

  // Tolerances for the tabs in this file. Sources are filled in below; see the Tolerances tab.
  qa.CITES = {
    mppg8b: 'Krauss R F, Balik S, Cirino E T, et al. (2023). AAPM Medical Physics Practice Guideline 8.b: linear accelerator performance tests. Journal of Applied Clinical Medical Physics 24(11), e14160. Tables 4 to 8 read on 1 December 2026.',
  };
  qa.addTol([
    { id: 'iso-radius', group: 'Isocentre', test: 'Radiation isocentre with gantry, collimator and couch rotation', v: 1, unit: 'mm', text: '1 mm radius', src: 'mppg8b', note: 'Tests M11 and MLC4: 2 mm diameter (annual). For stereotactic work MPPG 9.b (2025) asks for less: 1.0 mm for SRS and 1.5 mm for SBRT.' },
    { id: 'star-radius', group: 'Isocentre', test: 'Star shot: radius of the smallest circle', v: 1, unit: 'mm', text: '1 mm radius', src: 'mppg8b', note: 'The same 2 mm diameter (tests M11 and MLC4), applied to one rotation at a time.' },
    { id: 'mlc-position', group: 'MLC', test: 'Leaf position accuracy (picket fence)', v: 0.5, unit: 'mm', src: 'mppg8b', note: 'Test MLC2, weekly: 0.5 mm.' },
    { id: 'mlc-speed', group: 'MLC', test: 'Loss of leaf speed', v: 0.5, unit: 'cm/s', src: 'teach', note: 'A loss of 0.5 cm/s from the commissioned speed is used to flag a leaf.' },
    { id: 'dlg-change', group: 'MLC', test: 'Dosimetric leaf gap against the planning system', v: 0.2, unit: 'mm', src: 'teach', note: 'Chosen so that the dose change in a typical sliding-window field stays near 2%.' },
    { id: 'gamma-pass', group: 'Gamma', test: 'Gamma pass rate: pass', v: 95, unit: '%', src: 'teach', note: 'A commonly used pass level; set your own in the playground.' },
    { id: 'gamma-action', group: 'Gamma', test: 'Gamma pass rate: below this, do not treat without investigation', v: 90, unit: '%', src: 'teach', note: 'A commonly used action level.' },
  ]);
})();
