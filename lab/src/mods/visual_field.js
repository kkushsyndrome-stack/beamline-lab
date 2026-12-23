/* Beamline Lab visual engine 2: the magnetic-field display and the analytic arc (BL.visualField, version 1).
 *
 * Field glyphs. The bench stores one signed Bz (tesla) per cell, row-major, positive into the bench (+X right, +Y down,
 * so +Z = X × Y points away from the viewer). glyphs(w, view) picks a sparse lattice of cells, anchored to the grid and
 * at least MIN_GAP CSS px apart, and returns the visible ones whose own field is non-zero as { x, y, bz }: x, y are the
 * cell centre in cm and bz is that cell's stored value, never an average, so a sign change is never smoothed over and
 * no value is made up. When no cell centre is on screen (extreme magnification) the cells that fill the screen are
 * returned with cover: true, so a cue can still be drawn. draw(ctx, w, view) draws them as quiet circles: a cross for
 * Bz > 0 (into the bench) and a dot for Bz < 0 (out of it). The shape carries the sign, so colour is not needed.
 *
 * Analytic arc. arc({ q, kineticMeV, bz, x, y, angle, lengthCm }) is the exact path of an electron (q = -1) or positron
 * (q = +1) moving in the plane of a uniform field in vacuum, with no momentum along the field: a circle of radius
 * p / (KAPPA |Bz|). It is an illustration for teaching. It is not a Monte Carlo history and must never be drawn as one:
 * the engine steps along chords, scatters and loses energy in matter, and only its recorded steps are measurements.
 * This file calls no transport and no random-number function.
 *
 * Model only, for education. Units: cm, tesla, MeV, radians from +X towards +Y. CSS pixels for drawing. */
