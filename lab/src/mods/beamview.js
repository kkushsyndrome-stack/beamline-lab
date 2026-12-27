/* Beamline Lab beam models: every beam model the program uses, on one page. Pick a model, see what published data it
 * is matched to, draw its depth doses, profiles, TPR, output factors and an isodose picture, read the usual numbers off
 * each curve, and lay your own measured curve over it. Imported data is handled inside this page only: there is no
 * network call anywhere in this file.
 *
 * BL.curves   pure functions on curves. A curve is an array of [x, y] with x ascending (C.clean makes one), x in cm.
 *             clean, interp, dmax, depthAt, rp, fieldWidth, inflection, penumbra, flatness, symmetry, unflatness,
 *             depthStats, profileStats, normalise, compare, gamma1d, parseTable, prepare, tsv
 * BL.beamview what the tests reach for: sampling of the models (pdd, tpr, profile, output, isoGrid, contour), the
 *             session's imported curves, and the live state of the open page.
 */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt;

  // missions, predictions and the first-screen hint. Every call is guarded, so the page works without the framework.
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
      p.reset = function () { const held = p.el.contains(document.activeElement); shown = false; try { if (reset0) reset0.apply(p, arguments); } catch (e) { /* nothing to put back */ } if (held && o.id) focus($in('-input')); };
      const $in = q => p.el.querySelector('#' + (o.id || '') + q), focus = el => { try { if (el) el.focus({ preventScroll: true }); } catch (e) { /* focus is a nicety */ } };
      const go = typed => setTimeout(() => {
        let g = null; try { g = W3.num(p.value()); } catch (e) { g = null; }
        if (g === null) { shown = false; return; }           // "Change" opened the box again: the next guess is revealed too
        if (shown) return;
        let a = NaN; try { a = actualFn(); } catch (e) { a = NaN; }
        if (!isFinite(a)) return;
        try { p.reveal(a); shown = true; } catch (e) { return; }
        if (typed && o.id) focus($in('-lock'));              // the box is switched off now: the focus moves on to "Change"
        if (onReveal) { try { onReveal(g, a); } catch (e) { /* a mission never breaks a page */ } }
      }, 0);
      p.el.addEventListener('click', () => go(false)); p.el.addEventListener('keydown', ev => { if (ev.key === 'Enter') go(!!ev.target && ev.target.id === (o.id || '') + '-input'); });
      return p;
    },
    celebrate(el, k) { try { if (el && BL.ui && BL.ui.celebrate) BL.ui.celebrate(el, k || 'small'); } catch (e) { /* ignore */ } },
    num(v) { return typeof v === 'number' && isFinite(v) ? v : null; },
    stars(n) { return Math.max(1, Math.min(3, n)); },
    // one short line above the picture: what to do now
    // one quiet line (the workbench's own hint line; a page of tabs has none, so the line goes under its tabs)
    hint(wb, id, text) { try { if (wb && typeof wb.hint === 'function') { const q = wb.hint('Try this: ' + text); if (q) { if (id) q.id = id; return q; } } } catch (e) { /* fall back to the plain line */ } return W3.hintLine(wb, id, text); },
    hintLine(wb, id, text) { try { const p = BL.ui.hint('Try this: ' + text, { id: id }); wb.stageEl.parentNode.insertBefore(p, wb.stageEl.nextSibling); return p; } catch (e) { return null; } },
  };

  // ====================================================================================================================
  // BL.curves
  // ====================================================================================================================
  const C = BL.curves = {};

  // Finite points in ascending x; points that share an x are averaged. Every function below expects this form.
  C.clean = function (pts) {
    const a = [];
    for (const p of pts || []) if (p && isFinite(p[0]) && isFinite(p[1]) && p[0] !== null && p[1] !== null) a.push([+p[0], +p[1]]);
    a.sort((p, q) => p[0] - q[0]);
    const out = [];
    for (let i = 0; i < a.length;) { let j = i, s = 0; while (j < a.length && a[j][0] === a[i][0]) s += a[j++][1]; out.push([a[i][0], s / (j - i)]); i = j; }
    return out;
  };

  // Straight-line interpolation. Outside the curve the answer is NaN: nothing is extrapolated.
  C.interp = function (pts, x) {
    const n = pts ? pts.length : 0;
    if (!n || !(x >= pts[0][0]) || !(x <= pts[n - 1][0])) return NaN;
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (pts[mid][0] <= x) lo = mid; else hi = mid; }
    const a = pts[lo], b = pts[hi];
    return b[0] === a[0] ? a[1] : a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]);
  };

  // The maximum: v is the largest sample, x its position refined with a parabola through the three points around it
  // (the middle of the run when the top is flat).
  C.dmax = function (pts) {
    let k = -1, v = -Infinity;
    for (let i = 0; i < (pts ? pts.length : 0); i++) if (pts[i][1] > v) { v = pts[i][1]; k = i; }
    if (k < 0) return { x: NaN, v: NaN, i: -1 };
    let k2 = k;
    while (k2 + 1 < pts.length && pts[k2 + 1][1] >= v - 1e-12 * Math.abs(v)) k2++;
    let x = (pts[k][0] + pts[k2][0]) / 2;
    if (k2 === k && k > 0 && k < pts.length - 1) {
      const x0 = pts[k - 1][0], x1 = pts[k][0], x2 = pts[k + 1][0], s01 = (v - pts[k - 1][1]) / (x1 - x0), a = ((pts[k + 1][1] - v) / (x2 - x1) - s01) / (x2 - x0);
      if (a < 0) { const xv = (x0 + x1) / 2 - s01 / (2 * a); if (xv > x0 && xv < x2) x = xv; }
    }
    return { x: x, v: v, i: k };
  };

  // The depth beyond the maximum where the curve first falls to `level`, a fraction of the maximum (0.5 gives R50).
  // { before: true } looks on the surface side of the maximum; { abs: true } takes level in the curve's own units.
  C.depthAt = function (pts, level, o) {
    o = o || {};
    const pk = C.dmax(pts);
    if (pk.i < 0) return NaN;
    const t = o.abs ? level : level * pk.v;
    if (o.before) {
      for (let i = pk.i; i > 0; i--) { const a = pts[i - 1], b = pts[i]; if (a[1] <= t && b[1] >= t) return b[1] === a[1] ? b[0] : a[0] + (t - a[1]) * (b[0] - a[0]) / (b[1] - a[1]); }
      return NaN;
    }
    for (let i = pk.i; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1]; if (a[1] >= t && b[1] <= t) return a[1] === b[1] ? a[0] : a[0] + (a[1] - t) * (b[0] - a[0]) / (a[1] - b[1]); }
    return NaN;
  };

  // Least-squares straight line through the points with lo <= x <= hi: { m, c, n } or null.
  function lineFit(pts, lo, hi) {
    let n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (const p of pts) if (p[0] >= lo && p[0] <= hi) { n++; sx += p[0]; sy += p[1]; sxx += p[0] * p[0]; sxy += p[0] * p[1]; }
    if (n === 1) return { m: 0, c: sy, n: 1 };
    const den = n * sxx - sx * sx;
    if (n < 2 || !(den > 0)) return null;
    const m = (n * sxy - sx * sy) / den;
    return { m: m, c: (sy - m * sx) / n, n: n };
  }

  // Practical range of an electron depth dose: the tangent through the steepest part of the fall-off, carried down to
  // the bremsstrahlung tail. The tangent is a straight-line fit over a short window (4% of R50 either side, at least
  // three points); the tail is a straight-line fit to the points deeper than 1.1 times the depth where the tangent
  // reaches zero, and is taken as zero when the curve stops before it.
  C.rp = function (pts) {
    const pk = C.dmax(pts), r50 = C.depthAt(pts, 0.5);
    if (!(pk.v > 0) || !isFinite(r50)) return NaN;
    let best = null;
    for (let i = pk.i + 1; i < pts.length - 1; i++) {
      const y = pts[i][1];
      if (y > 0.8 * pk.v || y < 0.2 * pk.v) continue;
      const hw = Math.max(1.01 * Math.max(pts[i][0] - pts[i - 1][0], pts[i + 1][0] - pts[i][0]), 0.04 * r50), f = lineFit(pts, pts[i][0] - hw, pts[i][0] + hw);
      if (f && f.n > 1 && (!best || f.m < best.m)) best = f;
    }
    if (!best) {                                         // very coarse data: the two points either side of R50
      for (let i = pk.i; i < pts.length - 1; i++) if (pts[i][1] >= 0.5 * pk.v && pts[i + 1][1] <= 0.5 * pk.v && pts[i + 1][1] < pts[i][1]) { const m = (pts[i + 1][1] - pts[i][1]) / (pts[i + 1][0] - pts[i][0]); best = { m: m, c: pts[i][1] - m * pts[i][0] }; break; }
    }
    if (!best || !(best.m < 0)) return NaN;
    const r0 = -best.c / best.m, tail = lineFit(pts, 1.1 * r0, Infinity);
    if (!tail) return r0;
    const x = (tail.c - best.c) / (best.m - tail.m);
    return x > r50 && x <= r0 + 1e-9 ? x : r0;
  };

  // Walking from x0 in the direction dir (+1 or -1): the first place the curve crosses the value t.
  function crossFrom(pts, x0, t, dir) {
    const y0 = C.interp(pts, x0);
    if (!isFinite(y0) || !isFinite(t)) return NaN;
    if (y0 === t) return x0;
    const above = y0 > t;
    let px = x0, py = y0;
    for (let k = 0; k < pts.length; k++) {
      const p = dir > 0 ? pts[k] : pts[pts.length - 1 - k];
      if (dir > 0 ? p[0] <= x0 : p[0] >= x0) continue;
      if ((p[1] > t) !== above || p[1] === t) return px + (t - py) * (p[0] - px) / (p[1] - py);
      px = p[0]; py = p[1];
    }
    return NaN;
  }
  // The axis of a profile: o.centre, else x = 0 when the scan includes it, else the middle of the scan.
  function centreOf(pts, o) {
    if (o && isFinite(o.centre)) return o.centre;
    const a = pts[0][0], b = pts[pts.length - 1][0];
    return a <= 0 && b >= 0 ? 0 : (a + b) / 2;
  }
  function refOf(pts, o, c) { return o && isFinite(o.ref) ? o.ref : o && o.norm === 'max' ? C.dmax(pts).v : C.interp(pts, c); }
  const NOEDGE = { left: NaN, right: NaN, width: NaN, centre: NaN, ref: NaN };

  // Where a profile crosses `level` (a fraction of the dose on the axis; 0.5 by default) on each side of the axis.
  // { norm: 'max' } measures from the maximum instead; { ref: value } gives the 100% value directly.
  C.fieldWidth = function (pts, level, o) {
    if (!pts || pts.length < 2) return NOEDGE;
    const c = centreOf(pts, o), ref = refOf(pts, o, c), t = (level === undefined ? 0.5 : level) * ref;
    const left = crossFrom(pts, c, t, -1), right = crossFrom(pts, c, t, 1);
    return { left: left, right: right, width: right - left, centre: (left + right) / 2, ref: ref };
  };

  // The steepest point of each field edge (the inflection point), from the gradient between neighbouring points
  // averaged over o.smooth cm either side (0.1 cm unless given) and refined with a parabola. dl and dr are the values there.
  C.inflection = function (pts, o) {
    if (!pts || pts.length < 4) return { left: NaN, right: NaN, width: NaN, centre: NaN, dl: NaN, dr: NaN };
    const c = centreOf(pts, o), hw = o && isFinite(o.smooth) ? o.smooth : 0.1, g = [];
    for (let i = 0; i < pts.length - 1; i++) { const dx = pts[i + 1][0] - pts[i][0]; if (dx > 0) g.push([(pts[i][0] + pts[i + 1][0]) / 2, (pts[i + 1][1] - pts[i][1]) / dx]); }
    const s = [];
    for (let i = 0, a = 0, b = 0; i < g.length; i++) {
      while (g[a][0] < g[i][0] - hw - 1e-9) a++;
      while (b + 1 < g.length && g[b + 1][0] <= g[i][0] + hw + 1e-9) b++;
      let sum = 0; for (let k = a; k <= b; k++) sum += g[k][1];
      s.push([g[i][0], sum / (b - a + 1)]);
    }
    const side = dir => {
      let k = -1, bv = 0;
      for (let i = 0; i < s.length; i++) { if (dir > 0 ? s[i][0] <= c : s[i][0] >= c) continue; const v = -dir * s[i][1]; if (v > bv) { bv = v; k = i; } }
      if (k < 0) return NaN;
      if (k > 0 && k < s.length - 1) {
        const x0 = s[k - 1][0], x1 = s[k][0], x2 = s[k + 1][0], y0 = -dir * s[k - 1][1], y2 = -dir * s[k + 1][1], s01 = (bv - y0) / (x1 - x0), a = ((y2 - bv) / (x2 - x1) - s01) / (x2 - x0);
        if (a < 0) { const xv = (x0 + x1) / 2 - s01 / (2 * a); if (xv > x0 && xv < x2) return xv; }
      }
      return s[k][0];
    };
    const left = side(-1), right = side(1);
    return { left: left, right: right, width: right - left, centre: (left + right) / 2, dl: C.interp(pts, left), dr: C.interp(pts, right) };
  };

  // Penumbra on each side: the distance between the `hi` and `lo` levels (0.8 and 0.2 unless given), as fractions of
  // the dose on the axis. { edges } starts the search from other field edges, { refL, refR } set the 100% value per side.
  C.penumbra = function (pts, lo, hi, o) {
    o = o || {};
    if (!pts || pts.length < 2) return { left: NaN, right: NaN, mean: NaN };
    lo = lo === undefined ? 0.2 : lo; hi = hi === undefined ? 0.8 : hi;
    const c = centreOf(pts, o), ref = refOf(pts, o, c), e = o.edges || C.fieldWidth(pts, 0.5, o);
    const side = (edge, dir, r) => Math.abs(crossFrom(pts, edge, lo * r, dir) - crossFrom(pts, edge, hi * r, -dir));
    const left = side(e.left, -1, isFinite(o.refL) ? o.refL : ref), right = side(e.right, 1, isFinite(o.refR) ? o.refR : ref);
    return { left: left, right: right, mean: (left + right) / 2 };
  };

  // Flatness: 100 (Dmax - Dmin) / (Dmax + Dmin) inside the central part of the field (80% of the width at half height
  // unless o.central says otherwise; { from, to } gives the region directly).
  C.flatness = function (pts, o) {
    o = o || {};
    let a = o.from, b = o.to;
    if (!isFinite(a) || !isFinite(b)) { const w = o.edges || C.fieldWidth(pts, 0.5, o), f = o.central === undefined ? 0.8 : o.central; a = w.centre - f * w.width / 2; b = w.centre + f * w.width / 2; }
    if (!(b > a)) return { value: NaN, max: NaN, min: NaN, from: a, to: b };
    let mx = -Infinity, mn = Infinity;
    const see = v => { if (v > mx) mx = v; if (v < mn) mn = v; };
    see(C.interp(pts, a)); see(C.interp(pts, b));
    for (const p of pts) if (p[0] > a && p[0] < b) see(p[1]);
    return { value: 100 * (mx - mn) / (mx + mn), max: mx, min: mn, from: a, to: b };
  };

  // Symmetry: the largest difference between points at equal distances either side of the axis, inside the central
  // 80% of the field width, as a percentage of the dose on the axis. { about: 'centre' } mirrors about the middle of
  // the field instead of the axis.
  C.symmetry = function (pts, o) {
    o = o || {};
    if (!pts || pts.length < 2) return { value: NaN, at: NaN };
    const w = o.edges || C.fieldWidth(pts, 0.5, o), f = o.central === undefined ? 0.8 : o.central;
    const c = o.about === 'centre' ? w.centre : centreOf(pts, o), half = f * w.width / 2, dc = C.interp(pts, c);
    if (!(half > 0) || !(dc > 0)) return { value: NaN, at: NaN };
    let worst = 0, at = 0;
    const look = t => { const a = C.interp(pts, c + t), b = C.interp(pts, c - t), d = Math.abs(a - b); if (d > worst) { worst = d; at = Math.abs(t); } };
    look(half);
    for (const p of pts) if (Math.abs(p[0] - c) < half) look(p[0] - c);
    return { value: 100 * worst / dc, at: at };
  };

  // Unflatness of a beam without a flattening filter: the dose on the axis divided by the dose at 80% of the
  // half-width (the mean of the two sides).
  C.unflatness = function (pts, o) {
    o = o || {};
    if (!pts || pts.length < 2) return NaN;
    const w = o.edges || C.fieldWidth(pts, 0.5, o), f = o.central === undefined ? 0.8 : o.central, c = centreOf(pts, o);
    return C.interp(pts, c) / (0.5 * (C.interp(pts, w.centre - f * w.width / 2) + C.interp(pts, w.centre + f * w.width / 2)));
  };

  // The numbers usually read off a depth-dose curve. Percentages are of the curve's own maximum.
  C.depthStats = function (pts) {
    const pk = C.dmax(pts), pc = d => 100 * C.interp(pts, d) / pk.v, r = C.interp(pts, 20) / C.interp(pts, 10);
    return { dmax: pk.x, max: pk.v, surface: pts && pts.length && pts[0][0] <= 0.051 ? 100 * pts[0][1] / pk.v : NaN, d5: pc(5), d10: pc(10), d20: pc(20), ratio: r, tpr2010: 1.2661 * r - 0.0595,
      r90: C.depthAt(pts, 0.9), r80: C.depthAt(pts, 0.8), r50: C.depthAt(pts, 0.5), rp: C.rp(pts) };
  };

  // The numbers usually read off a profile. Widths and penumbrae in the units of x.
  C.profileStats = function (pts, o) {
    const w = C.fieldWidth(pts, 0.5, o), pen = C.penumbra(pts, 0.2, 0.8, Object.assign({}, o, { edges: w })), ip = C.inflection(pts, o);
    const ipPen = C.penumbra(pts, 0.2, 0.8, Object.assign({}, o, { edges: ip, refL: 2 * ip.dl, refR: 2 * ip.dr }));
    return { width: w.width, centre: w.centre, left: w.left, right: w.right, penL: pen.left, penR: pen.right,
      flat: C.flatness(pts, Object.assign({}, o, { edges: w })).value, sym: C.symmetry(pts, Object.assign({}, o, { edges: w })).value,
      unflat: C.unflatness(pts, Object.assign({}, o, { edges: ip })), ipWidth: ip.width, ipL: ip.left, ipR: ip.right, ipPenL: ipPen.left, ipPenR: ipPen.right };
  };

  // mode 'max': 100 at the maximum; 'at': 100 at the position `at`; anything else: unchanged.
  C.normalise = function (pts, mode, at) {
    const k = mode === 'max' ? 100 / C.dmax(pts).v : mode === 'at' ? 100 / C.interp(pts, at) : 1;
    return isFinite(k) && k > 0 ? pts.map(p => [p[0], p[1] * k]) : pts.map(p => [p[0], mode === 'max' || mode === 'at' ? NaN : p[1]]);
  };

  // a minus b at the positions of a that b covers: the difference curve, the difference of largest size (signed), where
  // it is, and the root mean square.
  C.compare = function (a, b) {
    const pts = []; let max = 0, at = NaN, ss = 0;
    for (const p of a) { const v = C.interp(b, p[0]); if (!isFinite(v)) continue; const d = p[1] - v; pts.push([p[0], d]); ss += d * d; if (Math.abs(d) >= Math.abs(max)) { max = d; at = p[0]; } }
    return { pts: pts, n: pts.length, max: pts.length ? max : NaN, at: at, rms: pts.length ? Math.sqrt(ss / pts.length) : NaN };
  };

  // One-dimensional gamma index. For each point of `ref` (the measurement) the smallest value, over the curve `evl`
  // (the model, taken as straight lines between its points, so the minimum is exact for that curve), of
  //   sqrt((dx / dta)^2 + (dD / dDcrit)^2).
  // o.dd      dose criterion, percent (2)
  // o.dta     distance criterion in the units of x (0.2); 0 turns it into a plain dose-difference test
  // o.local   true: dDcrit is dd percent of the reference value at that point; false: of o.norm, or of the largest reference value
  // o.cut     points below this percentage of the largest reference value are left out (10)
  // Reference points outside the span of evl are left out as well. Returns { n, pass (a fraction), max, mean, pts }.
  C.gamma1d = function (ref, evl, o) {
    o = o || {};
    const dd = (o.dd === undefined ? 2 : o.dd) / 100, dta = o.dta === undefined ? 0.2 : o.dta, cut = (o.cut === undefined ? 10 : o.cut) / 100, out = [];
    let top = -Infinity, n = 0, pass = 0, max = 0, sum = 0;
    for (const p of ref) if (p[1] > top) top = p[1];
    const norm = isFinite(o.norm) ? o.norm : top, m = evl ? evl.length : 0;
    if (m && dd > 0 && dta >= 0) for (const p of ref) {
      if (!(p[1] >= cut * top) || p[0] < evl[0][0] || p[0] > evl[m - 1][0]) continue;
      const crit = dd * (o.local ? Math.abs(p[1]) : norm);
      if (!(crit > 0)) continue;
      let best = Math.pow((C.interp(evl, p[0]) - p[1]) / crit, 2);
      if (dta > 0) for (let j = 0; j < m - 1; j++) {
        const ax = (evl[j][0] - p[0]) / dta, bx = (evl[j + 1][0] - p[0]) / dta;
        if (ax > 0 && ax * ax >= best) break;
        if (bx < 0 && bx * bx >= best) continue;
        const ay = (evl[j][1] - p[1]) / crit, ux = bx - ax, uy = (evl[j + 1][1] - p[1]) / crit - ay, L = ux * ux + uy * uy;
        let t = L > 0 ? -(ax * ux + ay * uy) / L : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const qx = ax + t * ux, qy = ay + t * uy, d2 = qx * qx + qy * qy;
        if (d2 < best) best = d2;
      }
      const g = Math.sqrt(best);
      out.push([p[0], g]); n++; sum += g; if (g > max) max = g; if (g <= 1 + 1e-9) pass++;
    }
    return { n: n, pass: n ? pass / n : NaN, max: n ? max : NaN, mean: n ? sum / n : NaN, pts: out };
  };

  // Reads a table of numbers from pasted text or a text file.
  //   Separators: tab, semicolon, comma or spaces, found from the text. Decimal commas are understood when the
  //   columns are separated by tabs, semicolons or spaces ("1,5;98,2" and "1,5 98,2"); with nothing else to go on a
  //   comma is a column separator ("1.5,98.2"). Blank lines, comment lines (#, %, !, *, //) and any line whose first
  //   two fields are not both numbers (headings, units, file headers) are skipped and counted.
  // o.sep: 'tab' | 'semicolon' | 'comma' | 'space' forces the separator; o.decimal: 'point' | 'comma'; o.maxRows (20000).
  // Returns { rows: [[number, ...], ...], cols, sep, decimal, skipped, lines, unit: 'mm' | 'cm' | null, truncated }.
  const NUM_P = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/, NUM_C = /^[+-]?(?:\d+,?\d*|,\d+)(?:[eE][+-]?\d+)?$/;
  const SPLIT = { tab: /\t/, semicolon: /;/, comma: /,/, space: /\s+/ };
  function fields(line, sep) { const f = line.split(SPLIT[sep]).map(s => s.trim().replace(/^["']|["']$/g, '').trim()); while (f.length && f[f.length - 1] === '') f.pop(); return f; }
  function toNum(s, dec) { return dec === 'comma' ? (NUM_C.test(s) ? parseFloat(s.replace(',', '.')) : NaN) : (NUM_P.test(s) ? parseFloat(s) : NaN); }
  C.parseTable = function (text, o) {
    o = o || {};
    const lines = String(text === null || text === undefined ? '' : text).replace(/^﻿/, '').split(/\r\n|\n|\r/).map(s => s.trim());
    const isNote = s => !s || /^(#|%|!|\*|\/\/)/.test(s), maxRows = o.maxRows || 20000;
    const tries = [['tab', 'point'], ['tab', 'comma'], ['semicolon', 'point'], ['semicolon', 'comma'], ['comma', 'point'], ['space', 'point'], ['space', 'comma']]
      .filter(t => (!o.sep || o.sep === 'auto' || o.sep === t[0]) && (!o.decimal || o.decimal === 'auto' || o.decimal === t[1]));
    let pick = tries[0] || ['space', 'point'], most = -1;
    for (const t of tries) {
      let n = 0;
      for (const s of lines) { if (isNote(s)) continue; const f = fields(s, t[0]); if (f.length >= 2 && isFinite(toNum(f[0], t[1])) && isFinite(toNum(f[1], t[1]))) n++; }
      if (n > most) { most = n; pick = t; }
    }
    const rows = []; let skipped = 0, cols = 0, unit = null, truncated = false, used = 0;
    for (const s of lines) {
      if (!s) continue;
      used++;
      const f = isNote(s) ? [] : fields(s, pick[0]);
      if (f.length >= 2 && isFinite(toNum(f[0], pick[1])) && isFinite(toNum(f[1], pick[1]))) {
        if (rows.length >= maxRows) { truncated = true; continue; }
        const r = f.map(x => toNum(x, pick[1]));
        rows.push(r); if (r.length > cols) cols = r.length;
      } else {
        skipped++;
        if (!rows.length) {                              // a heading above the numbers may name the unit of the first column
          const first = (f.length >= 2 ? f[0] : s), mm = /(^|[^a-z])mm([^a-z]|$)/i, cm = /(^|[^a-z])cm([^a-z]|$)/i;
          if (mm.test(first) !== cm.test(first)) unit = mm.test(first) ? 'mm' : 'cm';
          else if (f.length < 2 && mm.test(s) !== cm.test(s)) unit = mm.test(s) ? 'mm' : 'cm';
        }
      }
    }
    return { rows: rows, cols: cols, sep: pick[0], decimal: pick[1], skipped: skipped, lines: used, unit: unit, truncated: truncated };
  };

  // Rows from parseTable to a curve in cm: column 0 against column o.col (1), mm converted, sorted, optionally
  // centred on the middle of its width at half height, then normalised (C.normalise).
  C.prepare = function (rows, o) {
    o = o || {};
    const col = o.col || 1, k = o.unit === 'mm' ? 0.1 : 1;
    let pts = C.clean((rows || []).map(r => [r[0] * k, r[col]]));
    if (o.centre && pts.length > 2) { const w = C.fieldWidth(pts, 0.5, { norm: 'max' }); if (isFinite(w.centre)) pts = pts.map(p => [p[0] - w.centre, p[1]]); }
    return C.normalise(pts, o.norm, o.at);
  };

  // Tab-separated text from curves [{ name, pts }]: one x column when they share their positions, pairs of columns otherwise.
  C.tsv = function (xName, list) {
    const num = v => (isFinite(v) ? String(+(+v).toPrecision(6)) : ''), n = Math.max(0, ...list.map(s => s.pts.length));
    const same = list.every(s => s.pts.length === n && s.pts.every((p, i) => p[0] === list[0].pts[i][0]));
    const lines = [same ? [xName].concat(list.map(s => s.name)).join('\t') : list.map(s => xName + '\t' + s.name).join('\t')];
    for (let i = 0; i < n; i++) lines.push(same ? [num(list[0].pts[i][0])].concat(list.map(s => num(s.pts[i][1]))).join('\t') : list.map(s => (s.pts[i] ? num(s.pts[i][0]) + '\t' + num(s.pts[i][1]) : '\t')).join('\t'));
    return lines.join('\n') + '\n';
  };

  // ====================================================================================================================
  // Sampling the models (always through the interface, at run time)
  // ====================================================================================================================
  const V = BL.beamview = { session: { curves: [], active: null, n: 0, loaded: false }, state: null };
  const FAMILIES = [['photon', 'Photons'], ['fff', 'No flattening filter'], ['mrl', 'MR-linac'], ['cobalt', 'Cobalt'], ['electron', 'Electrons']];
  V.family = m => (m.kind === 'electron' ? 'electron' : m.B ? 'mrl' : /cobalt/i.test(String(m.name) + ' ' + String(m.machine)) ? 'cobalt' : m.fff ? 'fff' : 'photon');
  V.hasAxis = m => typeof m.oar === 'function' && (m.oar.length >= 5 || /\baxis\b/.test(String(m.oar).split('{')[0]));
  V.fieldSizes = function (m) {
    if (Array.isArray(m.fields) && m.fields.length) return m.fields.slice();
    const f = V.family(m);
    return f === 'electron' ? [4, 6, 10, 15, 20, 25] : f === 'mrl' ? [2, 3, 5, 10, 15, 20] : f === 'cobalt' ? [5, 10, 15, 20, 30] : [2, 3, 5, 10, 15, 20, 30, 40];
  };
  V.maxDepth = function (m) {
    if (m.kind !== 'electron') return 30;
    const q = m.quality || {}, rp = isFinite(q.Rp) ? q.Rp : isFinite(q.R50) ? 1.25 * q.R50 : 0.5 * (m.nominal || 10);
    return Math.max(3, Math.ceil(1.5 * rp + 1));
  };
  V.depths = function (m) {
    const out = [], top = V.maxDepth(m);
    if (m.kind === 'electron') { for (let i = 0; i <= Math.round(top / 0.02); i++) out.push(+(i * 0.02).toFixed(2)); return out; }
    for (let i = 0; i < 120; i++) out.push(+(i * 0.05).toFixed(2));
    for (let i = 0; i <= Math.round((top - 6) / 0.1); i++) out.push(+(6 + i * 0.1).toFixed(1));
    return out;
  };
  const tryCurve = f => { try { return f(); } catch (e) { return []; } };
  V.pdd = (m, fs, ssd) => tryCurve(() => V.depths(m).map(d => [d, m.pdd(d, fs, ssd || m.ssd0)]));
  V.tpr = (m, fs) => tryCurve(() => (m.kind === 'electron' ? [] : V.depths(m).map(d => [d, m.tpr(d, fs)]).filter(p => isFinite(p[1]))));
  V.halfSpan = function (m, fs, d, ssd) { const half = 0.5 * fs * ((ssd || m.ssd0) + d) / (m.sad || 100); return Math.min(45, Math.ceil(half + Math.max(3, 0.35 * half))); };
  V.profile = function (m, fs, d, ssd, axis, span) {
    return tryCurve(() => {
      const X = span || V.halfSpan(m, fs, d, ssd), step = X > 20 ? 0.1 : 0.05, n = Math.round(X / step), out = [], f = ssd || m.ssd0;
      for (let i = -n; i <= n; i++) { const x = +(i * step).toFixed(2); out.push([x, 100 * (V.hasAxis(m) ? m.oar(x, d, fs, f, axis || 'x') : m.oar(x, d, fs, f))]); }
      return out;
    });
  };
  V.sizes = function (m) {
    const all = V.fieldSizes(m), lo = Math.min(...all), hi = Math.max(...all), out = [];
    for (let s = lo; s <= hi + 1e-9; s += s < 5 ? 0.25 : s < 15 ? 0.5 : 1) out.push(+s.toFixed(2));
    return out;
  };
  V.output = (m, key) => tryCurve(() => V.sizes(m).map(s => [s, m[key](s)]).filter(p => isFinite(p[1])));
  // Depth choices for profiles: [key, label, depth in cm]
  V.depthChoices = function (m) {
    if (m.kind === 'electron') {
      const pts = V.pdd(m, 10, m.ssd0), r = l => +C.depthAt(pts, l).toFixed(2);
      return [['m', 'Depth of maximum', +C.dmax(pts).x.toFixed(2)], ['r90', 'R90', r(0.9)], ['r50', 'R50', r(0.5)]].filter(c => isFinite(c[2]));
    }
    return [['m', 'Depth of maximum', +(+m.dmax(10)).toFixed(2)], ['5', '5 cm', 5], ['10', '10 cm', 10], ['20', '20 cm', 20], ['30', '30 cm', 30]];
  };
  // The dose in one plane through a field, as percentages of the reference value, on a regular grid.
  //   plane 'depth': x across, depth down, through the axis; 100% is the maximum on the axis.
  //   plane 'across': x and y at depth o.d; 100% is the dose on the axis at that depth.
  V.isoGrid = function (m, o) {
    const ssd = o.ssd || m.ssd0, across = o.plane === 'across', zmax = V.maxDepth(m), d = Math.max(0, Math.min(zmax, isFinite(o.d) ? o.d : 10));
    const mag = (ssd + (across ? d : zmax)) / (m.sad || 100), hx = Math.max(6, 0.5 * o.fx * mag + 3), hy = Math.max(6, 0.5 * o.fy * mag + 3);
    const x0 = -hx, x1 = hx, y0 = across ? -hy : 0, y1 = across ? hy : zmax, nx = 97, dx = (x1 - x0) / (nx - 1), ny = Math.max(25, Math.min(161, 2 * Math.round((y1 - y0) / dx / 2) + 1)), dy = (y1 - y0) / (ny - 1);
    const v = new Float64Array(nx * ny), opt = { fx: o.fx, fy: o.fy, ssd: ssd }, at = (x, y) => (across ? m.dose(x, y, d, opt) : m.dose(x, 0, y, opt));
    let norm = 0;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) v[j * nx + i] = at(x0 + i * dx, y0 + j * dy);
    const mid = (nx - 1) / 2;
    if (across) norm = at(0, 0); else for (let j = 0; j < ny; j++) norm = Math.max(norm, v[j * nx + mid]);
    for (let k = 0; k < v.length; k++) v[k] = norm > 0 ? 100 * v[k] / norm : 0;
    return { nx: nx, ny: ny, x0: x0, x1: x1, y0: y0, y1: y1, dx: dx, dy: dy, v: v, norm: norm, across: across, d: d, at: at, levels: across ? [95, 90, 80, 50, 20] : [90, 80, 70, 60, 50, 40, 30, 20, 10] };
  };
  // Line segments [x1, y1, x2, y2] of the contour of a grid at one level (marching squares with straight-line interpolation).
  V.contour = function (g, level) {
    const segs = [], nx = g.nx, P = (xa, ya, va, xb, yb, vb) => { const t = (level - va) / (vb - va); return [xa + t * (xb - xa), ya + t * (yb - ya)]; };
    for (let j = 0; j < g.ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = g.v[j * nx + i], b = g.v[j * nx + i + 1], c = g.v[(j + 1) * nx + i + 1], d = g.v[(j + 1) * nx + i];
      const A = a >= level, B = b >= level, Cc = c >= level, D = d >= level;
      if (A === B && B === Cc && Cc === D) continue;
      const xa = g.x0 + i * g.dx, xb = xa + g.dx, ya = g.y0 + j * g.dy, yb = ya + g.dy, e = [];
      if (A !== B) e.push(P(xa, ya, a, xb, ya, b));
      if (B !== Cc) e.push(P(xb, ya, b, xb, yb, c));
      if (D !== Cc) e.push(P(xa, yb, d, xb, yb, c));
      if (A !== D) e.push(P(xa, ya, a, xa, yb, d));
      if (e.length === 2) segs.push([e[0][0], e[0][1], e[1][0], e[1][1]]);
      else if (e.length === 4) {
        const same = ((a + b + c + d) / 4 >= level) === A, pairs = same ? [[0, 1], [2, 3]] : [[0, 3], [1, 2]];
        for (const p of pairs) segs.push([e[p[0]][0], e[p[0]][1], e[p[1]][0], e[p[1]][1]]);
      }
    }
    return segs;
  };

  // ====================================================================================================================
  // The page, built on BL.ui (see DESIGN.md; this is a reference section). Every control keeps the id that the tests and
  // the tutorials use.
  // ====================================================================================================================
  const COLS = ['--ss1', '--ss4', '--ss3', '--ss2'], DASH = [6, 4], DOT = [2, 3];
  const TABS = [['pdd', 'Depth dose'], ['prof', 'Profiles'], ['tpr', 'TPR'], ['of', 'Output factors'], ['iso', 'Isodoses']];
  const QTY = [['scp', 'Scp', 'S<sub>c,p</sub>, total'], ['sc', 'Sc', 'S<sub>c</sub>, collimator'], ['sp', 'Sp', 'S<sub>p</sub>, phantom']];
  const MISSIONS = [
    { id: 'beams-predict', section: 'beams', title: 'Predict the depth dose, then read it', level: 1, preset: 'x6pdd',
      goal: 'Choose a beam, lock in your guess of its depth dose at 10 cm (photons) or its R50 (electrons), and see how close you were. Try a second beam: the guess gets better.',
      steps: ['Choose a beam', 'Lock in your guess', 'Compare it with the model and the chart'],
      learn: 'Beam quality sets how fast the dose falls with depth: a harder photon beam keeps more of its dose at 10 cm, and an electron beam stops at a depth set by its energy (in cm, the 80 per cent depth is about a third of the energy in MeV and the practical range about half of it).',
      stars: ['Guess locked in and revealed', 'Within 3 points (photons) or 0.4 cm (electrons)', 'Within 1.5 points or 0.2 cm'] },
    { id: 'beams-import', section: 'beams', title: 'Put your curve over the model', level: 2, preset: 'import',
      goal: 'Load a curve (the synthetic example will do) and read the gamma pass rate. One star for loading it, two for 95 per cent or better at 2 % / 2 mm, three for 95 per cent at 1 % / 1 mm.',
      steps: ['Load a curve', 'Check the normalisation and units', 'Tighten the criteria and keep 95 per cent'], hint: 'Gamma is judged on your curve against the model after both are normalised the same way.',
      learn: 'A gamma pass rate depends as much on the criteria and the normalisation as on the curve. The honest statement of a comparison always gives both.',
      stars: ['Curve loaded', '95 per cent at 2 % / 2 mm', '95 per cent at 1 % / 1 mm'] },
  ];
  W3.missions(MISSIONS); V.missions = MISSIONS;
  const PRESETS = [
    { id: 'x6pdd', title: '6 MV depth doses', set: { id: 'x6', cmp: '', tab: 'pdd', fs: [5, 10, 20, 30], ssd: null } },
    { id: 'fff', title: 'FFF against flattened profiles', set: { id: 'x6fff', cmp: 'x6', tab: 'prof', pfs: [10, 20], pd: ['10'], axis: 'x', ssd: null } },
    { id: 'mrl', title: 'The MR-linac beam', set: { id: 'x7mrl', cmp: 'x6fff', tab: 'pdd', fs: [10], pfs: [10], pd: ['10'], axis: 'both', ssd: null } },
    { id: 'electrons', title: 'Electron depth doses', set: { id: 'e9', cmp: 'e16', tab: 'pdd', fs: [10], ssd: null } },
    { id: 'output', title: 'Output factors', set: { id: 'x6', cmp: '', tab: 'of', q: ['scp', 'sc', 'sp'] } },
    { id: 'import', title: 'Your own data over a model', set: { tab: 'pdd' }, toImport: true }];
  const DEF = () => ({ id: 'x6', cmp: '', tab: 'pdd', fs: [5, 10, 20], pfs: [10], pd: ['10'], axis: 'x', ssd: null, q: ['scp', 'sc', 'sp'],
    iso: { fx: 10, fy: 10, plane: 'depth', d: 10 }, imp: { kind: 'pdd', unit: 'cm', norm: 'max', at: 10, fs: 10, ssd: null, depth: 10, axis: 'x', centre: false },
    gam: { dd: 2, dta: 2, local: false, cut: 10 }, keep: false });
  const CSS = [
    '.beams-main { padding: var(--sp-2) var(--sp-3) 0; }',
    '.beams-pic canvas { display: block; width: 100%; cursor: crosshair; }',
    '.beams-axis { padding: 0 var(--sp-3); }',
    // where one picture shows at a time, the switch in the toolbar names it
    '#beams-stage-body[data-layout="single"] .wb-pane-title { display: none; }',
    '.beams-probe { font-variant-numeric: tabular-nums; }',
    // the tab row close under the purpose line and the chart to the foot of the stage: the stage keeps half of a 1440 x 900 window
    '#beams-topics { margin-top: var(--sp-1); }',
    '#beams-stage-body:not(.has-panes) { min-height: var(--stage-h); }',
    // Use the spare few pixels below the read-outs on tall desktops; electron read-outs have an extra line.
    '@media (min-width: 1280px) and (min-height: 860px) { html:not([data-focus="stage"]) #beams-stage-body:not(.has-panes) { min-height: calc(var(--stage-h) + var(--sp-2)); } }',
    '#beams-tiles .ui-tile-sub { line-height: var(--lh-head); }',
    '.beams-prose { max-width: 72ch; }',
    '.beams-models, .beams-field { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--sp-3); }',
    '.beams-models .seg { width: 100%; }',
    '.beams-tbl td, .beams-tbl th { white-space: nowrap; }',
    '.beams-text { font-family: var(--font-m); font-size: var(--t-s); min-height: 8rem; white-space: pre; overflow: auto; }',
    '.beams-list { display: flex; flex-direction: column; gap: var(--sp-2); }',
    '.beams-list > div { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2) var(--sp-3); padding: var(--sp-2) var(--sp-3); border: 1px solid var(--line); border-radius: var(--r-s); background: var(--surface); }',
    '.beams-list > div[aria-current="true"] { border-color: var(--accent); background: var(--tint); }',
    '.beams-list-name { flex: 1 1 8rem; min-width: 0; overflow-wrap: anywhere; }',
    '.beams-part { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--sp-2); }',
    '.beams-row { display: flex; flex-wrap: wrap; align-items: flex-end; gap: var(--sp-3) var(--sp-4); }',
    '.beams-refs { list-style: none; padding: 0; font-size: var(--t-s); color: var(--ink-2); display: flex; flex-direction: column; gap: var(--sp-2); max-width: 72ch; }',
    '.beams-kv dd { white-space: normal; }',
    '.beams-private { font-weight: var(--w-head); }',
    '.beams-bad { color: var(--bad); }',
    '#beams-own { scroll-margin-top: calc(var(--top-h) + var(--sp-3)); }',
    '.beams-imp { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--sp-5); }',
    '#view[data-tier="wide"] .beams-imp, #view[data-tier="ultra"] .beams-imp { grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr); }',
    '.beams-drop { padding: var(--sp-4); border: 1px dashed var(--line-ctl); border-radius: var(--r); background: var(--surface-2); text-align: center; cursor: pointer; display: flex; flex-direction: column; gap: var(--sp-0); }',
    '.beams-drop:hover, .beams-drop.over { border-color: var(--accent); background: var(--tint); }',
  ].join('\n');

  const fix = fmt.fix, sign = (v, d) => (isFinite(v) ? (v < 0 ? '−' : '+') + Math.abs(v).toFixed(d) : '–'), mm1 = v => fix(10 * v, 1);
  const withUnit = (text, unit) => (text === '–' || !unit ? text : unit === '%' ? text + '%' : text + ' ' + unit);
  const shortName = m => String(m.name).replace(/ electrons$/i, '');
  const pid = v => String(v).replace('.', 'p');
  const UI = () => BL.ui;
  // one of several (a radio group) and any of several (toggles), with the button ids id-value. onSet(list, clicked): clicked is the
  // value just pressed, or undefined when the whole list is put back (Reset set-up)
  const pick = (id, label, items, value, onPick) => UI().seg({ id: id, label: label, items: items, value: value, size: 'small', onChange: v => onPick(v) });
  const several = (id, label, items, on, onSet) => UI().seg({ id: id, label: label, items: items, value: on.slice(), multi: true, size: 'small', idOf: pid, onChange: (v, el, info) => onSet(v, info ? info.clicked : undefined) });
  // corrected: what a number box says while it hands over a value it had to correct, so that the redraw says both in one sentence
  let corrected = '';
  const number = (id, label, value, unit, o, onChange) => {
    const el = UI().number({ id: id, label: label, value: isFinite(value) && value !== null ? value : null, unit: unit, min: o.min, max: o.max, step: o.step || 1, empty: true,
      onChange: v => { const m = el.input && el.input.msg; corrected = m && !m.hidden ? m.textContent : ''; try { onChange(v); } finally { corrected = ''; } } });
    return el;
  };
  function table(id, label, head, rows, wide) {
    const w = wide || [];
    return UI().table({ id: id, label: label, columns: head.map((x, i) => ({ labelHtml: x, num: i > 0 && w.indexOf(i) < 0, wide: w.indexOf(i) >= 0 })), rows: rows.map(r => r.map(x => (x && x.nodeType ? x : String(x)))) });
  }
  const toggle = (list, v) => { const at = list.indexOf(v); if (at >= 0) { if (list.length > 1) list.splice(at, 1); } else list.push(v); };
  const ELECTRON_TAGS = [90, 50, 10];                    // the isodose lines of an electron beam that carry a label
  const entryNo = () => { try { const s = history.state; return s && s.bl !== undefined && s.bl !== null ? String(s.bl) : ''; } catch (e) { return ''; } };
  // what the trainee had at each place in the browser's history (kept for this visit only), so that Back finds it again
  const KEPT = new Map();

  // Read-out rows shared by the model curves and an imported curve
  const HEAD_X = ['Curve', 'd<sub>max</sub>, cm', 'D<sub>5</sub>, %', 'D<sub>10</sub>, %', 'D<sub>20</sub>, %', 'PDD<sub>20,10</sub>', 'TPR<sub>20,10</sub> from the PDD'];
  const HEAD_E = ['Curve', 'R<sub>100</sub>, cm', 'R<sub>90</sub>, cm', 'R<sub>80</sub>, cm', 'R<sub>50</sub>, cm', 'R<sub>p</sub>, cm', 'Surface, %', 'Ē<sub>0</sub> = 2.33 R<sub>50</sub>, MeV'];
  const HEAD_P = ['Curve', 'Width at 50%, cm', 'Penumbra 20 to 80%, left / right, mm', 'Flatness, %', 'Symmetry, %'];
  const HEAD_F = ['Unflatness', 'Width between inflection points, cm', 'Penumbra about the inflection point, mm'];
  V.depthRow = function (name, pts, electron) {
    const s = C.depthStats(pts);
    return electron ? [name, fix(s.dmax, 2), fix(s.r90, 2), fix(s.r80, 2), fix(s.r50, 2), fix(s.rp, 2), fix(s.surface, 1), fix(2.33 * s.r50, 1)]
      : [name, fix(s.dmax, 2), fix(s.d5, 1), fix(s.d10, 1), fix(s.d20, 1), fix(s.ratio, 3), fix(s.tpr2010, 3)];
  };
  V.profRow = function (name, pts, fff) {
    const s = C.profileStats(pts), row = [name, fix(s.width, 2), mm1(s.penL) + ' / ' + mm1(s.penR), fix(s.flat, 2), fix(s.sym, 2)];
    if (fff) row.push(fix(s.unflat, 3), fix(s.ipWidth, 2), mm1(s.ipPenL) + ' / ' + mm1(s.ipPenR));
    return row;
  };
  const DEFS_P = 'Definitions used here. Field width: the distance between the points at 50% of the dose on the axis. Penumbra: the distance from 80% to 20% of the dose on the axis, on each side. Flatness: 100 × (Dmax − Dmin) ÷ (Dmax + Dmin) inside the central 80% of the field width. Symmetry: the largest difference between two points at equal distances either side of the axis inside that region, as a percentage of the dose on the axis. ';
  const DEFS_F = 'For a beam without a flattening filter the field edge is taken at the inflection point (the steepest gradient); unflatness is the dose on the axis divided by the dose at 80% of the half-width; and the penumbra is measured between 1.6 and 0.4 times the dose at the inflection point, which puts that point at 50%. ';
  const DEFS_END = 'Other conventions are in use (flatness as a maximum-to-minimum ratio, symmetry by area, penumbra after renormalising the profile): use the one in your own protocol when you compare numbers.';

  let live = null;                                       // what leave() has to undo
  function loadState() {
    const d = DEF();
    let s = {};
    try { s = BL.store.get('beams', {}) || {}; } catch (e) { s = {}; }
    const st = Object.assign(d, s);
    st.iso = Object.assign(DEF().iso, s.iso); st.imp = Object.assign(DEF().imp, s.imp); st.gam = Object.assign(DEF().gam, s.gam);
    for (const k of ['fs', 'pfs', 'pd', 'q']) if (!Array.isArray(st[k]) || !st[k].length) st[k] = DEF()[k]; else st[k] = st[k].slice();
    delete st.kept;
    const ses = V.session;
    if (!ses.loaded) {
      ses.loaded = true;
      if (s.keep && Array.isArray(s.kept)) for (const c of s.kept) if (c && Array.isArray(c.rows) && c.rows.length > 2) { const copy = JSON.parse(JSON.stringify(c)); copy.id = 'c' + (++ses.n); ses.curves.push(copy); }
      if (ses.curves.length) ses.active = ses.curves[0].id;
    }
    return st;
  }

  function enter(root, arg) {
    BL.addStyle('beams', CSS);
    const ux = UI(), st0 = loadState(), entry = entryNo(), mem = entry ? KEPT.get(entry) : null;
    const known = PRESETS.find(p => p.id === arg), tabArg = TABS.find(t => t[0] === arg), preset = known || null;
    // Save settings across tabs, never the imported readings or the option to keep them on this device.
    const fields = ['id', 'cmp', 'tab', 'fs', 'pfs', 'pd', 'axis', 'ssd', 'q', 'iso', 'gam', 'imp'];
    const state = () => JSON.stringify(fields.map(k => st0[k]));
    const restoreState = value => {
      if (!value) return;
      let saved; try { saved = JSON.parse(value); } catch (e) { return; }
      if (!Array.isArray(saved) || saved.length !== fields.length || !BL.beams.get(saved[0])) return;
      const defaults = DEF();
      if (!fields.every((k, i) => Array.isArray(defaults[k]) ? Array.isArray(saved[i]) : k === 'ssd' ? saved[i] === null || Number.isFinite(saved[i]) : saved[i] !== null && typeof saved[i] === typeof defaults[k])) return;
      fields.forEach((k, i) => { st0[k] = saved[i]; });
    };
    const wb = ux.workbench({ id: 'beams', eyebrow: 'Beam lab', title: 'Beam models', stageTitle: 'In water',
      purpose: 'Every beam the program uses, in one place: what each model delivers in water, which published data it is matched to, and how your own measured curve sits against it.',
      presets: { view: 'beams', current: preset ? preset.id : null, idPrefix: 'beams-preset-', state, restoreState },
      limits: 'Open square or rectangular fields in a flat water phantom only: no wedges, shaped fields, inhomogeneities or oblique incidence. Fields smaller than about 3 cm are extrapolations, and horns, penumbra shape and the dose outside the field are schematic unless the validation table has a row for them. The models are generic, not the beam of any one machine. Not for clinical use.',
      about: [h('p', { text: 'Each model is a small set of smooth functions of depth, field size and off-axis position: a depth dose, an off-axis ratio and output factors, combined into a dose per monitor unit. The parameters are adjusted until the curves agree with published, citable data for that class of beam. The sentence under “Matched to” says which data, the validation table shows how closely each quoted number is reproduced, and a model with no validation rows is a stand-in with typical values.' }),
        h('p', { text: 'They are generic. No model here is the beam of any one machine or of any manufacturer’s product, none has been commissioned against measurements, and no hospital or vendor data was used. Two real machines of the same nominal energy differ from each other, and from these curves, by more than the tolerances used in commissioning.' }),
        h('p', { text: 'The comparison with your own data is a teaching aid: it does not replace commissioning software, and a gamma pass rate here says nothing about whether a machine is fit to treat.' }),
        ux.callout('warn', h('p', null, h('b', { text: 'Not for clinical use. ' }), 'Do not use these models, or any number on this page, to plan, check or deliver a treatment.'))] });
    root.appendChild(wb.root);
    if (!BL.beams || !BL.beams.list().length) { wb.stage.appendChild(ux.callout('warn', 'The beam models are not part of this build, so there is nothing to show here.')); return; }

    // ---------- what the page opens on: a set-up, a model or a tab named in the address, else what was there last time ----------
    const st = V.state = st0, ses = V.session;
    const apply = () => {
      if (known) Object.assign(st, JSON.parse(JSON.stringify(known.set)));
      else if (tabArg) st.tab = arg;
      else if (BL.beams.get(arg)) { st.id = arg; if (st.cmp === arg) st.cmp = ''; }
    };
    const fresh = arg ? wb.setup(arg, apply) : false;
    if (!fresh) { if (mem) Object.assign(st, JSON.parse(mem)); else if (arg) apply(); }
    if (arg && !known && !tabArg && !BL.beams.get(arg)) BL.unknownArg('beams', arg);
    if (!BL.beams.get(st.id)) st.id = BL.beams.list()[0].id;
    if (st.cmp && (!BL.beams.get(st.cmp) || st.cmp === st.id)) st.cmp = '';
    const M = () => BL.beams.get(st.id), CM = () => (st.cmp ? BL.beams.get(st.cmp) : null);
    const ssdOf = m => (st.ssd !== null && isFinite(st.ssd) ? st.ssd : m.ssd0);
    const me = live = { charts: [], stages: [], grid: null, msg: null, bad: false, probe: null, exp: null, said: { main: '', own: '' } };

    // ---------- the tabs (the head's last line) and the toolbar's own tools ----------
    // a tab is an address of its own; while a set-up is current the address stays that of the set-up, so that Reset finds its record
    const tabs = ux.tabs({ id: 'beams-tab', label: 'What to draw', items: TABS, value: st.tab, panel: wb.stage,
      onChange: v => { st.tab = v; if (!preset) BL.link('beams-' + v, TABS.find(t => t[0] === v)[1]); draw(); } });
    wb.topics(tabs);
    const endEl = wb.toolbar.querySelector('.wb-toolbar-end') || wb.toolbar;
    const moreBtn = ux.button({ id: 'beams-more', icon: 'more', kind: 'quiet', size: 'small', title: 'More', ariaLabel: 'More: copy or download what is drawn' });
    endEl.appendChild(moreBtn);
    ux.menu(moreBtn, { id: 'beams-more-menu', label: 'More actions', items: () => (!me.exp ? [] : [
      { id: 'beams-copy', label: 'Copy ' + me.exp.what + ' as text', sub: 'Tab-separated: paste into a spreadsheet', onSelect: () => BL.copy(me.exp.text(), 'Copied: paste into a spreadsheet') },
      { id: 'beams-download', label: 'Download ' + me.exp.what, sub: me.exp.file, onSelect: download }]) });
    function download() {
      try {
        const url = URL.createObjectURL(new Blob([me.exp.text()], { type: 'text/tab-separated-values' })), a = h('a', { href: url, download: me.exp.file });
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
      } catch (e) { BL.toast('The download did not start.'); }
    }
    // the text is made when it is asked for, not at every redraw
    function exportAs(what, file, text) { me.exp = what ? { what: what, file: file, text: text } : null; moreBtn.hidden = !what; }
    if (preset && preset.toImport) wb.toolbar.appendChild(ux.button({ id: 'beams-own-open', label: 'Your own curve', size: 'small', title: 'Go to the panel where you load your curve', onClick: () => toOwn() }));

    // ---------- the stage: one chart, or the isodose picture beside the dose along its axis ----------
    const mainBox = h('div', { class: 'beams-main' }), chartBox = h('div', { class: 'beams-box' });
    mainBox.appendChild(chartBox);
    const isoCan = h('canvas', { id: 'beams-iso-canvas' }), isoPic = h('div', { class: 'beams-pic' }, isoCan), isoAxis = h('div', { class: 'beams-axis' }), axisBox = h('div', { class: 'beams-box', id: 'beams-iso-axis' });
    isoAxis.appendChild(axisBox);
    const probe = h('span', { class: 'beams-probe', id: 'beams-iso-probe' });
    const chart = new BL.Chart(chartBox, { aspect: 0.52, minH: 240, screen: true, fill: true });
    const axisChart = new BL.Chart(axisBox, { aspect: 0.8, minH: 200, screen: true, fill: true });
    me.charts.push(chart, axisChart);
    const PROBE0 = 'Point at or tap the picture, or use its arrow keys, to read a dose.';
    let shownOn = '';                                    // what the stage body holds now
    me.offPanes = () => { if (shownOn.indexOf('iso') === 0) wb.panes(null); };
    function stageFor(kind) {
      if (kind === shownOn) return;
      const iso = kind.indexOf('iso') === 0;
      if (shownOn.indexOf('iso') === 0) me.offPanes();
      if (mainBox.parentNode) mainBox.remove();
      shownOn = kind; me.probe = null;
      if (iso) wb.panes([{ id: 'iso', title: 'Isodoses', el: isoPic }, { id: 'axis', title: kind === 'iso-across' ? 'Across the field' : 'On the axis', el: isoAxis }], { layouts: ['two'] });
      else wb.stage.appendChild(mainBox);
      if (me.isoTools) for (const b of me.isoTools) b.hidden = !iso;
    }
    // the curve that the Trace button walks: the chart on the stage, and none when it is empty
    function traceOn(which) {
      if (which === me.traced) return;
      me.traced = which; wb.trace(null);
      if (which === 'main') wb.trace({ chart: chart });
      else if (which) wb.trace({ chart: axisChart, datum: r => { const g = me.grid, s = me.iso; if (!g || !s || !r) return null; const p = g.across ? s.toScreen(r.x, 0) : s.toScreen(0, r.x); return g.across ? { canvas: isoCan, x: p[0], tag: r.xText } : { canvas: isoCan, y: p[1], tag: r.xText }; } });
    }

    // ---------- the prediction, under the read-outs ----------
    const predBox = h('div', { id: 'beams-predict' });
    wb.predictSlot(predBox);
    let predKind = null, predBeam = '';
    function renderPredict() {
      const el = M().kind === 'electron', k = el ? 'e' : 'p';
      // an answer belongs to the beam it was given for: another beam opens the question again (a guess still being typed stays)
      if (predBeam !== M().id) { predBeam = M().id; me.guess = null; if (k === predKind && me.pred && me.pred.state && me.pred.state() !== 'open') me.pred.reset(); }
      if (k === predKind) return;
      predKind = k; BL.clear(predBox);
      W3.hint(wb, 'beams-try', preset && preset.toImport ? 'press Your own curve above the chart, then load the synthetic example, to see a curve over the model.' : el ? 'lock in a guess of R50 below, then read it off the chart.' : 'lock in a guess of the depth dose at 10 cm below, then read it off the chart.');
      const actual = () => { const m = M(); return el ? C.depthStats(V.pdd(m, 10, m.ssd0)).r50 : C.interp(V.pdd(m, 10, m.ssd0), 10); };
      const tol = el ? 0.4 : 3;
      const p = W3.predictNow(el ? { id: 'beams-predict-r50', prompt: 'Before you read the chart: what is R50, the depth of the 50 per cent dose, of the electron beam you have chosen (10 × 10 cm field)?', unit: 'cm', tolerance: tol, format: v => fix(v, 2) }
        : { id: 'beams-predict-d10', prompt: 'Before you read the chart: what is the depth dose at 10 cm, as a percentage of the maximum, for the photon beam you have chosen (10 × 10 cm field, usual SSD)?', unit: '%', tolerance: tol, format: v => fix(v, 1) },
      actual, (g, a) => {
        const d = Math.abs(g - a); W3.step('beams-predict', 0); W3.step('beams-predict', 1); W3.done('beams-predict', { stars: d <= tol / 2 ? 3 : d <= tol ? 2 : 1, value: a, unit: el ? 'cm' : '%', note: 'You guessed ' + fix(g, el ? 2 : 1) + '; the model gives ' + fix(a, el ? 2 : 1) });
        me.guess = { id: M().id, at: el ? [g, 50] : [10, g] }; if (st.tab !== 'iso') drawMain();
      });
      me.pred = p;
      if (p && p.el) predBox.appendChild(p.el);
    }

    // ---------- the analysis: read-out, model, validation ----------
    const readBox = h('div', { class: 'stack', id: 'beams-read' });
    const readPanel = ux.panel('Read-out', readBox, { id: 'beams-readout', span: 'all', help: 'The usual numbers, read off each curve on the chart by this page’s own analysis.' });
    const sum = h('div', { class: 'stack', id: 'beams-sum' }), val = h('div', { class: 'stack', id: 'beams-check' });
    wb.panels.appendChild(readPanel);
    wb.panels.appendChild(ux.panel('The model', sum, { id: 'beams-model' }));
    wb.panels.appendChild(ux.panel('Validation: published against model', ux.disclosure('Show the validation rows', val, { id: 'beams-validation-disc' }), { id: 'beams-validation', span: 'all', help: 'Published values against the model, and the beam-quality index the model states against the model’s own curves.' }));

    // the import panel: the text box is made once, so that typing is never lost on a redraw
    const impText = h('textarea', { class: 'input beams-text', id: 'beams-imp-text', spellcheck: 'false', rows: '7', 'aria-describedby': 'beams-imp-how', placeholder: 'depth (mm)\tdose (%)\n0\t48.2\n5\t87.1\n10\t98.6\n15\t100.0\n…' });
    // the text is kept for this visit to the program, as the curves are
    const setText = t => { ses.text = impText.value = t; };
    impText.value = ses.text || '';
    impText.addEventListener('input', () => { ses.text = impText.value; });
    const impList = h('div', { class: 'stack' }), impCtl = h('div', { class: 'stack' }), impOut = h('div', { class: 'stack', id: 'beams-imp-out' }), impMsg = h('p', { class: 'small', id: 'beams-imp-msg' });
    const boxA = h('div'), boxG = h('div');
    const hasImporter = !!(BL.importer && BL.importer.open);
    const drop = h('div', { class: 'beams-drop', id: 'beams-imp-drop' }, h('b', { text: 'Drop a file here, or press to choose one' }), h('span', { class: 'small muted', text: 'A text table (.csv, .txt, .tsv) of depth or position against dose. It stays in your browser.' }));
    const impDisc = ux.disclosure('Compare your own curve with this model: load a file, choose columns, test with gamma', h('div', { class: 'beams-imp' },
      h('div', { class: 'stack' },
        hasImporter ? drop : null,
        hasImporter ? h('div', { class: 'row' }, ux.button({ id: 'beams-imp-load', label: 'Load a file…', icon: 'download', onClick: () => openImporter() }), h('span', { class: 'small muted', text: 'with a preview, column choice and units' })) : null,
        ux.field('Or paste two or more columns: depth or position, then dose', impText, { id: 'beams-imp-text' }),
        h('p', { class: 'ui-hint', id: 'beams-imp-how', text: 'Columns may be separated by tabs, commas, semicolons or spaces, and decimal commas are understood. Headings, blank lines and file headers are skipped. Remove names or other identifiers from a file before you use it for teaching.' }),
        h('div', { class: 'row' },
          ux.button({ id: 'beams-imp-add', label: 'Add the pasted curve', kind: 'primary', onClick: () => { addCurve(impText.value, ''); } }),
          ux.button({ id: 'beams-imp-example', label: 'Load a synthetic example', title: 'A made-up curve built from the model, to show the format. Not a measurement.', onClick: () => { setText(V.exampleText(M(), st.imp)); addCurve(impText.value, 'Synthetic example (not a measurement)'); } })),
        impMsg, impList, impCtl, BL.importer && BL.importer.privacyNote ? BL.importer.privacyNote() : null),
      h('div', { class: 'stack' }, boxA, impOut, boxG)), { id: 'beams-imp-disc', open: !!(preset && preset.toImport) || ses.curves.length > 0 });
    const impCard = ux.panel(h('span', null, 'Your own data ', ux.badge('Stays on this device', 'good')), [
      ux.callout('note', h('p', null, h('span', { class: 'beams-private', id: 'beams-private', text: 'Your data stays in this browser. It is not uploaded.' }), ' The file is read by this page itself and compared here; nothing is sent anywhere. Curves are forgotten when you close or reload the page, unless you tick “Keep on this device”.')),
      impDisc], { id: 'beams-own', span: 'all' });
    wb.panels.appendChild(impCard);
    function toOwn() {
      impDisc.open = true; impDisc.setAttribute('open', '');
      try { impCard.scrollIntoView({ block: 'start', behavior: ux.reduced() ? 'auto' : 'smooth' }); impText.focus({ preventScroll: true }); } catch (e) { /* the panel is open anyway */ }
    }
    const chA = new BL.Chart(boxA, { aspect: 0.5, maxH: 360, minH: 240 }), chG = new BL.Chart(boxG, { aspect: 0.3, maxH: 190, minH: 150 });
    me.charts.push(chA, chG);
    // a table from the importer (a file, a drop or its sample) becomes a curve here, just as a pasted one does
    function fromResult(res) {
      if (!res || res.kind !== 'table') { say('That is not a table of numbers.', true); drawImport(); return; }
      let rows, unit = '';
      if (res.map && res.map.pos && res.map.dose) { rows = res.map.pos.values.map((x, i) => [x, res.map.dose.values[i]]); unit = 'cm'; }
      else { rows = (res.rows || []).filter(r => r.length >= 2 && r.every(x => typeof x === 'number')); const u = String(res.columns && res.columns[0] && res.columns[0].unit || '').toLowerCase(); unit = u === 'mm' || u === 'cm' ? u : ''; }
      const text = (unit ? 'position (' + unit + ')\tdose\n' : '') + rows.filter(r => isFinite(r[0]) && isFinite(r[1])).map(r => r.join('\t')).join('\n');
      setText(text.slice(0, 200000));
      addCurve(text, String(res.name || 'File').replace(/\.[a-z0-9]+$/i, '') + (res.fromSample ? ' (synthetic, not a measurement)' : ''));
    }
    const IMP_COLUMNS = [{ id: 'pos', label: 'Depth or position', match: /depth|pos|dist|off|^x|^y|^z/i, index: 0, units: [['cm', 1], ['mm', 0.1]] }, { id: 'dose', label: 'Dose', match: /dose|signal|read|rel|value|%/i, index: 1 }];
    function openImporter() {
      if (!hasImporter) return;
      BL.importer.open({ accept: ['table'], title: 'Your own curve over a model', columns: IMP_COLUMNS, onData: fromResult,
        help: 'A depth-dose curve or a profile as a table: a column of depth or position and a column of dose. Choose the columns and say whether positions are in mm or cm. Negative positions make a profile.',
        sample: () => { const t = C.parseTable(V.exampleText(M(), st.imp)); return { kind: 'table', name: 'Synthetic example from the ' + M().name + ' model', columns: [{ name: st.imp.kind === 'prof' ? 'position' : 'depth', unit: 'mm' }, { name: 'dose', unit: '%' }], rows: t.rows.map(r => [r[0], r[1]]), fromSample: true, meta: { format: 'synthetic', delimiter: 'tab', header: true } }; } });
    }
    if (hasImporter && BL.importer.dropZone) BL.importer.dropZone(drop, { accept: ['table'], onData: fromResult, onError: e => { say(e && e.message ? e.message : 'That file could not be read.', true); drawImport(); } });

    // ---------- state changes ----------
    function save() { const o = Object.assign({}, st); if (st.keep) o.kept = ses.curves; else delete o.kept; BL.store.set('beams', o); if (entry) { KEPT.set(entry, JSON.stringify(st)); if (KEPT.size > 60) KEPT.delete(KEPT.keys().next().value); } }
    const capMain = () => (CM() ? 2 : 4);
    const axes = () => (st.axis === 'both' && V.hasAxis(M()) ? ['x', 'y'] : [V.hasAxis(M()) ? (st.axis === 'y' ? 'y' : 'x') : 'x']);
    const capProf = () => Math.max(1, Math.floor(capMain() / axes().length));
    function fitProf(a, b) { const cap = capProf(); if (a.length * b.length > cap && b.length > 1) b.splice(0, b.length - 1); while (a.length * b.length > cap && a.length > 1) a.shift(); }
    function limit() {
      const m = M(), avail = V.fieldSizes(m), keys = V.depthChoices(m).map(c => c[0]), base = avail.indexOf(10) >= 0 ? 10 : avail[0];
      st.fs = st.fs.filter(f => avail.indexOf(f) >= 0); if (!st.fs.length) st.fs = [base];
      st.pfs = st.pfs.filter(f => avail.indexOf(f) >= 0); if (!st.pfs.length) st.pfs = [base];
      st.pd = st.pd.filter(k => keys.indexOf(k) >= 0); if (!st.pd.length) st.pd = [keys.indexOf('10') >= 0 ? '10' : keys[0]];
      st.q = st.q.filter(k => QTY.some(q => q[0] === k)); if (!st.q.length) st.q = ['scp'];
      while (st.fs.length > capMain()) st.fs.shift();
      while (st.q.length > capMain()) st.q.pop();
      fitProf(st.pfs, st.pd);
      if (!TABS.some(t => t[0] === st.tab)) st.tab = 'pdd';
    }
    function pickModel(id) {
      if (id === st.id || !BL.beams.get(id)) return;       // a list of another kind can be put back to "none"
      st.id = id; st.ssd = null; if (st.cmp === id) st.cmp = ''; st.imp.ssd = null; draw();
    }

    // ---------- the curves on the main chart ----------
    function mainCurves() {
      const m = M(), cm = CM(), mods = cm ? [m, cm] : [m], out = [];
      const ssdDiffer = cm && ssdOf(m) !== ssdOf(cm);
      const put = (mod, i, label, pts, o) => out.push(Object.assign({ name: label + (cm ? ', ' + shortName(mod) : ''), color: COLS[i % 4], dash: mod === cm ? DASH : null, pts: pts, m: mod, label: label }, o));
      if (st.tab === 'pdd') {
        st.fs.slice().sort((a, b) => a - b).forEach((fs, i) => { for (const mod of mods) { const ssd = ssdOf(mod); put(mod, i, fs + ' × ' + fs + ' cm' + (ssdDiffer ? ', SSD ' + ssd + ' cm' : ''), V.pdd(mod, fs, ssd), { row: shortName(mod) + ', ' + fs + ' × ' + fs + ' cm, SSD ' + ssd + ' cm' }); } });
      } else if (st.tab === 'tpr') {
        st.fs.slice().sort((a, b) => a - b).forEach((fs, i) => { for (const mod of mods) if (mod.kind !== 'electron') put(mod, i, fs + ' × ' + fs + ' cm', V.tpr(mod, fs), { fs: fs, row: shortName(mod) + ', ' + fs + ' × ' + fs + ' cm' }); });
      } else if (st.tab === 'prof') {
        let i = 0;
        const ax = axes();
        for (const fs of st.pfs.slice().sort((a, b) => a - b)) for (const key of st.pd) {
          for (const mod of mods) {
            const ch = V.depthChoices(mod).find(c => c[0] === key);
            if (!ch) continue;
            const ssd = ssdOf(mod), span = Math.max(...mods.map(x => V.halfSpan(x, fs, ch[2], ssdOf(x))));
            for (const a of (V.hasAxis(mod) ? ax : ['x'])) {
              const both = ax.length > 1 && V.hasAxis(mod), lab = fs + ' × ' + fs + ' cm at ' + fmt.sig(ch[2], 3) + ' cm deep' + (both ? (a === 'x' ? ', across (x)' : ', along (y)') : '');
              put(mod, i, lab, V.profile(mod, fs, ch[2], ssd, a, span), { dash: mod === cm ? DASH : a === 'y' && both ? DOT : null, row: shortName(mod) + ', ' + lab + ', SSD ' + ssd + ' cm' });
            }
          }
          i++;
        }
      } else if (st.tab === 'of') {
        QTY.filter(q => st.q.indexOf(q[0]) >= 0).forEach(q => { for (const mod of mods) { if (mod.kind === 'electron' && q[0] !== 'scp') continue; put(mod, QTY.indexOf(q), mod.kind === 'electron' ? 'Output factor' : q[1], V.output(mod, q[0]), { key: q[0], row: shortName(mod) + ', ' + (mod.kind === 'electron' ? 'output factor' : q[1]) }); } });
      }
      return out;
    }
    V.curves = mainCurves;

    // ---------- the dock: made once, then only its values change, so the focus, a message under a box and an open group stay ----------
    const groupsOf = {};
    for (const x of BL.beams.list()) (groupsOf[V.family(x)] = groupsOf[V.family(x)] || []).push(x);
    const fams = FAMILIES.filter(f => groupsOf[f[0]]), famSegs = {};
    const kindSel = ux.select({ id: 'beams-kind', label: 'Kind of beam', items: fams.map(f => [f[0], f[1]]), value: V.family(M()), onChange: v => { if (groupsOf[v] && V.family(M()) !== v) pickModel(groupsOf[v][0].id); } });      // the first beam of that kind is drawn at once
    const models = h('div', { class: 'beams-models', id: 'beams-models' }, kindSel, fams.map(f => (famSegs[f[0]] = ux.seg({ id: 'beams-fam-' + f[0], label: f[0] === 'electron' || f[0] === 'cobalt' ? 'Beam' : 'Energy and machine', items: groupsOf[f[0]].map(x => [x.id, shortName(x)]), value: null, size: 'small', buttonId: v => 'beams-m-' + v, onChange: v => pickModel(v) }))));
    function showFamily(k) { for (const f of fams) famSegs[f[0]].hidden = f[0] !== k; }
    const cmpItems = id => [['', 'No comparison']].concat(fams.map(f => ({ group: f[1], items: groupsOf[f[0]].filter(x => x.id !== id).map(x => [x.id, x.name]) })));
    const cmpSel = ux.select({ id: 'beams-cmp', label: 'Compare with', items: cmpItems(st.id), value: st.cmp, onChange: v => { st.cmp = v; draw(); } });
    const field = h('div', { class: 'beams-field' }), fieldHint = h('p', { class: 'ui-hint', id: 'beams-field-hint' });
    wb.rail.appendChild(ux.group('Model', [models, cmpSel], { id: 'beams-group-model', collapsible: true }));
    wb.rail.appendChild(ux.group('What is drawn', [field, fieldHint], { id: 'beams-group-drawn', collapsible: true }));
    // the models are named after machines (and the "Matched to" line names them): the statement stands at the foot of the dock
    wb.notice(ux.notice({ id: 'beams-notice', textId: 'beams-notice-text' }));
    let dockModel = null, fieldKey = '', ctl = {};
    function drawDock() {
      const m = M(), cm = CM(), el = m.kind === 'electron', sizes = V.fieldSizes(m), o = st.iso;
      if (m.id !== dockModel) {
        dockModel = m.id;
        for (const f of fams) famSegs[f[0]].set(groupsOf[f[0]].some(x => x.id === m.id) ? m.id : null);
        kindSel.set(V.family(m)); showFamily(V.family(m)); cmpSel.setItems(cmpItems(m.id));
      }
      cmpSel.set(st.cmp);
      const key = st.tab + '|' + m.id;
      if (key !== fieldKey) {
        fieldKey = key; ctl = {}; BL.clear(field);
        const put = (k, c) => { ctl[k] = c; field.appendChild(c); return c; };
        const chips = (k, label) => put('fs', several('beams-fs', label, sizes.map(s => [s, String(s)]), st[k], (list, v) => { me.clicked = v; if (v === undefined) { st[k] = list.slice(); me.had = null; } else toggle(st[k], v); if (k === 'pfs') fitProf(st.pfs, st.pd); draw(); }));
        const ssd = () => put('ssd', number('beams-ssd', 'SSD', ssdOf(m), 'cm', { min: 50, max: 250, step: 1 }, v => { st.ssd = v === null || v === m.ssd0 ? null : v; draw(); }));
        if (st.tab === 'pdd') { chips('fs', 'Square field at the surface, side (cm)'); ssd(); }
        else if (st.tab === 'tpr') chips('fs', 'Square field at the point of measurement, side (cm)');
        else if (st.tab === 'prof') {
          chips('pfs', 'Square field at the isocentre distance, side (cm)');
          put('pd', several('beams-d', 'Depth', V.depthChoices(m).map(c => [c[0], c[0] === 'm' ? 'Maximum' : c[1], fmt.sig(c[2], 3) + ' cm']), st.pd, (list, v) => { if (v === undefined) st.pd = list.slice(); else toggle(st.pd, v); fitProf(st.pd, st.pfs); draw(); }));
          if (V.hasAxis(m)) put('axis', pick('beams-axis', 'Direction', [['x', 'Across (x)'], ['y', 'Along (y)'], ['both', 'Both']], st.axis, v => { st.axis = v; draw(); }));
          ssd();
        } else if (st.tab === 'of') { if (!el) put('q', several('beams-q', 'Factors', QTY.map(q => [q[0], q[1], q[2].replace(/<[^>]+>/g, '')]), st.q, (list, v) => { if (v === undefined) st.q = list.slice(); else toggle(st.q, v); draw(); })); }
        else {
          const lim = Math.max(...sizes), set = k => v => { if (v !== null) o[k] = v; draw(); };
          ctl.fx = number('beams-iso-fx', 'Field width, x', o.fx, 'cm', { min: 1, max: lim, step: 1 }, set('fx')); ctl.fy = number('beams-iso-fy', 'Field length, y', o.fy, 'cm', { min: 1, max: lim, step: 1 }, set('fy'));
          field.appendChild(h('div', { class: 'ui-pair' }, ctl.fx, ctl.fy));
          put('plane', pick('beams-iso-plane', 'Plane', [['depth', 'Along the beam'], ['across', 'Across the beam']], o.plane, v => { o.plane = v; draw(); }));
          put('d', number('beams-iso-d', 'Depth of the plane', o.d, 'cm', { min: 0, max: V.maxDepth(m), step: 0.5 }, set('d')));
          ssd();
        }
      }
      const val0 = { fs: st.tab === 'prof' ? st.pfs : st.fs, ssd: ssdOf(m), pd: st.pd, axis: st.axis, q: st.q, fx: o.fx, fy: o.fy, plane: o.plane, d: o.d };
      for (const k of Object.keys(ctl)) if (JSON.stringify(ctl[k].value) !== JSON.stringify(val0[k])) ctl[k].set(val0[k]);
      if (ctl.d) ctl.d.hidden = o.plane !== 'across';
      const cap = capProf(), many = cm ? 'With a comparison the chart holds two curves for each model: a third takes the place of the one chosen first.' : 'The chart holds up to four curves: a fifth takes the place of the one chosen first.', noTpr = st.tab === 'tpr' && el && (!cm || cm.kind === 'electron');
      if (st.tab === 'tpr') ctl.fs.hidden = noTpr;
      fieldHint.textContent = st.tab === 'iso' ? 'The comparison model is not drawn in the isodose picture.'
        : st.tab === 'prof' ? 'Up to ' + cap + (cap === 1 ? ' curve' : ' curves') + ' for each model: several depths at one field size, or several field sizes at one depth.'
        : noTpr ? 'Tissue-phantom ratios are not defined for the electron models.' : el && st.tab === 'of' ? 'An electron beam has one output factor, so there is nothing to choose here.' : many;
    }

    // ---------- the main chart, the read-out and what "More" copies ----------
    function statusText() {
      const m = M(), cm = CM(), ssd = st.tab === 'tpr' || st.tab === 'of' || (cm && ssdOf(m) !== ssdOf(cm)) ? '' : ' · SSD ' + fmt.sig(ssdOf(m), 4) + ' cm';
      return (cm ? shortName(m) + ' (solid) and ' + shortName(cm) + ' (dashed)' : shortName(m)) + ssd;
    }
    function drawMain() {
      const m = M(), cm = CM(), el = m.kind === 'electron', sizes = V.fieldSizes(m);
      BL.clear(readBox);
      readPanel.hidden = st.tab === 'iso';
      if (st.tab === 'iso') { drawIsoTab(); return; }
      stageFor('chart'); me.grid = null; wb.status(statusText());
      // with a comparison, or two directions, the line style tells the two apart; else the kit gives each curve its own
      const list = mainCurves(), paired = !!cm || (st.tab === 'prof' && axes().length > 1), series = list.map(c => ({ name: c.name, color: c.color, dash: c.dash || (paired ? [] : undefined), pts: c.pts })), one = list.length === 1 ? list[0] : null;
      let spec, head = [], rows = [], defs = '', xName = 'depth_cm', note = '';
      if (st.tab === 'pdd') {
        const marks = [];
        if (one) { const s = C.depthStats(one.pts); marks.push({ x: s.dmax, label: 'max' }); if (el) { marks.push({ x: s.r50, label: 'R50' }); marks.push({ x: s.rp, label: 'Rp' }); } }
        spec = { x: { label: 'Depth', name: 'depth', unit: 'cm', min: 0 }, y: { label: 'Dose (% of the maximum on the axis)', unit: '%', min: 0 }, series: series, marks: marks, label: 'Depth dose of ' + m.name, file: st.id + '-pdd' };
        head = el ? HEAD_E : HEAD_X; rows = list.map(c => V.depthRow(c.row, c.pts, el));
        note = 'Percentage depth dose on the axis in water, normalised to its own maximum.' + (st.ssd !== null ? ' SSD set to ' + st.ssd + ' cm for every curve.' : cm && ssdOf(m) !== ssdOf(cm) ? ' Each model is drawn at its own usual SSD.' : '');
        defs = el ? 'R100 is the depth of maximum; R90, R80 and R50 are the depths beyond it where the dose falls to that percentage; Rp is where the tangent through the steepest part of the fall-off meets the bremsstrahlung tail. Ē0 = 2.33 R50 is the usual estimate of the mean energy at the surface (R50 in cm, Ē0 in MeV).'
          : 'D5, D10 and D20 are percentages of the maximum. PDD20,10 is the ratio of the doses at 20 and 10 cm. TPR20,10 = 1.2661 PDD20,10 − 0.0595 is the usual conversion; it applies to a 10 × 10 cm field at SSD 100 cm in a beam with a flattening filter, and in any other case the number only shows how far the rule drifts.';
      } else if (st.tab === 'tpr') {
        spec = { x: { label: 'Depth', name: 'depth', unit: 'cm', min: 0 }, y: { label: 'TPR (1 at 10 cm deep)', min: 0 }, series: series, label: 'Tissue-phantom ratio of ' + m.name, file: st.id + '-tpr', empty: 'Tissue-phantom ratios are a photon-beam quantity. Electron beams are described by their ranges.' };
        head = ['Curve', 'TPR at 5 cm', 'at 10 cm', 'at 15 cm', 'at 20 cm', 'TPR<sub>20,10</sub>']; rows = list.map(c => [c.row].concat([5, 10, 15, 20].map(d => fix(C.interp(c.pts, d), 3)), [fix(C.interp(c.pts, 20) / C.interp(c.pts, 10), 3)]));
        note = el ? 'Tissue-phantom ratios are not defined for the electron models.' : 'Detector fixed at the isocentre distance, water added above it; each curve is 1 at 10 cm deep.';
        defs = 'TPR20,10 here is read straight from the curve of that field size. As a beam-quality index it is defined for the 10 × 10 cm field.';
      } else if (st.tab === 'prof') {
        spec = { x: { label: 'Off-axis position', name: 'position', unit: 'cm' }, y: { label: 'Dose (% of the axis at that depth)', unit: '%', min: 0 }, series: series, label: 'Profiles of ' + m.name, file: st.id + '-profiles' };
        const fff = list.some(c => c.m.fff);
        head = HEAD_P.concat(fff ? HEAD_F : []); rows = list.map(c => V.profRow(c.row, c.pts, fff)); xName = 'position_cm';
        note = 'Each profile is a percentage of the dose on the axis at its own depth.' + (V.hasAxis(m) ? '' : ' This model has one profile shape for both directions.');
        defs = DEFS_P + (fff ? DEFS_F : '') + DEFS_END;
      } else {
        let lo = Infinity, hi = -Infinity;
        for (const s of series) for (const p of s.pts) { if (p[1] < lo) lo = p[1]; if (p[1] > hi) hi = p[1]; }
        spec = { x: { label: 'Side of the square field', name: 'field', unit: 'cm', min: 0 }, y: { label: 'Relative to 10 × 10 cm', min: isFinite(lo) ? Math.floor(lo * 20 - 0.5) / 20 : 0, max: isFinite(hi) ? Math.ceil(hi * 20 + 0.5) / 20 : 1.2 }, series: series, marks: [{ x: 10, label: 'reference field' }], legendAlways: true, label: 'Output factors of ' + m.name, file: st.id + '-output-factors' };
        const at = sizes.filter(s => s >= 3 || el);
        head = ['Factor'].concat(at.map(s => s + ' × ' + s)); rows = list.map(c => [c.row].concat(at.map(s => fix(c.m[c.key](s), 3)))); xName = 'field_side_cm';
        note = el ? 'For an electron beam one output factor is used, relative to the 10 × 10 cm field: it is not split into a collimator and a phantom part.' : 'Scp is the dose per monitor unit relative to the 10 × 10 cm field at the same depth and distance; Sc is the part that comes from the treatment head, Sp = Scp ÷ Sc the part that comes from scatter in the water.';
      }
      // the guess that was locked in, as a diamond, while the beam and the set-up it was made for are drawn
      const G = me.guess;
      if (G && st.tab === 'pdd' && G.id === st.id && st.ssd === null && st.fs.indexOf(10) >= 0 && ux.predictMark) { const s = ux.predictMark(null, { x: G.at[0], y: G.at[1] }); if (s) series.push(Object.assign(s, { color: '--screen-ink', markerSize: P(6) })); }
      chart.set(spec);
      traceOn(list.length ? 'main' : '');
      wb.words(note);
      if (rows.length) { const t = table('beams-read-table', spec.label + ': the usual numbers', head, rows); t.table.classList.add('beams-tbl'); readBox.appendChild(t); }
      if (defs) readBox.appendChild(h('p', { class: 'small muted beams-prose', text: defs }));
      const s1 = one && st.tab === 'pdd' ? C.depthStats(one.pts) : null, tab = st.tab;
      me.said.main = s1 ? (el ? 'Depth dose of ' + m.name + ': R50 ' + fix(s1.r50, 2) + ' cm, Rp ' + fix(s1.rp, 2) + ' cm' : 'Depth dose of ' + m.name + ': dmax ' + fix(s1.dmax, 2) + ' cm, D10 ' + fix(s1.d10, 1) + ' per cent')
        : !list.length ? note : 'Chart updated: ' + list.length + (list.length === 1 ? ' curve' : ' curves') + ' of ' + m.name;
      exportAs(list.length ? 'the ' + (list.length === 1 ? 'curve' : list.length + ' curves') : '', 'beamline-' + st.id + (st.cmp ? '-' + st.cmp : '') + '-' + tab + '.tsv', () => C.tsv(xName, list.map(c => ({ name: (c.row || c.name) + (tab === 'pdd' || tab === 'prof' ? ' (%)' : ''), pts: c.pts }))));
      drawTiles();
    }

    // ---------- the isodose picture (the stage kit draws it) and the dose along its axis ----------
    const P = n => ux.px(n);
    // what the reader points at: a text in the status line; a cross on the picture when the keyboard or a finger placed it
    function readAt(x, y) {
      const g = me.grid; if (!g || !(x >= g.x0 - 1e-9 && x <= g.x1 + 1e-9 && y >= g.y0 - 1e-9 && y <= g.y1 + 1e-9)) return '';
      let v = NaN; try { v = g.at(x, y); } catch (e) { v = NaN; }
      return 'x ' + fix(x, 1) + ' cm, ' + (g.across ? 'y ' : 'depth ') + fix(y, 1) + ' cm: ' + fix(100 * v / g.norm, 1) + '%, ' + fix(v, 3) + ' cGy/MU';
    }
    function probeAt(wp, mark) {
      const t = readAt(wp[0], wp[1]), had = !!me.probe;
      probe.textContent = t || PROBE0;
      me.probe = mark && t ? [wp[0], wp[1]] : null;
      if (me.iso && (had || me.probe)) me.iso.redraw();
      return t;
    }
    function probeKey(ev) {
      const g = me.grid; if (!g || ev.ctrlKey || ev.metaKey || ev.altKey) return false;
      if (ev.key === 'Escape') { if (!me.probe) return false; probeAt([NaN, NaN]); return true; }
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key];
      if (!d) return false;
      const k = ev.shiftKey ? 2.5 : 0.5, p = me.probe || [0, g.across ? 0 : Math.min(10, g.y1)], keep = (v, a, b) => Math.max(a, Math.min(b, v));
      probeAt(me.probe ? [keep(p[0] + k * d[0], g.x0, g.x1), keep(p[1] + k * d[1], g.y0, g.y1)] : p, true);
      clearTimeout(me.sayT); me.sayT = setTimeout(() => { if (live === me && me.probe) ux.announce(probe.textContent); }, 500);
      return true;
    }
    // the room round the picture. Its two titles stand above it, or beside it where its height is what limits it (then the picture
    // is taller); the name of the x axis closes the row of its numbers
    const upName = g => (g && g.across ? 'y' : 'Depth') + ' (cm)';
    function isoPad() {
      const g = me.grid, s = me.iso, b = P(13) + 14, up = { l: P(34) + 10, r: P(58), t: P(24), b: b, side: false };
      if (!g || !s || !(s.w > 0)) return up;
      const w = t => s.textWidth(t, { size: 12 }), side = { l: up.l + w(upName(g)), r: Math.max(up.r, w('Dose (%)') + 18), t: P(8), b: b, side: true };
      return (s.h - side.t - b) * (g.x1 - g.x0) / (g.y1 - g.y0) <= s.w - side.l - side.r ? side : up;
    }
    function isoStage() {
      if (me.iso) return me.iso;
      me.iso = ux.stage(isoCan, { label: 'Isodose picture', keys: 'Arrow keys move the reading point, with Shift in larger steps. Plus and minus zoom.', world: { x0: -10, x1: 10, y0: 0, y1: 30 },
        pad: { get l() { return isoPad().l; }, get r() { return isoPad().r; }, get t() { return isoPad().t; }, get b() { return isoPad().b; } }, zoom: true, minH: 200, maxH: 1200, height: () => 1200,
        draw: (c, s) => paintIso(c, s), describe: () => isoWords(), onKey: probeKey,
        onPointer: (kind, wp, ev) => {
          const touch = ev && ev.pointerType && ev.pointerType !== 'mouse';
          if (kind === 'hover' && !touch) probeAt(wp); else if (kind === 'down' && touch) probeAt(wp, true); else if (kind === 'leave' && !touch) probeAt([NaN, NaN]);
          return false;
        } });
      me.stages.push(me.iso);
      me.isoTools = me.iso.tools('beams-iso');
      for (const b of me.isoTools) endEl.insertBefore(b, moreBtn);
      me.offKeys = ux.keys && ux.keys.describe ? ux.keys.describe({ id: 'beams-iso-keys', keys: ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'], label: 'Move the reading point on the isodose picture (with Shift, in larger steps); Escape takes it away', where: 'Beam models' }) : null;
      return me.iso;
    }
    function isoWords() {
      const g = me.grid, m = M(); if (!g) return '';
      return 'Isodose lines of the ' + m.name + ' model, ' + st.iso.fx + ' by ' + st.iso.fy + ' cm field, ' + (g.across ? 'across the beam at ' + fmt.sig(g.d, 3) + ' cm deep.' : 'along the beam, which enters from the top.') + (me.probe ? ' Reading point: ' + probe.textContent + '.' : '');
    }
    function drawIsoTab() {
      const m = M(), o = st.iso, el = m.kind === 'electron', lim = Math.max(...V.fieldSizes(m)), zmax = V.maxDepth(m);
      o.fx = Math.max(1, Math.min(lim, +o.fx || 10)); o.fy = Math.max(1, Math.min(lim, +o.fy || 10)); o.d = Math.max(0, Math.min(zmax, isFinite(+o.d) ? +o.d : 10));
      const g = me.grid = tryGrid(m, o), across = o.plane === 'across';
      stageFor(across ? 'iso-across' : 'iso-depth');
      wb.status(probe);
      const s = isoStage();
      for (const b of me.isoTools) b.hidden = !g;
      if (!g) {
        probe.textContent = 'This model did not return a dose for that field.'; me.said.main = probe.textContent; wb.words(probe.textContent); exportAs(''); traceOn('');
        axisChart.set({ x: { label: 'Depth', unit: 'cm' }, y: { label: 'Dose' }, series: [], empty: 'No dose for that field.', label: 'Dose along the axis' });
        setTiles('none', [], 0); s.redraw(); return;
      }
      s.setWorld({ x0: g.x0, x1: g.x1, y0: g.y0, y1: g.y1 });
      // a zoom belongs to the picture it was made on: another beam, field, plane or extent is shown whole
      const pic = [m.id, o.fx, o.fy, o.plane, g.x0, g.x1, g.y0, g.y1].join();
      if (me.pic !== pic) { if (me.pic && s.zoomed()) s.fit(); me.pic = pic; }
      const held = me.probe && readAt(me.probe[0], me.probe[1]);
      if (!held) me.probe = null;
      probe.textContent = held || PROBE0;
      wb.words((across ? 'Lines at ' + g.levels.join(', ') + '% of the dose on the axis at ' + fmt.sig(g.d, 3) + ' cm deep, seen along the beam.' : 'Lines every 10% of the maximum on the axis' + (el ? '; those at ' + ELECTRON_TAGS.slice(0, -1).join(', ') + ' and ' + ELECTRON_TAGS[ELECTRON_TAGS.length - 1] + '% are named.' : '.') + ' The beam enters from the top; field sizes are defined at the isocentre distance, ' + fmt.sig(m.sad, 4) + ' cm.')
        + ' Computed from the model’s dose per monitor unit on a ' + g.nx + ' × ' + g.ny + ' grid; lines are joined by straight-line interpolation.');
      // the row or the column of the same grid through the axis, as a curve
      const mid = (g.nx - 1) / 2, midY = (g.ny - 1) / 2, pts = [];
      if (across) for (let i = 0; i < g.nx; i++) pts.push([+(g.x0 + i * g.dx).toFixed(4), g.v[midY * g.nx + i]]);
      else for (let j = 0; j < g.ny; j++) pts.push([+(g.y0 + j * g.dy).toFixed(4), g.v[j * g.nx + mid]]);
      axisChart.set({ x: across ? { label: 'Off-axis position x', name: 'x', unit: 'cm', min: g.x0, max: g.x1 } : { label: 'Depth', name: 'depth', unit: 'cm', min: 0 }, y: { label: across ? 'Dose (% of the axis)' : 'Dose (% of the maximum)', name: 'dose', unit: '%', min: 0 },
        series: [{ name: across ? 'Dose through the axis' : 'Dose on the axis', color: '--ss1', pts: pts }], label: (across ? 'Dose across the field of ' : 'Dose along the axis of ') + m.name, file: st.id + '-isodose-axis' });
      traceOn(across ? 'across' : 'depth');
      // the numbers of the axis, in dose per monitor unit
      const opt = { fx: o.fx, fy: o.fy, ssd: ssdOf(m) }, ax = d => { try { return m.dose(0, 0, d, opt); } catch (e) { return NaN; } };
      const axis = V.depths(m).map(d => [d, ax(d)]), pk = C.dmax(axis), f = o.fx + ' × ' + o.fy + ' cm, SSD ' + ssdOf(m) + ' cm', tl = [];
      const T = (id, label, value, unit, sub) => tl.push({ id: 'beams-iso-' + id, label: label, value: value, unit: unit, sub: sub });
      if (el) T('r50', 'R50 on the axis', fix(C.depthAt(axis, 0.5), 2), 'cm', f); else T('d10', 'On the axis at 10 cm', fix(ax(10), 3), 'cGy/MU', f);
      T('max', 'Maximum on the axis', fix(pk.v, 3), 'cGy/MU', 'dose per monitor unit');
      T('dmax', 'Depth of maximum', fix(pk.x, 2), 'cm', 'below the surface');
      if (!el) for (const d of [5, 20]) T('d' + d, 'On the axis at ' + d + ' cm', fix(ax(d), 3), 'cGy/MU', fix(100 * ax(d) / pk.v, 1) + '% of the maximum');
      if (across) T('plane', '100% in this plane', fix(g.norm, 3), 'cGy/MU', 'on the axis, ' + fmt.sig(g.d, 3) + ' cm deep');
      setTiles('iso-' + (el ? 'e' : 'p') + (across ? '-across' : ''), tl, 0);
      exportAs('the dose grid, cGy per MU', 'beamline-' + st.id + '-isodose-cGy-per-MU.tsv', () => gridText(g));
      me.said.main = 'Isodose picture drawn for ' + m.name + ': ' + (el ? 'R50 on the axis ' + tl[0].value + ' cm' : tl[0].value + ' cGy per MU on the axis at 10 cm');
      s.redraw();
    }
    function gridText(g) {
      const rows = [], stepX = Math.max(1, Math.round(0.5 / g.dx)), stepY = Math.max(1, Math.round(0.5 / g.dy)), head = [g.across ? 'y_cm \\ x_cm' : 'depth_cm \\ x_cm'];
      for (let i = 0; i < g.nx; i += stepX) head.push(String(+(g.x0 + i * g.dx).toFixed(2)));
      rows.push(head.join('\t'));
      for (let j = 0; j < g.ny; j += stepY) { const r = [String(+(g.y0 + j * g.dy).toFixed(2))]; for (let i = 0; i < g.nx; i += stepX) r.push(String(+(g.v[j * g.nx + i] * g.norm / 100).toPrecision(5))); rows.push(r.join('\t')); }
      return rows.join('\n') + '\n';
    }
    function tryGrid(m, o) { try { const g = V.isoGrid(m, { fx: o.fx, fy: o.fy, ssd: ssdOf(m), plane: o.plane, d: o.d }); return g.norm > 0 ? g : null; } catch (e) { return null; } }
    function paintIso(c, s) {
      const g = me.grid;
      if (!g || st.tab !== 'iso') return;
      const map = ux.colormap('dose'), tl = s.toScreen(g.x0, g.y0), br = s.toScreen(g.x1, g.y1), pd = isoPad();
      // the part of the picture in view: the axes, the colour bar and the labels stay outside it when it is zoomed
      const L0 = Math.max(tl[0], pd.l), R0 = Math.min(br[0], s.w - pd.r), T0 = Math.max(tl[1], pd.t), B0 = Math.min(br[1], s.h - pd.b);
      if (!(R0 > L0 && B0 > T0)) return;
      const inside = (x, y) => x >= L0 && x <= R0 && y >= T0 && y <= B0;
      c.save(); c.beginPath(); c.rect(L0, T0, R0 - L0, B0 - T0); c.clip();
      s.image(g, map, { min: 0, max: 110, alpha: t => Math.min(0.9, 0.18 + 1.1 * t) });
      s.isolines(g, g.levels, { width: L => (L === 50 ? 2 : 1.4), halo: true });
      // labels: where each line crosses the axis (along the beam) or the x axis (across it)
      const mid = (g.nx - 1) / 2, midY = (g.ny - 1) / 2;
      let last = -99;
      const el = M().kind === 'electron' && !g.across, tag = (L, x, y, align) => {      // a label wholly inside the picture
        const w = s.textWidth(L + '%', { size: 12, mono: true }), x0 = Math.max(L0 + 3, Math.min(R0 - 3 - w, align === 'right' ? x - w : x));
        s.text(L + '%', x0, Math.max(T0 + P(11), Math.min(B0 - 4, y)), { size: 12, mono: true, color: ux.isoColor(L) });
      };
      // an electron beam's lines lie close together: three of them are named at the side, each at the end of its own short line
      if (el) {
        const at = Math.round(mid + 0.3 * st.iso.fx / g.dx), found = [];
        for (const L of ELECTRON_TAGS) { const line = []; for (let j = 0; j < g.ny; j++) line.push([g.y0 + j * g.dy, g.v[j * g.nx + at]]); const z = C.depthAt(line, L, { abs: true }); if (!isFinite(z)) continue; const p = s.toScreen(g.x0 + at * g.dx, z); if (inside(p[0], p[1])) found.push({ L: L, x: p[0], y: p[1] }); }
        const wide = s.textWidth('90%', { size: 12, mono: true }), x = R0 - 5 - wide, gap = P(16), first = found.length ? Math.max(T0 + P(8), Math.min(B0 - P(8) - gap * (found.length - 1), found.reduce((a, q) => a + q.y, 0) / found.length - gap * (found.length - 1) / 2)) : 0;
        found.forEach((q, i) => {
          const y = first + i * gap;
          for (const w of [[3.5, BL.css('--screen')], [1.3, BL.css('--screen-ink')]]) { c.lineWidth = w[0]; c.strokeStyle = c.fillStyle = w[1]; c.beginPath(); c.moveTo(q.x, q.y); c.lineTo(x - 4, y); c.stroke(); c.beginPath(); c.arc(q.x, q.y, w[0] > 2 ? 3.5 : 2.2, 0, 2 * Math.PI); c.fill(); }
          tag(q.L, x, y + P(4), 'left');
        });
      }
      for (const L of el ? [] : g.levels) {
        let px, py, align;
        if (g.across) { const line = []; for (let i = mid; i < g.nx; i++) line.push([g.x0 + i * g.dx, g.v[midY * g.nx + i]]); const xc = crossFrom(line, 0, L, 1); if (!isFinite(xc)) continue; const p = s.toScreen(xc, 0); if (!inside(p[0], p[1])) continue; px = p[0] - 4; py = p[1] - 8; if (Math.abs(px - last) < P(34)) continue; align = 'right'; }
        else { const line = []; for (let j = 0; j < g.ny; j++) line.push([g.y0 + j * g.dy, g.v[j * g.nx + mid]]); const zc = C.depthAt(line, L, { abs: true }); if (!isFinite(zc) || zc > g.y1 - 0.2) continue; const p = s.toScreen(0, zc); if (!inside(p[0], p[1])) continue; px = p[0] + 6; py = p[1] - 5; if (Math.abs(py - last) < P(14)) continue; align = 'left'; }
        if (py - P(10) < T0) py += P(17);                      // no room above the line: the label goes below it
        last = g.across ? px : py;
        tag(L, px, py, align);
      }
      // the axes give the scale; the bar is drawn only where it and its lettering stand clear
      if (R0 - L0 >= P(180) && B0 - T0 >= P(100)) s.scaleBar({ x: L0 + 10, y: B0 - 12, maxPx: Math.min(90, (R0 - L0) / 3) });
      if (me.probe) {
        const q = s.toScreen(me.probe[0], me.probe[1]);
        for (const w of [[4, BL.css('--screen')], [1.5, BL.css('--screen-datum')]]) {
          c.lineWidth = w[0]; c.strokeStyle = w[1]; c.beginPath();
          for (const a of [[-1, 0], [1, 0], [0, -1], [0, 1]]) { c.moveTo(q[0] + 5 * a[0], q[1] + 5 * a[1]); c.lineTo(q[0] + 14 * a[0], q[1] + 14 * a[1]); }
          c.moveTo(q[0] + 5, q[1]); c.arc(q[0], q[1], 5, 0, 2 * Math.PI); c.stroke();
        }
      }
      c.restore();
      c.strokeStyle = BL.css('--screen-line'); c.lineWidth = 1; c.strokeRect(Math.round(L0) + 0.5, Math.round(T0) + 0.5, Math.round(R0 - L0) - 1, Math.round(B0 - T0) - 1);
      const a = s.toWorld(L0, T0), b = s.toWorld(R0, B0), stepFor = (span, px, room) => { for (const q of [0.5, 1, 2, 5, 10, 20]) if (px * q / span >= room) return q; return 20; };
      s.axis({ edge: 'bottom', from: a[0], to: b[0], step: stepFor(b[0] - a[0], R0 - L0, P(30)), world: v => [s.toScreen(v, 0)[0], B0] });
      s.text('x (cm)', R0 + P(16), B0 + 9, { size: 12, baseline: 'top', color: BL.css('--screen-dim'), halo: false });
      s.axis({ edge: 'left', from: a[1], to: b[1], step: stepFor(b[1] - a[1], B0 - T0, P(26)), world: v => [L0, s.toScreen(0, v)[1]] });
      const dim = { size: 12, color: BL.css('--screen-dim'), halo: false }, ty = pd.side ? T0 + P(10) : T0 - P(10), by = T0 + P(pd.side ? 22 : 8);
      s.text(upName(g), pd.side ? L0 - P(34) : Math.max(6, L0 - P(34)), ty, Object.assign({ align: pd.side ? 'right' : 'left' }, dim));
      s.colorBar(map, { x: Math.round(R0 + 14), y: by, w: 10, h: Math.max(40, Math.min(170, B0 - by - P(8))), min: 0, max: 110, ticks: [0, 50, 100] });
      s.text('Dose (%)', Math.min(R0 + 12, s.w - s.textWidth('Dose (%)', { size: 12 }) - 4), ty, dim);
    }

    // ---------- tiles: made once for each kind, then only their values change ----------
    let tileKind = '', tileEls = {};
    function setTiles(kind, list, lead) {
      if (kind !== tileKind) { tileKind = kind; tileEls = {}; wb.strip.set(list.map(t => (tileEls[t.id] = ux.tile(t))), { lead: lead }); return; }
      for (const t of list) tileEls[t.id].update({ value: t.value, unit: t.unit, sub: t.sub, state: t.state || '', stateLabel: t.stateLabel || '' });
    }
    // the model's own numbers at 10 x 10 cm; the one the prediction asks for stands second, so that the largest number is not its answer
    function drawTiles() {
      const m = M(), q = m.quality || {}, el = m.kind === 'electron', nRows = Array.isArray(m.check) ? m.check.length : 0, list = [], ssd = 'SSD ' + fmt.sig(m.ssd0, 4) + ' cm';
      let s = null; try { s = C.depthStats(V.pdd(m, 10, m.ssd0)); } catch (e) { s = null; }
      const t = (id, label, value, unit, sub) => list.push({ id: 'beams-tile-' + id, label: label, value: value, unit: unit, sub: sub });
      if (el) {
        t('rp', 'Practical range', s ? fix(s.rp, 2) : null, 'cm', isFinite(q.Rp) ? 'stated ' + fix(q.Rp, 2) + ' cm' : ssd);
        t('r50', 'R50, 10 × 10 cm', s ? fix(s.r50, 2) : null, 'cm', ssd + (isFinite(q.R50) ? '; stated ' + fix(q.R50, 2) + ' cm' : ''));
        t('e0', 'Mean energy at the surface', s ? fix(2.33 * s.r50, 1) : null, 'MeV', 'Ē0 = 2.33 R50');
        t('dmax', 'Depth of maximum', s ? fix(s.dmax, 2) : null, 'cm', '10 × 10 cm, ' + ssd);
      } else {
        t('dmax', 'Depth of maximum', s ? fix(s.dmax, 2) : null, 'cm', '10 × 10, ' + ssd);
        t('d10', 'Dose at 10 cm', s ? fix(s.d10, 1) : null, '%', '10 × 10, ' + ssd);
        t('tpr', 'TPR 20,10', isFinite(q.tpr2010) ? fix(q.tpr2010, 3) : null, '', 'as stated by the model');
        t('ssd', 'Usual SSD', fmt.sig(m.ssd0, 4), 'cm', 'source to axis ' + fmt.sig(m.sad, 4) + ' cm');
      }
      list.push({ id: 'beams-tile-check', label: 'Validation rows', value: String(nRows), sub: nRows ? 'published values' : 'typical values only', state: nRows ? '' : 'warn', stateLabel: nRows ? '' : 'None' });
      setTiles(el ? 'e' : 'p', list, 0);
    }

    // ---------- model summary, validation ----------
    function drawSummary() {
      const m = M(), q = m.quality || {}, cal = m.cal || {}, el = m.kind === 'electron', fam = V.family(m), nRows = Array.isArray(m.check) ? m.check.length : 0;
      BL.clear(sum);
      sum.appendChild(h('div', null, h('div', { class: 'legend', text: 'Model' }), h('h3', { id: 'beams-name', text: m.name })));
      sum.appendChild(h('div', { class: 'row' }, ux.badge(el ? 'Electrons' : 'Photons', 'accent'), m.fff ? ux.badge('No flattening filter', '') : null, m.B ? ux.badge(fmt.sig(m.B, 3) + ' T', '') : null,
        nRows ? ux.badge(nRows + (nRows === 1 ? ' validation row' : ' validation rows'), 'good') : ux.badge('No validation rows', 'warn')));
      const kv = [['Machine', m.machine || 'Generic machine'], ['Nominal energy', fam === 'cobalt' ? fmt.sig(m.nominal, 3) + ' MeV mean photon energy' : fmt.sig(m.nominal, 3) + (el ? ' MeV' : ' MV')],
        ['Source to axis distance', fmt.sig(m.sad, 4) + ' cm'], ['Usual SSD', fmt.sig(m.ssd0, 4) + ' cm'], ['Magnetic field', m.B ? fmt.sig(m.B, 3) + ' T' : 'none']];
      if (el) kv.push(['R<sub>50</sub>', fix(q.R50, 2) + ' cm'], ['R<sub>p</sub>', fix(q.Rp, 2) + ' cm'], ['Mean energy at the surface, Ē<sub>0</sub>', fix(q.E0, 1) + ' MeV']);
      else kv.push(['TPR<sub>20,10</sub>', fix(q.tpr2010, 3)], ['%dd(10)<sub>x</sub>', fix(q.dd10x, 1) + '%']);
      let dm = NaN; try { dm = +m.dmax(10); } catch (e) { dm = NaN; }
      kv.push(['Depth of maximum, 10 × 10 cm', fix(dm, 2) + ' cm']);
      sum.appendChild(h('dl', { class: 'kv beams-kv', id: 'beams-kv' }, kv.map(r => [h('dt', { html: r[0] }), h('dd', { text: r[1] })])));
      let at = NaN; try { at = m.dose(0, 0, cal.depth, { fx: cal.fs, fy: cal.fs, ssd: cal.ssd }); } catch (e) { at = NaN; }
      sum.appendChild(h('div', null, h('div', { class: 'legend', text: 'Calibration' }), h('p', { class: 'small', id: 'beams-cal', text: isFinite(cal.depth) ? '1 MU gives 1 cGy on the axis at ' + fmt.sig(cal.depth, 3) + ' cm deep in water, SSD ' + fmt.sig(cal.ssd, 4) + ' cm, ' + cal.fs + ' × ' + cal.fs + ' cm field. The model returns ' + fix(at, 3) + ' cGy/MU there.' : 'This model does not state its calibration condition.' })));
      sum.appendChild(h('div', null, h('div', { class: 'legend', text: 'Matched to' }), h('p', { class: 'small', id: 'beams-matched', text: m.matched || 'This model does not say what it is matched to. Treat it as a stand-in with typical values.' })));
      const refs = (m.refs || []).map(k => { const key = Array.isArray(k) ? k[0] : k, where = Array.isArray(k) ? k[1] : '', r = BL.REFS[key]; return h('li', null, r && r.cite ? r.cite + (where ? ' (' + where + ')' : '') : 'The reference “' + key + '” is not in this build’s reading list.'); });
      sum.appendChild(h('div', null, h('div', { class: 'legend', text: 'References' }), refs.length ? h('ul', { class: 'beams-refs', id: 'beams-refs' }, refs) : h('p', { class: 'small muted', id: 'beams-refs', text: 'No references are listed for this model.' })));
      if (m.spectrum && BL.SPECTRA && BL.SPECTRA[m.spectrum]) sum.appendChild(h('p', { class: 'small muted', text: 'On the Monte Carlo bench this beam uses the spectrum “' + BL.SPECTRA[m.spectrum].name + '”.' }));
    }
    function citeText(key) { const r = key && BL.REFS[key]; return r && r.cite ? r.cite : (key ? String(key) : 'No source given'); }
    function drawCheck() {
      const m = M(), el = m.kind === 'electron', q = m.quality || {}, rows = Array.isArray(m.check) ? m.check : [];
      BL.clear(val);
      if (rows.length) {
        let worst = 0;
        const body = rows.map(r => {
          let mod = NaN; try { mod = typeof r.model === 'function' ? +r.model(m) : +r.model; } catch (e) { mod = NaN; }
          const pub = typeof r.published === 'number' ? r.published : parseFloat(r.published), ok = isFinite(pub) && isFinite(mod), diff = mod - pub, rel = ok && pub !== 0 ? 100 * diff / Math.abs(pub) : NaN;
          if (isFinite(rel) && Math.abs(rel) > worst) worst = Math.abs(rel);
          const src = h('div', null, citeText(r.cite), r.read === false ? h('div', null, ux.badge('Source not read: typical value', 'warn')) : r.read && r.read !== true ? h('div', { class: 'muted', text: String(r.read) }) : null);
          return [String(r.what || ''), String(r.conditions || ''), isFinite(pub) ? withUnit(fmt.sig(pub, 4), r.unit) : String(r.published === undefined ? '–' : r.published), withUnit(isFinite(mod) ? fmt.sig(mod, 4) : '–', r.unit),
            ok ? withUnit(sign(diff, Math.abs(diff) >= 1 ? 2 : 3), r.unit === '%' ? ' points' : r.unit) : '–', isFinite(rel) ? sign(rel, 1) + '%' : '–', src];
        });
        val.appendChild(table('beams-check-table', 'Published values against the model', ['Quantity', 'Conditions', 'Published', 'Model', 'Difference', 'Relative', 'Source'], body, [1, 6]));
        val.appendChild(h('p', { class: 'small muted', id: 'beams-check-worst', text: rows.length + (rows.length === 1 ? ' row' : ' rows') + '. Largest relative difference: ' + fix(worst, 1) + '%. Difference is model minus published; where the unit is a percentage it is in percentage points.' }));
      } else val.appendChild(ux.callout('warn', h('p', { id: 'beams-check-none', text: 'This model carries no validation rows in this build. Its curves are smooth stand-ins with typical values: use them to learn the shapes, not as reference data.' })));
      // what the model states against what its own curves give, worked out now
      const own = [];
      try {
        if (el) {
          const s = C.depthStats(V.pdd(m, 10, m.ssd0));
          own.push(['R<sub>50</sub>, cm', q.R50, s.r50, 2], ['R<sub>p</sub>, cm', q.Rp, s.rp, 2], ['Ē<sub>0</sub> = 2.33 R<sub>50</sub>, MeV', q.E0, 2.33 * s.r50, 2]);
        } else {
          const s = C.depthStats(V.pdd(m, 10, m.ssd0)), t = V.tpr(m, 10);
          own.push(['TPR<sub>20,10</sub>, from the model’s TPR curve', q.tpr2010, C.interp(t, 20) / C.interp(t, 10), 3], ['TPR<sub>20,10</sub>, from 1.2661 PDD<sub>20,10</sub> − 0.0595 at SSD ' + fmt.sig(m.ssd0, 4) + ' cm', q.tpr2010, s.tpr2010, 3], ['%dd(10) of the depth dose, 10 × 10 cm, SSD ' + fmt.sig(m.ssd0, 4) + ' cm (stated: %dd(10)<sub>x</sub>)', q.dd10x, s.d10, 1]);
        }
      } catch (e) { /* a model that fails here simply has no rows */ }
      if (own.length) {
        val.appendChild(h('div', { class: 'legend', text: 'Stated in the model against its own curves' }));
        val.appendChild(table('beams-own-table', 'Stated values against the model’s own curves', ['Quantity', 'Stated', 'From the curves', 'Difference'], own.map(r => [h('span', { html: r[0] }), fix(r[1], r[3]), fix(r[2], r[3]), sign(r[2] - r[1], r[3])]), [0]));
        val.appendChild(h('p', { class: 'small muted beams-prose', text: el ? 'Worked out now from the 10 × 10 cm depth dose at the usual SSD.' : 'Worked out now from the 10 × 10 cm curves. The conversion from PDD to TPR is defined at SSD 100 cm, and %dd(10)x leaves out electron contamination, so small differences at 10 MV and above, and for a machine with another SSD, are expected.' }));
      }
    }

    // ---------- your own data ----------
    const active = () => ses.curves.find(c => c.id === ses.active) || null;
    // a message of the import panel: shown there, and said once (a fault at once, the rest with the result of the redraw)
    function say(text, bad) { me.msg = text; me.bad = !!bad; if (bad) ux.announce(text); else me.saidMsg = text; }
    function addCurve(text, name) {
      const p = C.parseTable(text);
      if (p.rows.length < 3) { say(String(text || '').trim() ? 'No table of numbers was found: ' + p.lines + (p.lines === 1 ? ' line' : ' lines') + ' read, ' + p.rows.length + ' with two numbers. Each row needs a depth or position and a dose.' : 'Paste a curve first, or choose a file.', true); drawImport(); return false; }
      let span = 0, neg = false;
      for (const r of p.rows) { if (Math.abs(r[0]) > span) span = Math.abs(r[0]); if (r[0] < 0) neg = true; }
      const d = st.imp, unit = p.unit || (span > 45 ? 'mm' : 'cm'), kind = neg ? 'prof' : d.kind;
      const c = { id: 'c' + (++ses.n), name: name || 'Pasted curve ' + ses.n, kind: kind, rows: p.rows.map(r => r.slice(0, 8)), cols: Math.min(8, p.cols), col: 1, unit: unit,
        norm: kind === 'prof' ? 'at' : d.kind === 'pdd' ? d.norm : 'max', at: kind === 'prof' ? 0 : d.at, fs: d.fs, ssd: d.ssd, depth: d.depth, axis: d.axis, centre: false };
      if (kind === 'prof' && d.kind === 'prof') { c.norm = d.norm; c.at = d.norm === 'at' ? d.at : 0; c.centre = !!d.centre; }
      ses.curves.push(c); ses.active = c.id; d.kind = kind;
      const SEP = { tab: 'tabs', semicolon: 'semicolons', comma: 'commas', space: 'spaces' };
      say('Read ' + p.rows.length + ' rows in ' + p.cols + ' columns, separated by ' + SEP[p.sep] + (p.decimal === 'comma' ? ', with decimal commas' : '') + '. ' + (p.skipped ? p.skipped + (p.skipped === 1 ? ' line' : ' lines') + ' without two numbers skipped. ' : '') +
        'Positions taken as ' + unit + (p.unit ? ' (from the heading)' : span > 45 ? ' (values above 45)' : '') + (neg && d.kind !== kind ? '; negative positions, so it is treated as a profile' : '') + '.' + (p.truncated ? ' Only the first 20,000 rows were kept.' : ''), false);
      draw('own');
      return true;
    }
    V.addCurve = addCurve;
    V.addResult = fromResult;
    function setImp(key, value) { const c = active(); if (c) c[key] = value; st.imp[key] = value; draw('own'); }
    // An imported curve and the model curve it is compared with, both treated the same way.
    function matchUp(c, m) {
      const data = C.prepare(c.rows, { col: c.col, unit: c.unit, norm: c.norm, at: c.at, centre: c.kind === 'prof' && c.centre });
      const ssd = c.ssd !== null && isFinite(c.ssd) ? c.ssd : m.ssd0;
      let raw;
      if (c.kind === 'prof') { let span = 0; for (const p of data) span = Math.max(span, Math.abs(p[0])); raw = V.profile(m, c.fs, c.depth, ssd, c.axis, Math.min(60, Math.max(V.halfSpan(m, c.fs, c.depth, ssd), Math.ceil(span + 1)))); }
      else raw = V.pdd(m, c.fs, ssd);
      const model = C.normalise(raw, c.norm, c.at), lo = model.length ? model[0][0] : 0, hi = model.length ? model[model.length - 1][0] : 0;
      return { data: data, model: model, inside: data.filter(p => p[0] >= lo && p[0] <= hi), ssd: ssd,
        what: shortName(m) + ', ' + c.fs + ' × ' + c.fs + ' cm, SSD ' + ssd + ' cm' + (c.kind === 'prof' ? ', ' + fmt.sig(c.depth, 3) + ' cm deep' : '') };
    }
    V.matchUp = matchUp;
    function refocus(e) { try { if (e) e.focus({ preventScroll: true }); } catch (err) { /* focus is a nicety */ } }
    function drawList() {
      const key = JSON.stringify([ses.active, ses.curves.map(c => [c.id, c.name, c.kind])]);
      if (key === me.listKey) return;
      me.listKey = key;
      const a = document.activeElement, held = !!a && impList.contains(a), was = held ? String(a.id) : '';
      BL.clear(impList);
      impList.hidden = !ses.curves.length;
      if (ses.curves.length) {
        const list = h('div', { class: 'beams-list', id: 'beams-imp-list' });
        for (const x of ses.curves) list.appendChild(h('div', { 'aria-current': String(x.id === ses.active) },
          h('span', { class: 'beams-list-name', text: x.name }), h('span', { class: 'small muted', text: (x.kind === 'prof' ? 'profile' : 'depth dose') + ', ' + x.rows.length + ' points' }),
          x.id === ses.active ? ux.badge('Shown', 'accent') : ux.button({ id: 'beams-imp-sel-' + x.id, label: 'Show', size: 'small', ariaLabel: 'Show ' + x.name, onClick: () => { ses.active = x.id; draw('own'); } }),
          ux.button({ id: 'beams-imp-rm-' + x.id, label: 'Remove', size: 'small', kind: 'danger', ariaLabel: 'Remove ' + x.name, onClick: () => { ses.curves = ses.curves.filter(y => y !== x); if (ses.active === x.id) ses.active = ses.curves.length ? ses.curves[ses.curves.length - 1].id : null; say('Removed “' + x.name + '”.', false); draw('own'); } })));
        impList.appendChild(h('div', { class: 'beams-part' }, h('div', { class: 'legend', text: 'Curves held in this page' }), list));
      }
      // the button that was pressed may be gone: the focus goes to its neighbour in the list, or to the text box
      if (held) refocus(BL.$(was) || BL.$(was.replace('-sel-', '-rm-')) || (ses.active && BL.$('beams-imp-rm-' + ses.active)) || impText);
    }
    // the choices for reading and comparing a curve: made once for each model, then only their values change
    let K = null, impFor = '';
    function makeImpCtl(m, d) {
      const G = st.gam, own = fn => v => { fn(v); draw('own'); }, setNum = k => v => { if (v !== null) setImp(k, v); else draw('own'); }, setG = k => own(v => { if (v !== null) st.gam[k] = v; });
      K = {}; BL.clear(impCtl);
      K.keep = ux.toggle({ id: 'beams-imp-keep', label: 'Keep on this device', check: true, value: !!st.keep, onChange: v => { st.keep = v; say(st.keep ? 'Imported curves are now saved in this browser’s storage on this device, until you remove them or untick the box.' : 'Imported curves are no longer saved: they will be gone when the page is closed or reloaded.', false); draw('own'); } });
      K.clear = ux.button({ id: 'beams-imp-clear', label: 'Clear my data', icon: 'close', size: 'small', kind: 'danger', title: 'Remove every imported curve from this page and from this browser’s storage', onClick: () => { ses.curves = []; ses.active = null; setText(''); say('All imported curves removed' + (st.keep ? ', here and from this browser’s storage.' : '.'), false); draw('own'); refocus(impText); } });
      impCtl.appendChild(h('div', { class: 'row' }, K.keep, K.clear));
      // how to read the curve
      K.kind = pick('beams-imp-kind', 'The curve is a', [['pdd', 'Depth dose'], ['prof', 'Profile']], d.kind, own(v => { const c = active(), f = v === 'prof', to = { kind: v, norm: f ? 'at' : 'max', at: f ? 0 : 10 }; if (c) Object.assign(c, to); Object.assign(st.imp, to); }));
      K.unit = pick('beams-imp-unit', 'Positions are in', [['cm', 'cm'], ['mm', 'mm']], d.unit, v => setImp('unit', v));
      K.col = ux.select({ id: 'beams-imp-col', label: 'Dose is in', items: [['1', 'Column 2']], value: '1', onChange: own(v => { const c = active(); if (c) c.col = +v; }) });
      K.norm = pick('beams-imp-norm', 'Normalise', [['max', 'To the maximum'], ['at', 'At one point'], ['none', 'Leave as it is']], d.norm, v => setImp('norm', v));
      K.at = number('beams-imp-at', '100% at depth or position', d.at, 'cm', { min: -60, max: 60, step: 0.5 }, setNum('at'));
      K.centre = ux.toggle({ id: 'beams-imp-centre', label: 'Centre it on its own half-height width', check: true, value: !!d.centre, onChange: v => setImp('centre', v) });
      impCtl.appendChild(h('div', { class: 'beams-row' }, K.kind, K.unit, K.col, K.norm, K.at, K.centre));
      // what to compare it with
      K.fs = number('beams-imp-fs', 'Model field, side', d.fs, 'cm', { min: 1, max: Math.max(...V.fieldSizes(m)), step: 1 }, setNum('fs'));
      K.ssd = number('beams-imp-ssd', 'Model SSD', m.ssd0, 'cm', { min: 50, max: 250, step: 1 }, v => setImp('ssd', v === null || v === m.ssd0 ? null : v));
      K.depth = number('beams-imp-depth', 'Model depth', d.depth, 'cm', { min: 0, max: V.maxDepth(m), step: 0.5 }, setNum('depth'));
      K.axis = pick('beams-imp-axis', 'Direction', [['x', 'Across (x)'], ['y', 'Along (y)']], d.axis === 'y' ? 'y' : 'x', v => setImp('axis', v));
      impCtl.appendChild(h('div', { class: 'beams-part' }, h('div', { class: 'legend', text: 'Compare with the ' + m.name + ' model at' }), h('div', { class: 'beams-row' }, K.fs, K.ssd, K.depth, K.axis)));
      K.dd = number('beams-gam-dd', 'Dose criterion', G.dd, '%', { min: 0.1, max: 20, step: 0.5 }, setG('dd'));
      K.dta = number('beams-gam-dta', 'Distance criterion', G.dta, 'mm', { min: 0, max: 20, step: 0.5 }, setG('dta'));
      K.mode = pick('beams-gam-mode', 'Dose criterion is a share of', [['global', 'The maximum (global)'], ['local', 'The local dose']], G.local ? 'local' : 'global', own(v => { st.gam.local = v === 'local'; }));
      K.cut = number('beams-gam-cut', 'Leave out below', G.cut, '%', { min: 0, max: 90, step: 5 }, setG('cut'));
      impCtl.appendChild(h('div', { class: 'beams-part' }, h('div', { class: 'legend', text: 'Gamma test' }), h('div', { class: 'beams-row' }, K.dd, K.dta, K.mode, K.cut)));
    }
    let colCount = 0;
    function drawImpCtl(m, c, d, prof) {
      const G = st.gam, cols = c ? c.cols : 0;
      if (impFor !== m.id) { impFor = m.id; colCount = 0; makeImpCtl(m, d); }
      if (cols > 2 && colCount !== cols) { colCount = cols; const items = []; for (let k = 1; k < cols; k++) items.push([String(k), 'Column ' + (k + 1)]); K.col.setItems(items); }
      const now = { keep: !!st.keep, kind: d.kind, unit: d.unit, col: String(c ? c.col : 1), norm: d.norm, at: d.at, centre: !!d.centre, fs: d.fs, ssd: d.ssd !== null && isFinite(d.ssd) ? d.ssd : m.ssd0, depth: d.depth, axis: d.axis === 'y' ? 'y' : 'x', dd: G.dd, dta: G.dta, mode: G.local ? 'local' : 'global', cut: G.cut };
      for (const k of Object.keys(now)) if (JSON.stringify(K[k].value) !== JSON.stringify(now[k])) K[k].set(now[k]);
      K.clear.hidden = !ses.curves.length; K.col.hidden = !(cols > 2); K.at.hidden = d.norm !== 'at'; K.centre.hidden = !prof; K.depth.hidden = !prof; K.axis.hidden = !(prof && V.hasAxis(m));
    }
    function drawImport() {
      const m = M(), c = active(), d = c || st.imp, prof = d.kind === 'prof', G = st.gam;
      impMsg.textContent = me.msg || ''; impMsg.hidden = !me.msg; impMsg.className = 'small ' + (me.bad ? 'beams-bad' : 'muted');
      BL.clear(impOut); me.said.own = '';
      drawList(); drawImpCtl(m, c, d, prof);
      // results: your curve over the model with the difference beneath, the gamma index, the numbers
      const xl = prof ? 'Off-axis position' : 'Depth', xn = prof ? 'position' : 'depth', unitY = d.norm === 'none' ? 'Dose (as imported)' : prof && d.norm === 'at' ? 'Dose (% of the value at ' + fmt.sig(d.at, 3) + ' cm)' : d.norm === 'at' ? 'Dose (% of the value at ' + fmt.sig(d.at, 3) + ' cm deep)' : 'Dose (% of the maximum)';
      if (!c) {
        chA.set({ x: { label: xl, unit: 'cm' }, y: { label: unitY }, series: [], empty: 'Paste a curve or choose a file to see it over the model.', label: 'Your data over the model' });
        boxG.hidden = true;
        return;
      }
      const u = matchUp(c, m), cmp = C.compare(u.inside, u.model), gm = C.gamma1d(u.inside, u.model, { dd: G.dd, dta: G.dta / 10, local: G.local, cut: G.cut });
      me.match = { u: u, cmp: cmp, gamma: gm };
      W3.step('beams-import', 0);
      if (isFinite(gm.pass)) { const ok = gm.pass >= 0.95; if (ok) { W3.step('beams-import', 1); } W3.done('beams-import', { stars: ok ? (G.dd <= 1 && G.dta <= 1 ? 3 : G.dd <= 2 && G.dta <= 2 ? 2 : 1) : 1, value: 100 * gm.pass, unit: '% pass', note: fix(100 * gm.pass, 1) + '% at ' + G.dd + '% / ' + G.dta + ' mm' }); }
      const pu = d.norm === 'none' ? '' : '%';
      chA.set({ x: { label: xl, name: xn, unit: 'cm', min: prof ? undefined : 0 }, y: { label: unitY, min: 0 }, legendAlways: true, label: 'Your data over the model', file: 'my-data-over-' + st.id,
        series: [{ name: 'Model: ' + u.what, color: '--s1', pts: u.model }, { name: 'Your data: ' + c.name, color: '--s2', dash: [5, 3], markers: u.data.length <= 80 ? 'circle' : false, markerSize: 2.6, pts: u.data }],
        diff: cmp.pts && cmp.pts.length ? { label: 'Your data minus the model', name: 'difference', unit: pu, series: [{ name: 'Difference', color: '--s2', pts: cmp.pts }] } : undefined,
        empty: 'No points could be read from this curve with these settings.' });
      const x0 = u.inside.length ? u.inside[0][0] : 0, x1 = u.inside.length ? u.inside[u.inside.length - 1][0] : 1;
      boxG.hidden = false;
      chG.set({ x: { label: xl, name: xn, unit: 'cm', min: x0, max: x1 }, y: { name: 'gamma', label: 'Gamma, ' + G.dd + '% / ' + G.dta + ' mm, ' + (G.local ? 'local' : 'global'), min: 0, max: Math.max(1.5, 1.1 * (gm.max || 0)) },
        series: [{ name: '', color: '--axis', width: 1, dash: [4, 3], pts: [[x0, 1], [x1, 1]] }, { name: 'Gamma', color: '--s3', pts: gm.pts }], label: 'Gamma index along the curve', empty: 'No points above the threshold to test.' });
      const passOk = isFinite(gm.pass) ? gm.pass >= 0.95 : null;
      impOut.appendChild(ux.tiles([
        ux.tile({ id: 'beams-gam-pass', label: 'Gamma pass rate', value: isFinite(gm.pass) ? fix(100 * gm.pass, 1) : null, unit: '%', sub: gm.n + ' points tested', state: passOk === null ? '' : passOk ? 'good' : 'warn', stateLabel: passOk === null ? '' : passOk ? '95% or more' : 'Below 95%' }),
        ux.tile({ id: 'beams-gam-max', label: 'Largest gamma', value: fix(gm.max, 2), sub: 'a point passes at 1 or less' }),
        ux.tile({ id: 'beams-cmp-max', label: 'Largest difference', value: sign(cmp.max, 2), unit: pu, sub: 'at ' + fix(cmp.at, 2) + ' cm' }),
        ux.tile({ id: 'beams-cmp-rms', label: 'RMS difference', value: fix(cmp.rms, 2), unit: pu, sub: 'over the points compared' })], { dense: true }));
      me.said.own = ('Your curve compared with the model: gamma pass rate ' + (isFinite(gm.pass) ? fix(100 * gm.pass, 1) + ' per cent' : 'not available') + ', largest difference ' + sign(cmp.max, 2) + ' ' + pu + ' at ' + fix(cmp.at, 2) + ' cm');
      if (u.data.length - u.inside.length > 0) impOut.appendChild(h('p', { class: 'small muted', text: (u.data.length - u.inside.length) + ' of your points lie outside the range the model is drawn over and are not compared.' }));
      const el = m.kind === 'electron', fff = !!m.fff, mine = 'Your data: ' + c.name, theirs = 'Model: ' + u.what;
      impOut.appendChild(prof ? table('beams-imp-table', 'Your data and the model', HEAD_P.concat(fff ? HEAD_F : []), [V.profRow(mine, u.data, fff), V.profRow(theirs, u.model, fff)]) : table('beams-imp-table', 'Your data and the model', el ? HEAD_E : HEAD_X, [V.depthRow(mine, u.data, el), V.depthRow(theirs, u.model, el)]));
      impOut.appendChild(h('p', { class: 'small muted beams-prose', text: 'What the comparison assumes: positions in the unit shown above, converted to cm; your curve normalised as chosen, and the model the same way. Difference is your data minus the model at your positions, with the model joined by straight lines. Gamma: for each of your points, the smallest value over the model curve of √[(Δx ÷ distance criterion)² + (ΔD ÷ dose criterion)²]; a point passes at 1 or less. Global: the dose criterion is the stated share of your curve’s maximum; local: of your value at that point. Points below the threshold are left out. The 95% mark is a common teaching threshold, not a protocol’s. The read-out table uses the same definitions as the one above.' }));
      const tg = BL.REFS.tg218;
      if (tg && tg.cite) impOut.appendChild(h('p', { class: 'small muted beams-prose', text: 'On choosing criteria and on local against global normalisation, read: ' + tg.cite }));
    }

    // from: 'own' when the change came from the import panel, so that the panel's own result is the one that is said
    let drawn = false;
    // the field sizes that left the chart because it holds only so many curves
    function madeRoom() {
      const k = st.tab === 'prof' ? 'pfs' : st.tab === 'pdd' || st.tab === 'tpr' ? 'fs' : '', was = me.had, now = k ? st[k].slice() : [];
      me.had = { k: k, id: st.id, v: now };
      const gone = was && k && was.k === k && was.id === st.id ? was.v.filter(f => now.indexOf(f) < 0 && f !== me.clicked) : [];
      me.clicked = undefined;
      return gone.length ? ' Taken off to make room: ' + gone.map(f => f + ' × ' + f).join(', ') + ' cm.' : '';
    }
    function draw(from) {
      limit(); save();
      const room = madeRoom();
      drawDock(); drawMain(); drawSummary(); drawCheck(); drawImport(); renderPredict();
      const t = from === 'own' ? [me.saidMsg, me.said.own].filter(Boolean).join(' ') : me.said.main + (room ? '.' + room : '');
      me.saidMsg = '';
      if (drawn && corrected) ux.announce([corrected, t].filter(Boolean).join(' ')); else if (drawn && t) ux.announceResults(t);
      drawn = true;
    }
    V.redraw = () => draw();
    draw();
  }

  // A made-up "measurement" for trying the import panel: the model's own 10 x 10 curve, moved 1 mm and tilted by a
  // fraction of a percent, with fixed pseudo-random noise. It is labelled as synthetic wherever it appears.
  V.exampleText = function (m, imp) {
    const prof = imp && imp.kind === 'prof', fs = (imp && imp.fs) || 10, depth = (imp && imp.depth) || 10, lines = ['# Synthetic example made from the ' + m.name + ' model. Not a measurement.', prof ? 'position (mm)\tdose (%)' : 'depth (mm)\tdose (%)'];
    let seed = 12345;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296 - 0.5; };
    if (prof) { const X = V.halfSpan(m, fs, depth, m.ssd0); for (let x = -X * 10; x <= X * 10 + 1e-9; x += 2) { const xc = x / 10 - 0.1, v = 100 * (V.hasAxis(m) ? m.oar(xc, depth, fs, m.ssd0, 'x') : m.oar(xc, depth, fs, m.ssd0)); lines.push(x.toFixed(0) + '\t' + (v * (1 + 0.003 * rnd())).toFixed(2)); } }
    else { const top = Math.min(V.maxDepth(m), 30) * 10, step = m.kind === 'electron' ? 1 : top > 200 ? 5 : 2; for (let z = 0; z <= top + 1e-9; z += step) { const v = m.pdd(Math.max(0, z / 10 - 0.1), fs, m.ssd0) * (1 + 0.0004 * (z / 10)); lines.push(z.toFixed(0) + '\t' + (v * (1 + 0.003 * rnd())).toFixed(2)); } }
    return lines.join('\n') + '\n';
  };

  BL.views.beams = {
    enter: enter,
    leave() {
      const me = live;
      if (!me) return;
      live = null;
      if (me.offPanes) me.offPanes();                      // the panes listen on the document until they are taken off
      for (const c of me.charts) c.destroy();
      for (const t of me.stages || []) t.destroy();
      clearTimeout(me.sayT);
      if (me.offKeys) me.offKeys();
    },
  };
  BL.addSection('beamlab', 'beams', 'Beam models', 10);
  BL.addPresets('beams', PRESETS.map(p => ({ id: p.id, title: p.title })));
  // Starting a beams mission puts the page back to its own set-up: the saved model, field sizes, import and gamma settings are dropped
  // (the preset is applied on top when the page is entered again), and the curves loaded earlier in the session are cleared, so that a
  // curve loaded or a criterion chosen before Start is not credited as the trainee's work for the mission.
  if (BL.missions && BL.missions.on) BL.missions.on(ev => {
    if (!ev || ev.type !== 'start' || !ev.mission || ev.mission.section !== 'beams') return;
    try { BL.store.set('beams', {}); } catch (e) { /* storage may be unavailable */ }
    KEPT.clear();
    V.session.curves = []; V.session.active = null; V.session.text = ''; V.session.loaded = true;
  });
})();