(function () {
  'use strict';
  const BL = window.BL;
  if (!BL) return;

  // The benchmark constants of src/engine.js (its ME and KAPPA); t_visual_field.mjs checks that they agree.
  const ME = 0.51099895;          // electron rest energy, MeV
  const KAPPA = 2.99792458;       // turning rate, rad/cm, per tesla and per MeV/c of momentum
  const MIN_GAP = 56;             // least distance between glyph centres, CSS px
  const R_GLYPH = 5.5;            // glyph radius, CSS px
  const R_COVER = 9;              // radius of the cue drawn when one cell fills the screen, CSS px

  const finite = v => typeof v === 'number' && Number.isFinite(v);

  // ---------------------------------------------------------------- input checks
  function checkWorld(w) {
    if (!w || typeof w !== 'object') throw new TypeError('visualField: w must be an object { nx, ny, h, bz }');
    const nx = w.nx, ny = w.ny, h = w.h, bz = w.bz;
    if (!Number.isInteger(nx) || nx < 1 || !Number.isInteger(ny) || ny < 1) throw new RangeError('visualField: w.nx and w.ny must be positive integers');
    if (!finite(h) || h <= 0) throw new RangeError('visualField: w.h must be a positive number of cm');
    if (!bz || typeof bz.length !== 'number' || bz.length !== nx * ny) throw new RangeError('visualField: w.bz must hold nx * ny values');
  }
  function checkView(v) {
    if (!v || typeof v !== 'object') throw new TypeError('visualField: view must be an object');
    for (const k of ['width', 'height', 'ox', 'oy', 'scale']) if (!finite(v[k])) throw new RangeError('visualField: view.' + k + ' must be a finite number');
    if (v.width < 0 || v.height < 0) throw new RangeError('visualField: view.width and view.height must not be negative');
    if (v.scale <= 0) throw new RangeError('visualField: view.scale must be positive (CSS px per cm)');
    if (typeof v.x !== 'function' || typeof v.y !== 'function') throw new TypeError('visualField: view.x and view.y must map cm to CSS px');
  }

  // ---------------------------------------------------------------- field glyphs
  // Every k-th cell in x and y, where k is the smallest power of two that puts centres MIN_GAP px apart. Powers of two
  // keep the pattern from reshuffling at every small change of zoom. The lattice is fixed to the cell indices
  // (ix and iy equal to k/2 modulo k), so panning moves the glyphs with the bench.
  function stride(cellPx) {
    let k = 1;
    while (k * cellPx < MIN_GAP + 1e-6 && k < 1073741824) k *= 2;
    return k;
  }
  // The index range of cells whose centre may lie within the viewport widened by a margin in px.
  function span(n, h, origin, scale, size, margin) {
    let lo = Math.floor(((-margin - origin) / scale) / h - 0.5), hi = Math.ceil(((size + margin - origin) / scale) / h - 0.5);
    if (lo < 0) lo = 0;
    if (hi > n - 1) hi = n - 1;
    return [lo, hi];
  }
  function glyphs(w, view) {
    checkWorld(w); checkView(view);
    const nx = w.nx, ny = w.ny, h = w.h, bz = w.bz, s = view.scale, W = view.width, H = view.height, out = [];
    if (W === 0 || H === 0) return out;
    const k = stride(h * s), c = k >> 1, m = R_GLYPH + 1;
    const [x0, x1] = span(nx, h, view.ox, s, W, m + h * s), [y0, y1] = span(ny, h, view.oy, s, H, m + h * s);
    const first = (lo) => lo + ((((c - lo) % k) + k) % k);
    for (let iy = first(y0); iy <= y1; iy += k) {
      const Y = (iy + 0.5) * h, py = view.y(Y);
      if (!(py >= -m && py <= H + m)) continue;
      for (let ix = first(x0); ix <= x1; ix += k) {
        const b = bz[iy * nx + ix];
        if (b === 0 || !finite(b)) continue;
        const X = (ix + 0.5) * h, px = view.x(X);
        if (px >= -m && px <= W + m) out.push({ x: X, y: Y, bz: b });
      }
    }
    if (out.length || k !== 1) return out;
    // No cell centre is on screen, so each cell is wider or taller than the screen: return the few non-zero cells that
    // fill it, marked as a cue. Their x, y are still the true centres (off screen); draw() places the cue on screen.
    const [cx0, cx1] = span(nx, h, view.ox, s, W, h * s / 2), [cy0, cy1] = span(ny, h, view.oy, s, H, h * s / 2);
    for (let iy = cy0; iy <= cy1; iy++) for (let ix = cx0; ix <= cx1; ix++) {
      const b = bz[iy * nx + ix];
      if (b === 0 || !finite(b)) continue;
      const r = visibleRect(ix, iy, h, view);
      if (r) out.push({ x: (ix + 0.5) * h, y: (iy + 0.5) * h, bz: b, cover: true });
    }
    return out;
  }
  // The on-screen part of a cell, in CSS px, or null when none of it shows.
  function visibleRect(ix, iy, h, view) {
    let a = view.x(ix * h), b = view.x((ix + 1) * h), c = view.y(iy * h), d = view.y((iy + 1) * h);
    if (a > b) { const t = a; a = b; b = t; }
    if (c > d) { const t = c; c = d; d = t; }
    const l = Math.max(0, a), r = Math.min(view.width, b), t = Math.max(0, c), bo = Math.min(view.height, d);
    return r > l && bo > t ? { l: l, r: r, t: t, b: bo } : null;
  }

  // Colours from the stage tokens (dark in both themes), read at draw time; plain values when the core is absent.
  function token(name, fallback) {
    try { const v = BL.css && BL.css(name); return v ? String(v).trim() || fallback : fallback; } catch (e) { return fallback; }
  }
  function symbol(path, x, y, r, into) {
    path.moveTo(x + r, y); path.arc(x, y, r, 0, 2 * Math.PI);
    if (into) { const a = 0.62 * r; path.moveTo(x - a, y - a); path.lineTo(x + a, y + a); path.moveTo(x + a, y - a); path.lineTo(x - a, y + a); }
  }
  function draw(ctx, w, view) {
    const list = glyphs(w, view);
    if (!list.length) return list.length;
    const px = BL.ui && BL.ui.px ? BL.ui.px : n => n;        // the text size, read once for the draw
    const ink = token('--screen-ink', '#e3eaf4'), halo = token('--screen', '#0b1018');
    ctx.save();
    try {
      ctx.setLineDash([]); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.globalCompositeOperation = 'source-over';
      const plain = list.filter(g => !g.cover);
      if (plain.length) {
        // two strokes for all the rings and crosses (a dark halo, then the ink) and one fill for all the dots
        ctx.beginPath();
        for (const g of plain) symbol(ctx, view.x(g.x), view.y(g.y), R_GLYPH, g.bz > 0);
        ctx.globalAlpha = 0.5; ctx.strokeStyle = halo; ctx.lineWidth = 3.2; ctx.stroke();
        ctx.globalAlpha = 0.78; ctx.strokeStyle = ink; ctx.lineWidth = 1.25; ctx.stroke();
        ctx.beginPath();
        for (const g of plain) if (g.bz < 0) { const x = view.x(g.x), y = view.y(g.y); ctx.moveTo(x + 1.7, y); ctx.arc(x, y, 1.7, 0, 2 * Math.PI); }
        ctx.fillStyle = ink; ctx.fill();
      }
      for (const g of list) if (g.cover) drawCover(ctx, g, w.h, view, ink, halo, px);
    } finally { ctx.restore(); }
    return list.length;
  }
  // A cell that fills the screen: a larger symbol at the middle of its visible part, with the stored value written out.
  function drawCover(ctx, g, h, view, ink, halo, px) {
    const r = visibleRect(Math.round(g.x / h - 0.5), Math.round(g.y / h - 0.5), h, view);
    if (!r || r.r - r.l < 2 * R_COVER + 6 || r.b - r.t < 2 * R_COVER + 6) return;
    const x = (r.l + r.r) / 2, y = (r.t + r.b) / 2;
    ctx.globalAlpha = 0.9; ctx.beginPath(); symbol(ctx, x, y, R_COVER, g.bz > 0);
    ctx.strokeStyle = halo; ctx.lineWidth = 4; ctx.stroke(); ctx.strokeStyle = ink; ctx.lineWidth = 1.6; ctx.stroke();
    if (g.bz < 0) { ctx.beginPath(); ctx.arc(x, y, 2.4, 0, 2 * Math.PI); ctx.fillStyle = ink; ctx.fill(); }
    const text = 'B ' + Math.abs(g.bz).toPrecision(3) + ' T ' + (g.bz > 0 ? 'into' : 'out of') + ' the bench';
    ctx.font = '600 ' + px(12) + 'px ' + token('--font-m', 'ui-monospace, monospace');
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    if (r.b - y > R_COVER + 10 + px(12)) {
      ctx.lineWidth = 3.5; ctx.strokeStyle = halo; ctx.strokeText(text, x, y + R_COVER + 6);
      ctx.fillStyle = ink; ctx.fillText(text, x, y + R_COVER + 6);
    }
  }

  // ---------------------------------------------------------------- the analytic arc
  function checkArc(o) {
    if (!o || typeof o !== 'object') throw new TypeError('visualField.arc: expected { q, kineticMeV, bz, x, y, angle, lengthCm }');
    if (o.q !== -1 && o.q !== 1) throw new RangeError('visualField.arc: q must be -1 (electron) or +1 (positron)');
    if (!finite(o.kineticMeV) || o.kineticMeV <= 0) throw new RangeError('visualField.arc: kineticMeV must be a positive number');
    for (const k of ['bz', 'x', 'y', 'angle']) if (!finite(o[k])) throw new RangeError('visualField.arc: ' + k + ' must be a finite number');
    if (!finite(o.lengthCm) || o.lengthCm < 0) throw new RangeError('visualField.arc: lengthCm must be a finite path length of 0 or more');
  }
  // Signed turning rate dθ/ds (rad/cm): F = q v × B with +Z into the bench turns a positron with Bz > 0 towards -Y.
  function rate(q, kineticMeV, bz) { return -q * KAPPA * bz / Math.sqrt(kineticMeV * (kineticMeV + 2 * ME)); }
  // sin(a)/a, with its series near zero, so a vanishing field gives the straight line without dividing by it.
  function sinc(a) { const b = a < 0 ? -a : a; if (b < 1e-4) { const a2 = a * a; return 1 - a2 / 6 + a2 * a2 / 120; } return Math.sin(a) / a; }
  // Exact endpoint after a path length L: the chord from the start has length L sinc(ωL/2) and points along the
  // tangent turned by half the total turn. The returned angle is not wrapped: it is the start angle plus the turn.
  function arc(o) {
    checkArc(o);
    if (o.lengthCm === 0) return { x: o.x, y: o.y, angle: o.angle };
    const L = o.lengthCm, wv = rate(o.q, o.kineticMeV, o.bz), half = 0.5 * wv * L, g = L * sinc(half), mid = o.angle + half;
    const r = { x: o.x + g * Math.cos(mid), y: o.y + g * Math.sin(mid), angle: o.angle + wv * L };
    if (!finite(r.x) || !finite(r.y) || !finite(r.angle)) throw new RangeError('visualField.arc: the turn is too large to represent; shorten lengthCm');
    return r;
  }
  // Radius of the circle in cm (Infinity without a field).
  function radius(kineticMeV, bz) {
    if (!finite(kineticMeV) || kineticMeV <= 0 || !finite(bz)) throw new RangeError('visualField.radius: needs a positive kinetic energy and a finite field');
    return bz === 0 ? Infinity : Math.sqrt(kineticMeV * (kineticMeV + 2 * ME)) / (KAPPA * Math.abs(bz));
  }
  // The analytic arc as a dashed line, so it is never mistaken for a recorded track. Each vertex is computed from the
  // start (no error builds up) and the polygon departs from the true circle by at most a quarter of a CSS pixel.
  function drawArc(ctx, o, view, style) {
    checkArc(o); checkView(view);
    const st = style || {}, wv = Math.abs(rate(o.q, o.kineticMeV, o.bz)), rPx = wv > 0 ? view.scale / wv : Infinity;
    const step = rPx > 0.25 ? 2 * Math.acos(1 - 0.25 / rPx) : Math.PI / 8;
    const n = Math.max(1, Math.min(4096, Math.ceil(wv * o.lengthCm / step) || 1));
    const end = arc(o);
    ctx.save();
    try {
      ctx.globalAlpha = st.alpha === undefined ? 0.95 : st.alpha;
      ctx.strokeStyle = st.color || token('--screen-ink', '#e3eaf4'); ctx.lineWidth = st.width || 1.5;
      ctx.lineCap = 'butt'; ctx.lineJoin = 'round'; ctx.setLineDash(st.dash || [7, 5]);
      ctx.beginPath(); ctx.moveTo(view.x(o.x), view.y(o.y));
      for (let i = 1; i <= n; i++) {
        const p = i === n ? end : arc({ q: o.q, kineticMeV: o.kineticMeV, bz: o.bz, x: o.x, y: o.y, angle: o.angle, lengthCm: o.lengthCm * i / n });
        ctx.lineTo(view.x(p.x), view.y(p.y));
      }
      ctx.stroke();
      ctx.setLineDash([]); ctx.beginPath(); ctx.arc(view.x(end.x), view.y(end.y), 3, 0, 2 * Math.PI); ctx.stroke();
    } finally { ctx.restore(); }
    return { segments: n, end: end };
  }

  // radius and drawArc are reserved: nothing in the program calls them yet. They are the planned labelled, dashed illustration
  // of an ideal arc fed from source settings (never from recorded traces), and are kept, tested and documented until that lands.
  BL.visualField = Object.freeze({
    version: 1,
    constants: Object.freeze({ restMeV: ME, kappa: KAPPA, minGapPx: MIN_GAP, glyphRadiusPx: R_GLYPH }),
    glyphs: glyphs, draw: draw, arc: arc, radius: radius, drawArc: drawArc,
  });
})();
