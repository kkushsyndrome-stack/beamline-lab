/* Beamline Lab 3D kit, BL.gl: real-time 3D views in WebGL 2, written for this program (no library, no network). Read DESIGN_3D.md.
 *
 *   BL.gl.supported()             true when the browser gives a WebGL 2 context (false in the Node harness and on old machines)
 *   BL.gl.view(box, opts)         a 3D view appended to box, or null without WebGL 2: the section then shows its 2D view and
 *                                 BL.gl.note(text), a one-line note. Nothing here throws for want of WebGL.
 *   BL.gl.geo.*                   meshes { pos, nrm, uv, idx }: box, roundBox, cylinder, cone, sphere, torus, lathe, extrude, tube,
 *                                 plane, merge, fixWinding
 *   BL.gl.isosurface(grid, level) marching cubes on { nx, ny, nz, x0, y0, z0, dx, dy, dz, v } (sample (i, j, k) at x0 + i dx ...,
 *                                 v[i + nx (j + ny k)]), with smooth normals from the field; meshArea and meshVolume measure it
 *   BL.gl.m4, BL.gl.v3            column-major 4 x 4 matrices and vectors; orbitEye(camera); rayBox, sample3, march: the volume
 *                                 ray-marching maths on the CPU, the same as the shader (used by tools/t_gl.mjs)
 *   BL.gl.col(c)                  a colour (token '--x', '#hex', 'rgb()', or [r, g, b]) as linear RGB
 *   BL.gl.basic                   true (or ?glbasic in the address) before a view is made: the 8-bit path, no post-processing
 *   BL.gl.tonemap(rgb)            the composite's tone curve on the CPU (identity below the knee); poisson(n), instanceData(spec)
 *   BL.gl.meter(on)               (or ?fps) a small frame-time overlay on each view, for development; view.stats() for tests
 * Units are the section's own (cm in this program); y is up.
 *
 * Two drawing paths. With float colour buffers (EXT_color_buffer_float or EXT_color_buffer_half_float) a view draws into a
 * multisampled target of two attachments: 0 is RGBA16F colour (the same display-encoded values the 8-bit path writes, but not
 * clamped where light adds up), 1 is RGBA8 with the glow that feeds the bloom in rgb and the data mask in alpha. The kit
 * resolves both (blitFramebuffer), blurs the glow in a short chain of half-size steps, and a composite pass writes the canvas:
 * decode, add the bloom, tone curve, encode; where the mask is set (materials with data: true, and volumes) it writes the
 * stored colour unchanged and adds no bloom, so colour-mapped data shows exactly the colour of its colour bar. With an inset the
 * glow is blurred in two chains (the inset's rectangle zeroed, and the inset's glow alone), so neither view's glow crosses the
 * inset's border. Without float
 * buffers, or with BL.gl.basic, the view draws straight into the canvas as before (the 8-bit path).
 */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h;
  const G = BL.gl = { version: 1 };
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const D2R = Math.PI / 180;
  const reduced = () => !!(BL.ui && BL.ui.reduced && BL.ui.reduced());

  // ================================================================ vectors and matrices
  const v3 = G.v3 = {
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    scale: (a, s) => [a[0] * s, a[1] * s, a[2] * s], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    len: a => Math.hypot(a[0], a[1], a[2]), norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
    lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
  };
  const m4 = G.m4 = {
    id() { const o = new Float32Array(16); o[0] = o[5] = o[10] = o[15] = 1; return o; },
    mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; },
    chain() { let o = arguments[0]; for (let i = 1; i < arguments.length; i++) o = m4.mul(o, arguments[i]); return o; },
    T(x, y, z) { const o = m4.id(); o[12] = x; o[13] = y; o[14] = z; return o; },
    S(x, y, z) { const o = m4.id(); o[0] = x; o[5] = y === undefined ? x : y; o[10] = z === undefined ? x : z; return o; },
    RX(a) { const c = Math.cos(a), s = Math.sin(a), o = m4.id(); o[5] = c; o[6] = s; o[9] = -s; o[10] = c; return o; },
    RY(a) { const c = Math.cos(a), s = Math.sin(a), o = m4.id(); o[0] = c; o[2] = -s; o[8] = s; o[10] = c; return o; },
    RZ(a) { const c = Math.cos(a), s = Math.sin(a), o = m4.id(); o[0] = c; o[1] = s; o[4] = -s; o[5] = c; return o; },
    // the matrix whose columns are the axes x, y, z and whose origin is p (a frame)
    frame(x, y, z, p) { const o = m4.id(); o[0] = x[0]; o[1] = x[1]; o[2] = x[2]; o[4] = y[0]; o[5] = y[1]; o[6] = y[2]; o[8] = z[0]; o[9] = z[1]; o[10] = z[2]; if (p) { o[12] = p[0]; o[13] = p[1]; o[14] = p[2]; } return o; },
    persp(fovy, asp, n, f) { const t = 1 / Math.tan(fovy / 2), o = new Float32Array(16); o[0] = t / asp; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = 2 * f * n / (n - f); return o; },
    ortho(l, r, b, t, n, f) { const o = m4.id(); o[0] = 2 / (r - l); o[5] = 2 / (t - b); o[10] = -2 / (f - n); o[12] = -(r + l) / (r - l); o[13] = -(t + b) / (t - b); o[14] = -(f + n) / (f - n); return o; },
    lookAt(e, t, up) {
      const z = v3.norm(v3.sub(e, t)); let x = v3.cross(up, z);
      if (v3.len(x) < 1e-9) x = v3.cross(Math.abs(z[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], z);
      x = v3.norm(x); const y = v3.cross(z, x), o = new Float32Array(16);
      o[0] = x[0]; o[4] = x[1]; o[8] = x[2]; o[1] = y[0]; o[5] = y[1]; o[9] = y[2]; o[2] = z[0]; o[6] = z[1]; o[10] = z[2];
      o[12] = -v3.dot(x, e); o[13] = -v3.dot(y, e); o[14] = -v3.dot(z, e); o[15] = 1;
      return o;
    },
    inv(m) {
      const a = [];
      for (let r = 0; r < 4; r++) a.push([m[r], m[4 + r], m[8 + r], m[12 + r], +(r === 0), +(r === 1), +(r === 2), +(r === 3)]);
      for (let c = 0; c < 4; c++) {
        let p = c; for (let r = c + 1; r < 4; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
        if (Math.abs(a[p][c]) < 1e-14) return null;
        const t = a[c]; a[c] = a[p]; a[p] = t;
        const d = a[c][c]; for (let k = 0; k < 8; k++) a[c][k] /= d;
        for (let r = 0; r < 4; r++) if (r !== c) { const f = a[r][c]; if (f) for (let k = 0; k < 8; k++) a[r][k] -= f * a[c][k]; }
      }
      const o = new Float32Array(16);
      for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) o[c * 4 + r] = a[r][4 + c];
      return o;
    },
    // inverse transpose of the upper 3 x 3 (for normals), column-major 3 x 3
    nm3(m) {
      const M = (r, c) => m[c * 4 + r], C = (r, c) => { const r0 = r === 0 ? 1 : 0, r1 = r === 2 ? 1 : 2, c0 = c === 0 ? 1 : 0, c1 = c === 2 ? 1 : 2; return ((r + c) % 2 ? -1 : 1) * (M(r0, c0) * M(r1, c1) - M(r0, c1) * M(r1, c0)); };
      const det = M(0, 0) * C(0, 0) + M(0, 1) * C(0, 1) + M(0, 2) * C(0, 2), k = Math.abs(det) > 1e-30 ? 1 / det : 1, o = new Float32Array(9);
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[c * 3 + r] = C(r, c) * k;
      return o;
    },
    apply(m, p) { const x = p[0], y = p[1], z = p[2], w = m[3] * x + m[7] * y + m[11] * z + m[15]; return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w, (m[2] * x + m[6] * y + m[10] * z + m[14]) / w]; },
    dir(m, d) { const x = d[0], y = d[1], z = d[2]; return [m[0] * x + m[4] * y + m[8] * z, m[1] * x + m[5] * y + m[9] * z, m[2] * x + m[6] * y + m[10] * z]; },
    clip(m, p) { const x = p[0], y = p[1], z = p[2]; return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14], m[3] * x + m[7] * y + m[11] * z + m[15]]; },
  };
  // an orbit camera { target, dist, yaw, pitch (degrees) }: yaw turns about y (0 looks along -z), pitch raises the eye
  G.orbitEye = function (c) {
    const y = c.yaw * D2R, p = c.pitch * D2R, t = c.target;
    return [t[0] + c.dist * Math.cos(p) * Math.sin(y), t[1] + c.dist * Math.sin(p), t[2] + c.dist * Math.cos(p) * Math.cos(y)];
  };

  // ================================================================ colours (lighting is done in linear RGB)
  const toLin = c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  function parseCol(s) {
    s = String(s || '').trim();
    let m = /^#([0-9a-f]{3,8})$/i.exec(s);
    if (m) { let x = m[1]; if (x.length <= 4) x = x.split('').map(c => c + c).join(''); return [parseInt(x.slice(0, 2), 16) / 255, parseInt(x.slice(2, 4), 16) / 255, parseInt(x.slice(4, 6), 16) / 255]; }
    m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(s);
    if (m) return [+m[1] / 255, +m[2] / 255, +m[3] / 255];
    return null;
  }
  // col(c): linear RGB from a token ('--lamp'), a CSS colour, or [r, g, b] in sRGB (0..1, or 0..255 when any is above 1)
  G.col = function (c, fallback) {
    let s = null;
    if (Array.isArray(c) || (c && c.length === 3 && typeof c !== 'string')) { const k = Math.max(c[0], c[1], c[2]) > 1 ? 255 : 1; s = [c[0] / k, c[1] / k, c[2] / k]; }
    else if (typeof c === 'string') s = parseCol(c.indexOf('--') === 0 ? BL.css(c) : c);
    if (!s) s = fallback ? parseCol(fallback) || [0.5, 0.5, 0.5] : [0.5, 0.5, 0.5];
    return [toLin(s[0]), toLin(s[1]), toLin(s[2])];
  };
  G.srgb = c => { const s = parseCol(typeof c === 'string' && c.indexOf('--') === 0 ? BL.css(c) : c); return s || [0.5, 0.5, 0.5]; };

  // ================================================================ meshes
  function Geo() { this.p = []; this.n = []; this.t = []; this.i = []; }
  Geo.prototype.v = function (x, y, z, nx, ny, nz, u, w) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.t.push(u || 0, w || 0); return this.p.length / 3 - 1; };
  Geo.prototype.tri = function (a, b, c) { this.i.push(a, b, c); };
  Geo.prototype.quad = function (a, b, c, d) { this.i.push(a, b, c, a, c, d); };
  Geo.prototype.done = function () { return fixWinding({ pos: new Float32Array(this.p), nrm: new Float32Array(this.n), uv: new Float32Array(this.t), idx: new Uint32Array(this.i) }); };
  // every triangle is turned to face the way its vertex normals point (so culling and two-sided transparency work)
  function fixWinding(g) {
    const P = g.pos, N = g.nrm, I = g.idx;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], wx = P[c] - P[a], wy = P[c + 1] - P[a + 1], wz = P[c + 2] - P[a + 2];
      const fx = uy * wz - uz * wy, fy = uz * wx - ux * wz, fz = ux * wy - uy * wx;
      if (fx * (N[a] + N[b] + N[c]) + fy * (N[a + 1] + N[b + 1] + N[c + 1]) + fz * (N[a + 2] + N[b + 2] + N[c + 2]) < 0) { const s = I[t + 1]; I[t + 1] = I[t + 2]; I[t + 2] = s; }
    }
    return g;
  }
  const FACES = [[[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]]];
  const axisOf = u => (u[0] ? 0 : u[1] ? 1 : 2);
  const geo = G.geo = {
    box(sx, sy, sz) {
      const g = new Geo(), H = [sx / 2, sy / 2, sz / 2];
      for (const f of FACES) {
        const n = f[0], u = f[1], w = f[2], c = [n[0] * H[0], n[1] * H[1], n[2] * H[2]], hu = H[axisOf(u)], hw = H[axisOf(w)], ids = [];
        for (const q of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) ids.push(g.v(c[0] + u[0] * hu * q[0] + w[0] * hw * q[1], c[1] + u[1] * hu * q[0] + w[1] * hw * q[1], c[2] + u[2] * hu * q[0] + w[2] * hw * q[1], n[0], n[1], n[2], (q[0] + 1) / 2, (q[1] + 1) / 2));
        g.quad(ids[0], ids[1], ids[2], ids[3]);
      }
      return g.done();
    },
    // a box with rounded edges and corners of radius r (seg steps per quarter turn): hardware that catches the light
    roundBox(sx, sy, sz, r, seg) {
      const g = new Geo(), H = [sx / 2, sy / 2, sz / 2], m = Math.max(1, Math.ceil((seg || 6) / 2));
      r = Math.max(0, Math.min(r, H[0], H[1], H[2]));
      const samp = hh => { const a = [], b = []; for (let k = m; k >= 1; k--) a.push(-(hh - r) - r * Math.tan(k / m * Math.PI / 4)); a.push(-(hh - r)); if (hh - r > 1e-9) a.push(hh - r); for (let k = 1; k <= m; k++) b.push(hh - r + r * Math.tan(k / m * Math.PI / 4)); return a.concat(b); };
      const S = [samp(H[0]), samp(H[1]), samp(H[2])];
      for (const f of FACES) {
        const n = f[0], u = f[1], w = f[2], ua = axisOf(u), wa = axisOf(w), su = u[ua], sw = w[wa], A = S[ua], B = S[wa], base = g.p.length / 3;
        for (let j = 0; j < B.length; j++) for (let i = 0; i < A.length; i++) {
          const p = [n[0] * H[0], n[1] * H[1], n[2] * H[2]]; p[ua] = su * A[i]; p[wa] = sw * B[j];
          const inner = [clamp(p[0], -(H[0] - r), H[0] - r), clamp(p[1], -(H[1] - r), H[1] - r), clamp(p[2], -(H[2] - r), H[2] - r)];
          let d = v3.sub(p, inner); const L = v3.len(d); d = L > 1e-9 ? v3.scale(d, 1 / L) : n.slice();
          const q = r > 0 ? v3.add(inner, v3.scale(d, r)) : p;
          g.v(q[0], q[1], q[2], d[0], d[1], d[2], i / (A.length - 1), j / (B.length - 1));
        }
        for (let j = 0; j + 1 < B.length; j++) for (let i = 0; i + 1 < A.length; i++) { const a = base + j * A.length + i; g.quad(a, a + 1, a + 1 + A.length, a + A.length); }
      }
      return g.done();
    },
    // along y from -height/2 to +height/2; r1 at the bottom, r2 at the top (0: a cone)
    cylinder(r1, r2, height, seg, o) {
      o = o || {}; seg = seg || 32;
      const g = new Geo(), y0 = -height / 2, y1 = height / 2, sl = r1 - r2, L = Math.hypot(height, sl) || 1;
      const a0 = o.a0 || 0, a1 = o.a1 === undefined ? Math.PI * 2 : o.a1, full = Math.abs(a1 - a0 - Math.PI * 2) < 1e-9, nn = full ? seg : seg + 1;
      const ang = k => a0 + (a1 - a0) * k / seg, base = g.p.length / 3;
      for (let k = 0; k < nn; k++) { const a = ang(k), c = Math.cos(a), s = Math.sin(a); g.v(r1 * c, y0, r1 * s, height * c / L, sl / L, height * s / L, k / seg, 0); g.v(r2 * c, y1, r2 * s, height * c / L, sl / L, height * s / L, k / seg, 1); }
      for (let k = 0; k < seg; k++) { const a = base + 2 * k, b = base + 2 * ((k + 1) % nn); g.quad(a, a + 1, b + 1, b); }
      const cap = (y, r, ny) => { if (r <= 0) return; const c = g.v(0, y, 0, 0, ny, 0, 0.5, 0.5), s0 = g.p.length / 3; for (let k = 0; k < nn; k++) { const a = ang(k); g.v(r * Math.cos(a), y, r * Math.sin(a), 0, ny, 0); } for (let k = 0; k < seg; k++) g.tri(c, s0 + k, s0 + (k + 1) % nn); };
      if (o.caps !== false) { cap(y0, r1, -1); cap(y1, r2, 1); }
      return g.done();
    },
    cone(r, height, seg) { return geo.cylinder(r, 0, height, seg); },
    sphere(r, seg, rings) {
      seg = seg || 32; rings = rings || 16;
      const g = new Geo();
      for (let i = 0; i <= rings; i++) { const ph = Math.PI * i / rings; for (let j = 0; j <= seg; j++) { const th = 2 * Math.PI * j / seg, x = Math.sin(ph) * Math.cos(th), y = Math.cos(ph), z = Math.sin(ph) * Math.sin(th); g.v(r * x, r * y, r * z, x, y, z, j / seg, i / rings); } }
      for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j; if (i > 0) g.tri(a, a + 1, a + seg + 2); if (i < rings - 1) g.tri(a, a + seg + 2, a + seg + 1); }
      return g.done();
    },
    torus(R, r, seg, sides) {
      seg = seg || 48; sides = sides || 16;
      const g = new Geo();
      for (let i = 0; i <= seg; i++) { const u = 2 * Math.PI * i / seg; for (let j = 0; j <= sides; j++) { const w = 2 * Math.PI * j / sides, cx = Math.cos(w) * Math.cos(u), cy = Math.sin(w), cz = Math.cos(w) * Math.sin(u); g.v((R + r * Math.cos(w)) * Math.cos(u), r * cy, (R + r * Math.cos(w)) * Math.sin(u), cx, cy, cz); } }
      for (let i = 0; i < seg; i++) for (let j = 0; j < sides; j++) { const a = i * (sides + 1) + j; g.quad(a, a + sides + 1, a + sides + 2, a + 1); }
      return g.done();
    },
    // a solid of revolution about y from a profile [[r, y], ...] listed from the bottom up along the outside; every profile
    // segment is its own band (crisp in the profile direction, smooth around)
    lathe(prof, seg, o) {
      seg = seg || 48; o = o || {};
      const g = new Geo(), a0 = o.a0 || 0, a1 = o.a1 === undefined ? Math.PI * 2 : o.a1;
      for (let s = 0; s + 1 < prof.length; s++) {
        const p = prof[s], q = prof[s + 1], dr = q[0] - p[0], dy = q[1] - p[1], L = Math.hypot(dr, dy) || 1, nr = dy / L, ny = -dr / L, base = g.p.length / 3;
        for (let k = 0; k <= seg; k++) { const a = a0 + (a1 - a0) * k / seg, c = Math.cos(a), sn = Math.sin(a); g.v(p[0] * c, p[1], p[0] * sn, nr * c, ny, nr * sn); g.v(q[0] * c, q[1], q[0] * sn, nr * c, ny, nr * sn); }
        for (let k = 0; k < seg; k++) { const a = base + 2 * k; g.quad(a, a + 1, a + 3, a + 2); }
      }
      return g.done();
    },
    // a polygon [[x, y], ...] in the x-y plane extruded along z from -depth/2 to +depth/2, with flat caps
    extrude(poly, depth, o) {
      o = o || {};
      const g = new Geo(), n = poly.length, z0 = -depth / 2, z1 = depth / 2;
      let area = 0; for (let i = 0; i < n; i++) { const a = poly[i], b = poly[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
      const P = area < 0 ? poly.slice().reverse() : poly;
      for (let i = 0; i < n; i++) {
        const a = P[i], b = P[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, nx = dy / L, ny = -dx / L;
        const i0 = g.v(a[0], a[1], z0, nx, ny, 0), i1 = g.v(b[0], b[1], z0, nx, ny, 0), i2 = g.v(b[0], b[1], z1, nx, ny, 0), i3 = g.v(a[0], a[1], z1, nx, ny, 0);
        g.quad(i0, i1, i2, i3);
      }
      if (o.caps !== false) {
        const tris = earcut(P);
        for (const zz of [z0, z1]) { const s = g.p.length / 3, nz = zz > 0 ? 1 : -1; for (const p of P) g.v(p[0], p[1], zz, 0, 0, nz); for (const t of tris) g.tri(s + t[0], s + t[1], s + t[2]); }
      }
      return g.done();
    },
    // a round tube of radius r along the points [[x, y, z], ...]
    tube(pts, r, sides) {
      sides = sides || 12;
      const g = new Geo(), n = pts.length; if (n < 2) return g.done();
      let prevN = null;
      for (let i = 0; i < n; i++) {
        const t = v3.norm(v3.sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]));
        let nn = prevN ? v3.sub(prevN, v3.scale(t, v3.dot(prevN, t))) : v3.cross(t, Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
        nn = v3.norm(nn); prevN = nn; const b = v3.cross(t, nn);
        for (let k = 0; k <= sides; k++) { const a = 2 * Math.PI * k / sides, d = v3.add(v3.scale(nn, Math.cos(a)), v3.scale(b, Math.sin(a))); g.v(pts[i][0] + r * d[0], pts[i][1] + r * d[1], pts[i][2] + r * d[2], d[0], d[1], d[2]); }
      }
      for (let i = 0; i + 1 < n; i++) for (let k = 0; k < sides; k++) { const a = i * (sides + 1) + k; g.quad(a, a + 1, a + sides + 2, a + sides + 1); }
      return g.done();
    },
    // a flat rectangle in the x-z plane facing +y, with texture coordinates (u along x, v along z)
    plane(w, d, nx, nz) {
      nx = nx || 1; nz = nz || 1;
      const g = new Geo();
      for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) g.v(-w / 2 + w * i / nx, 0, -d / 2 + d * j / nz, 0, 1, 0, i / nx, j / nz);
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; g.quad(a, a + nx + 1, a + nx + 2, a + 1); }
      return g.done();
    },
    // several meshes, each moved by its matrix, as one (fewer draw calls)
    merge(parts) {
      let nv = 0, ni = 0;
      for (const p of parts) { nv += p[0].pos.length / 3; ni += p[0].idx.length; }
      const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), idx = new Uint32Array(ni);
      let ov = 0, oi = 0;
      for (const p of parts) {
        const g = p[0], M = p[1] || m4.id(), N = m4.nm3(M), n = g.pos.length / 3;
        for (let i = 0; i < n; i++) {
          const q = m4.apply(M, [g.pos[3 * i], g.pos[3 * i + 1], g.pos[3 * i + 2]]), a = g.nrm[3 * i], b = g.nrm[3 * i + 1], c = g.nrm[3 * i + 2];
          let nx = N[0] * a + N[3] * b + N[6] * c, ny = N[1] * a + N[4] * b + N[7] * c, nz = N[2] * a + N[5] * b + N[8] * c; const L = Math.hypot(nx, ny, nz) || 1;
          pos.set(q, 3 * (ov + i)); nrm[3 * (ov + i)] = nx / L; nrm[3 * (ov + i) + 1] = ny / L; nrm[3 * (ov + i) + 2] = nz / L;
          if (g.uv) { uv[2 * (ov + i)] = g.uv[2 * i]; uv[2 * (ov + i) + 1] = g.uv[2 * i + 1]; }
        }
        for (let k = 0; k < g.idx.length; k++) idx[oi + k] = g.idx[k] + ov;
        ov += n; oi += g.idx.length;
      }
      return { pos: pos, nrm: nrm, uv: uv, idx: idx };
    },
    fixWinding: fixWinding,
  };
  // ear clipping of a simple polygon [[x, y], ...]: triangles as index triples, counter-clockwise
  function earcut(pts) {
    const n = pts.length, V = [];
    for (let i = 0; i < n; i++) V.push(i);
    let area = 0; for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
    if (area < 0) V.reverse();
    const inTri = (p, a, b, c) => { const s = (q, r, t) => (r[0] - q[0]) * (t[1] - q[1]) - (r[1] - q[1]) * (t[0] - q[0]); return s(a, b, p) >= 0 && s(b, c, p) >= 0 && s(c, a, p) >= 0; };
    const out = [];
    for (let guard = 0; V.length > 3 && guard < 4 * n * n; guard++) {
      let cut = false;
      for (let i = 0; i < V.length; i++) {
        const ia = V[(i + V.length - 1) % V.length], ib = V[i], ic = V[(i + 1) % V.length], a = pts[ia], b = pts[ib], c = pts[ic];
        if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) <= 1e-12) continue;
        let blocked = false;
        for (const j of V) { if (j !== ia && j !== ib && j !== ic && inTri(pts[j], a, b, c)) { blocked = true; break; } }
        if (blocked) continue;
        out.push([ia, ib, ic]); V.splice(i, 1); cut = true; break;
      }
      if (!cut) break;
    }
    if (V.length === 3) out.push([V[0], V[1], V[2]]);
    return out;
  }
  G.earcut = earcut;

  // ================================================================ marching cubes
  // The table is made here, not copied: on each face of a cube the crossings of the level are joined (a face with two
  // opposite corners inside keeps those corners apart) and the segments are chained into loops. Neighbouring cubes see the
  // same face the same way, so the surface has no holes. A loop of three is a triangle; a loop of four is split along the
  // diagonal that does not lie on a face of the cube; a longer loop is a fan round its centre, so no triangle edge lies on a
  // face where the next cube could meet it (the surface stays manifold). Triangles are then turned outwards (towards lower
  // values) from the field's gradient.
  const MC = (function () {
    const E = [], eid = {};
    for (let a = 0; a < 8; a++) for (let k = 0; k < 3; k++) if (!(a & (1 << k))) { eid[a + ',' + (a | (1 << k))] = E.length; E.push([a, a | (1 << k), k]); }
    const edgeOf = (a, b) => eid[Math.min(a, b) + ',' + Math.max(a, b)];
    const faces = [];
    for (let k = 0; k < 3; k++) for (let s = 0; s < 2; s++) { const i = (k + 1) % 3, j = (k + 2) % 3, c = (bi, bj) => (s << k) | (bi << i) | (bj << j); faces.push([c(0, 0), c(1, 0), c(1, 1), c(0, 1)]); }
    const onFace = faces.map(q => new Set([edgeOf(q[0], q[1]), edgeOf(q[1], q[2]), edgeOf(q[2], q[3]), edgeOf(q[3], q[0])]));
    const share = (a, b) => onFace.some(f => f.has(a) && f.has(b));
    const TRI = [], LOOPS = [];
    for (let m = 0; m < 256; m++) {
      const segs = [];
      for (const q of faces) {
        const f = q.map(c => (m >> c) & 1), e = [edgeOf(q[0], q[1]), edgeOf(q[1], q[2]), edgeOf(q[2], q[3]), edgeOf(q[3], q[0])];
        const cr = [0, 1, 2, 3].filter(t => f[t] !== f[(t + 1) % 4]);
        if (cr.length === 2) segs.push([e[cr[0]], e[cr[1]]]);
        else if (cr.length === 4) { if (f[0]) segs.push([e[3], e[0]], [e[1], e[2]]); else segs.push([e[0], e[1]], [e[2], e[3]]); }
      }
      const tris = [], loops = [], used = segs.map(() => false);
      for (let s0 = 0; s0 < segs.length; s0++) {
        if (used[s0]) continue;
        used[s0] = true;
        let loop = [segs[s0][0]], cur = segs[s0][1];
        for (let guard = 0; guard < 16 && cur !== loop[0]; guard++) {
          loop.push(cur);
          let nx = -1; for (let t = 0; t < segs.length; t++) if (!used[t] && (segs[t][0] === cur || segs[t][1] === cur)) { nx = t; break; }
          if (nx < 0) break;
          used[nx] = true; cur = segs[nx][0] === cur ? segs[nx][1] : segs[nx][0];
        }
        if (loop.length === 4 && share(loop[0], loop[2])) loop = [loop[1], loop[2], loop[3], loop[0]];
        loops.push(loop);
        for (let t = 1; t + 1 < loop.length; t++) tris.push(loop[0], loop[t], loop[t + 1]);
      }
      TRI.push(new Int8Array(tris)); LOOPS.push(loops);
    }
    return { E: E, TRI: TRI, LOOPS: LOOPS, share: share };
  })();
  G.MC = MC;
  // isosurface(grid, level, { max }): the surface where the field equals level; inside is where it is higher
  G.isosurface = function (g, level, o) {
    o = o || {};
    const nx = g.nx, ny = g.ny, nz = g.nz, v = g.v, dx = g.dx, dy = g.dy === undefined ? dx : g.dy, dz = g.dz === undefined ? dx : g.dz;
    const x0 = g.x0 || 0, y0 = g.y0 || 0, z0 = g.z0 || 0, sxy = nx * ny;
    const pos = [], nrm = [], idx = [], map = new Map(), cv = new Float64Array(8);
    const at = (i, j, k) => v[i + nx * j + sxy * k];
    const grad = (i, j, k) => {
      const i0 = i > 0 ? i - 1 : 0, i1 = i < nx - 1 ? i + 1 : nx - 1, j0 = j > 0 ? j - 1 : 0, j1 = j < ny - 1 ? j + 1 : ny - 1, k0 = k > 0 ? k - 1 : 0, k1 = k < nz - 1 ? k + 1 : nz - 1;
      return [i1 > i0 ? (at(i1, j, k) - at(i0, j, k)) / ((i1 - i0) * dx) : 0, j1 > j0 ? (at(i, j1, k) - at(i, j0, k)) / ((j1 - j0) * dy) : 0, k1 > k0 ? (at(i, j, k1) - at(i, j, k0)) / ((k1 - k0) * dz) : 0];
    };
    const vert = (i, j, k, e) => {
      const ed = MC.E[e], a = ed[0], ax = i + (a & 1), ay = j + ((a >> 1) & 1), az = k + ((a >> 2) & 1), key = ((az * ny + ay) * nx + ax) * 3 + ed[2];
      let id = map.get(key);
      if (id !== undefined) return id;
      const bx = ax + (ed[2] === 0), by = ay + (ed[2] === 1), bz = az + (ed[2] === 2), va = at(ax, ay, az), vb = at(bx, by, bz), t = vb !== va ? clamp((level - va) / (vb - va), 0, 1) : 0.5;
      const ga = grad(ax, ay, az), gb = grad(bx, by, bz), gx = ga[0] + (gb[0] - ga[0]) * t, gy = ga[1] + (gb[1] - ga[1]) * t, gz = ga[2] + (gb[2] - ga[2]) * t, L = Math.hypot(gx, gy, gz);
      id = pos.length / 3;
      pos.push(x0 + (ax + (bx - ax) * t) * dx, y0 + (ay + (by - ay) * t) * dy, z0 + (az + (bz - az) * t) * dz);
      if (L > 1e-20) nrm.push(-gx / L, -gy / L, -gz / L); else nrm.push(0, 1, 0);
      map.set(key, id);
      return id;
    };
    const max = o.max || 3e6;
    const emit = (a, b, c) => {
      if (a === b || b === c || a === c) return;
      const A = 3 * a, B = 3 * b, C = 3 * c, ux = pos[B] - pos[A], uy = pos[B + 1] - pos[A + 1], uz = pos[B + 2] - pos[A + 2], wx = pos[C] - pos[A], wy = pos[C + 1] - pos[A + 1], wz = pos[C + 2] - pos[A + 2];
      const fx = uy * wz - uz * wy, fy = uz * wx - ux * wz, fz = ux * wy - uy * wx;
      if (fx * (nrm[A] + nrm[B] + nrm[C]) + fy * (nrm[A + 1] + nrm[B + 1] + nrm[C + 1]) + fz * (nrm[A + 2] + nrm[B + 2] + nrm[C + 2]) < 0) idx.push(a, c, b); else idx.push(a, b, c);
    };
    for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      let m = 0;
      for (let c = 0; c < 8; c++) { const val = at(i + (c & 1), j + ((c >> 1) & 1), k + ((c >> 2) & 1)); cv[c] = val; if (val >= level) m |= 1 << c; }
      if (m === 0 || m === 255) continue;
      for (const Lp of MC.LOOPS[m]) {
        const ids = Lp.map(e => vert(i, j, k, e)), q = ids.length;
        if (q <= 4) { emit(ids[0], ids[1], ids[2]); if (q === 4) emit(ids[0], ids[2], ids[3]); continue; }
        // a longer loop: a fan round a vertex at its centre, with the mean of the loop's normals
        let px = 0, py = 0, pz = 0, gx = 0, gy = 0, gz = 0;
        for (const id of ids) { px += pos[3 * id]; py += pos[3 * id + 1]; pz += pos[3 * id + 2]; gx += nrm[3 * id]; gy += nrm[3 * id + 1]; gz += nrm[3 * id + 2]; }
        const cid = pos.length / 3, gl = Math.hypot(gx, gy, gz) || 1;
        pos.push(px / q, py / q, pz / q); nrm.push(gx / gl, gy / gl, gz / gl);
        for (let t = 0; t < q; t++) emit(cid, ids[t], ids[(t + 1) % q]);
      }
      if (idx.length > max) break;
    }
    return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), uv: new Float32Array(pos.length / 3 * 2), idx: new Uint32Array(idx) };
  };
  G.meshArea = function (g) { let s = 0; const P = g.pos, I = g.idx; for (let t = 0; t < I.length; t += 3) { const a = 3 * I[t], b = 3 * I[t + 1], c = 3 * I[t + 2]; s += v3.len(v3.cross([P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]])) / 2; } return s; };
  G.meshVolume = function (g) { let s = 0; const P = g.pos, I = g.idx; for (let t = 0; t < I.length; t += 3) { const a = 3 * I[t], b = 3 * I[t + 1], c = 3 * I[t + 2]; s += v3.dot([P[a], P[a + 1], P[a + 2]], v3.cross([P[b], P[b + 1], P[b + 2]], [P[c], P[c + 1], P[c + 2]])) / 6; } return s; };

  // ================================================================ the ray-marching maths (the shader does the same on the GPU)
  // A volume { nx, ny, nz, x0, y0, z0, dx, dy, dz, v } fills the box [x0, x0 + nx dx] x ...; voxel centres at x0 + (i + 0.5) dx.
  G.rayBox = function (o, d, lo, hi) {
    let t0 = -Infinity, t1 = Infinity;
    for (let a = 0; a < 3; a++) {
      if (Math.abs(d[a]) < 1e-12) { if (o[a] < lo[a] || o[a] > hi[a]) return null; continue; }
      let ta = (lo[a] - o[a]) / d[a], tb = (hi[a] - o[a]) / d[a]; if (ta > tb) { const t = ta; ta = tb; tb = t; }
      t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
    }
    return t1 >= Math.max(t0, 0) ? [Math.max(t0, 0), t1] : null;
  };
  G.sample3 = function (g, x, y, z) {
    const fx = clamp((x - g.x0) / g.dx - 0.5, 0, g.nx - 1), fy = clamp((y - g.y0) / g.dy - 0.5, 0, g.ny - 1), fz = clamp((z - g.z0) / g.dz - 0.5, 0, g.nz - 1);
    const i = Math.min(g.nx - 2, Math.floor(fx)), j = Math.min(g.ny - 2, Math.floor(fy)), k = Math.min(g.nz - 2, Math.floor(fz));
    const tx = Math.max(0, fx - Math.max(0, i)), ty = Math.max(0, fy - Math.max(0, j)), tz = Math.max(0, fz - Math.max(0, k)), I = Math.max(0, i), J = Math.max(0, j), K = Math.max(0, k);
    const at = (a, b, c) => g.v[Math.min(g.nx - 1, a) + g.nx * (Math.min(g.ny - 1, b) + g.ny * Math.min(g.nz - 1, c))];
    const l = (a, b, t) => a + (b - a) * t;
    return l(l(l(at(I, J, K), at(I + 1, J, K), tx), l(at(I, J + 1, K), at(I + 1, J + 1, K), tx), ty), l(l(at(I, J, K + 1), at(I + 1, J, K + 1), tx), l(at(I, J + 1, K + 1), at(I + 1, J + 1, K + 1), tx), ty), tz);
  };
  // march(volume, origin, direction, { mode: 'mip' | 'composite', lo, hi, density (per cm at full opacity), steps }):
  // MIP returns the largest windowed value t in 0..1; composite returns the opacity built up front to back
  G.march = function (g, o, d, opt) {
    opt = opt || {};
    d = v3.norm(d);
    const lo = [g.x0, g.y0, g.z0], hi = [g.x0 + g.nx * g.dx, g.y0 + g.ny * g.dy, g.z0 + g.nz * g.dz], hit = G.rayBox(o, d, lo, hi);
    if (!hit) return { value: 0, alpha: 0, len: 0 };
    const n = opt.steps || 256, dt = (hit[1] - hit[0]) / n, W0 = opt.lo === undefined ? 0 : opt.lo, W1 = opt.hi === undefined ? 1 : opt.hi;
    let mx = 0, a = 0;
    for (let s = 0; s < n; s++) {
      const t = hit[0] + (s + 0.5) * dt, v = G.sample3(g, o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t), w = clamp((v - W0) / (W1 - W0 || 1), 0, 1);
      if (w > mx) mx = w;
      const as = 1 - Math.exp(-(opt.density || 1) * Math.pow(w, opt.opacityPower || 1) * dt);
      a += (1 - a) * as;
    }
    return { value: mx, alpha: a, len: hit[1] - hit[0] };
  };

  // ================================================================ the post path's maths on the CPU (the shaders do the same)
  // The tone curve, on linear RGB: the identity while the brightest channel is at or below the knee, so hardware, label
  // backdrops and every ordinary colour keep their value; above it the brightest channel follows a shoulder that meets the
  // identity with the same slope at the knee and approaches 1, the colour keeps its hue, and very bright glow cores lean
  // towards white. Monotonic in brightness and never above 1.
  G.TONE_KNEE = 0.9;
  G.tonemap = function (c, knee) {
    const K = knee === undefined ? G.TONE_KNEE : knee, r = Math.max(0, c[0]), g = Math.max(0, c[1]), b = Math.max(0, c[2]), p = Math.max(r, g, b);
    if (p <= K) return [r, g, b];
    const d = 1 - K, np = 1 - d * d / (p - K + d), s = np / p, w = 1 - 1 / (0.15 * (p - np) + 1);
    return [r * s + (np - r * s) * w, g * s + (np - g * s) * w, b * s + (np - b * s) * w];
  };
  // n points in the unit disc spread apart (best candidate of many, a fixed seed): the soft shadow's sample kernel
  G.poisson = function (n, seed) {
    let s = (seed || 1) >>> 0; const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
    const pts = [];
    for (let i = 0; i < n; i++) {
      let best = null, bd = -1;
      for (let k = 0; k < 24 * (i + 1); k++) {
        const a = 2 * Math.PI * rnd(), r = Math.sqrt(rnd()), q = [r * Math.cos(a), r * Math.sin(a)];
        let d = Infinity; for (const p of pts) d = Math.min(d, Math.hypot(p[0] - q[0], p[1] - q[1]));
        if (pts.length === 0) d = 1 - r;                                         // the first point: near the centre
        if (d > bd) { bd = d; best = q; }
      }
      pts.push(best);
    }
    return pts;
  };
  const PD16 = new Float32Array([].concat.apply([], G.poisson(16, 7)));
  // instanceData({ matrices: Float32Array(16 n) } or { positions: [[x, y, z], ...] or Float32Array(3 n), scales: s | [s, ...] |
  //   Float32Array(3 n) }, colors: [colour, ...] (any form col() takes) or Float32Array(3 n) of linear RGB) -> { n, mat, col }
  G.instanceData = function (o) {
    o = o || {};
    const flat = (a, k) => (a && typeof a[0] === 'object' && a[0] !== null ? [].concat.apply([], Array.from(a, x => Array.from(x).slice(0, k))) : a);
    let mat, n;
    if (o.matrices) { n = Math.floor(o.matrices.length / 16); mat = new Float32Array(o.matrices.subarray ? o.matrices.subarray(0, 16 * n) : o.matrices.slice(0, 16 * n)); }
    else {
      const P = flat(o.positions || [], 3); n = Math.floor(P.length / 3); mat = new Float32Array(16 * n);
      const S = o.scales === undefined ? 1 : typeof o.scales === 'number' ? o.scales : flat(o.scales, 3), per3 = typeof S !== 'number' && S.length >= 3 * n && n > 0;
      for (let i = 0; i < n; i++) {
        const sx = typeof S === 'number' ? S : per3 ? S[3 * i] : S[i], sy = typeof S === 'number' ? S : per3 ? S[3 * i + 1] : S[i], sz = typeof S === 'number' ? S : per3 ? S[3 * i + 2] : S[i], q = 16 * i;
        mat[q] = sx; mat[q + 5] = sy; mat[q + 10] = sz; mat[q + 15] = 1; mat[q + 12] = P[3 * i]; mat[q + 13] = P[3 * i + 1]; mat[q + 14] = P[3 * i + 2];
      }
    }
    let col = null;
    if (o.colors) {
      col = new Float32Array(4 * n);
      const lin = o.colors instanceof Float32Array;
      for (let i = 0; i < n; i++) { const c = lin ? [o.colors[3 * i], o.colors[3 * i + 1], o.colors[3 * i + 2]] : G.col(o.colors[i % o.colors.length]); col[4 * i] = c[0]; col[4 * i + 1] = c[1]; col[4 * i + 2] = c[2]; col[4 * i + 3] = 1; }
    }
    return { n: n, mat: mat, col: col };
  };

  // ================================================================ support
  let SUP = null;
  G.supported = function () {
    if (SUP !== null) return SUP;
    SUP = false;
    try {
      if (typeof document === 'undefined' || /[?&]nogl\b/.test(String((window.location && window.location.search) || ''))) return SUP;
      const c = document.createElement('canvas'), gl = c.getContext && c.getContext('webgl2');
      SUP = !!(gl && typeof gl.createVertexArray === 'function' && typeof gl.texImage3D === 'function');
      if (gl) { const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); }
    } catch (e) { SUP = false; }
    return SUP;
  };
  // a word in the address such as ?glbasic or ?fps (whole word, after ? or &)
  G.urlFlag = (search, name) => new RegExp('[?&]' + name + '(?![\\w-])').test(String(search || ''));
  const SEARCH = () => { try { return String((window.location && window.location.search) || ''); } catch (e) { return ''; } };
  G.basic = G.urlFlag(SEARCH(), 'glbasic');
  // which path a new view takes: 'none' (no WebGL 2), 'basic' (8-bit, the canvas's own multisampling) or 'hdr' (the post path)
  G.pickPath = (supported, basic, caps) => (!supported ? 'none' : basic || !caps ? 'basic' : 'hdr');
  // the post path's needs, checked once on a throwaway canvas and kept: float colour buffers that can be multisampled together
  // with an RGBA8 attachment. The answer also decides whether a view's own canvas asks for antialias (the post path does its own).
  let POSTCAP;
  G.postCaps = function () {
    if (POSTCAP !== undefined) return POSTCAP;
    POSTCAP = null;
    if (!G.supported()) return POSTCAP;
    let gl = null;
    try {
      const c = document.createElement('canvas'); c.width = c.height = 8;
      gl = c.getContext('webgl2', { antialias: false, depth: false, alpha: false });
      const ext = gl && (gl.getExtension('EXT_color_buffer_float') ? 'EXT_color_buffer_float' : gl.getExtension('EXT_color_buffer_half_float') ? 'EXT_color_buffer_half_float' : '');
      if (ext) {
        const most = f => { const s = gl.getInternalformatParameter(gl.RENDERBUFFER, f, gl.SAMPLES); return s && s.length ? Math.max.apply(null, Array.from(s)) : 0; };
        const samples = Math.max(0, Math.min(4, most(gl.RGBA16F), most(gl.RGBA8), gl.getParameter(gl.MAX_SAMPLES) || 0));
        const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        const rb = (f, at) => { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); if (samples) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, f, 8, 8); else gl.renderbufferStorage(gl.RENDERBUFFER, f, 8, 8); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, r); };
        rb(gl.RGBA16F, gl.COLOR_ATTACHMENT0); rb(gl.RGBA8, gl.COLOR_ATTACHMENT1); rb(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT);
        gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
        const okMs = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
        const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, 8, 8, 0, gl.RGBA, gl.HALF_FLOAT, null);
        const fb2 = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb2); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
        const okTex = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
        if (okMs && okTex) POSTCAP = { ext: ext, samples: samples };
      }
    } catch (e) { POSTCAP = null; }
    try { const x = gl && gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } catch (e) { /* gone */ }
    return POSTCAP;
  };
  G.note = function (text, o) {
    return h('p', { class: 'gl-note', role: 'note', id: (o && o.id) || null }, BL.ui && BL.ui.icon ? BL.ui.icon('info', { size: 16 }) : null,
      h('span', { text: text || 'This browser does not offer WebGL 2, so the 2D view is shown instead of the 3D one.' }));
  };

  // ================================================================ shaders
  // Every scene shader is compiled with POST defined on the post path: it then also writes the second attachment, the glow that
  // feeds the bloom (linear rgb) and the data mask (alpha). Data materials encode with the exact sRGB curve on both paths.
  const HEAD = '#version 300 es\nprecision highp float;\nprecision highp int;\n';
  const LINE_BLOOM = 1.2;                  // additive lines feed the glow at this weight (lasers in the lit shader likewise)
  const OUT = `layout(location=0) out vec4 oC;
#ifdef POST
layout(location=1) out vec4 oB;
#define BLOOM(c, m) oB = vec4(c, m)
#else
#define BLOOM(c, m)
#endif
vec3 encS(vec3 c) { c = clamp(c, 0.0, 1.0); return mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-7)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
vec3 decS(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c)); }
`;
  const INST = 'layout(location=3) in vec4 aI0; layout(location=4) in vec4 aI1; layout(location=5) in vec4 aI2; layout(location=6) in vec4 aI3; uniform int uInst;\n';
  const LIT_VS = HEAD + INST + `layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm; layout(location=2) in vec2 aUv; layout(location=7) in vec4 aIC;
uniform mat4 uModel, uView, uProj; uniform mat3 uNrmM;
out vec3 vW; out vec3 vN; out vec2 vUv; out float vD; out vec4 vIC;
void main() {
  mat4 M = uModel; mat3 NM = uNrmM; vIC = vec4(0.0);
  if (uInst > 0) { M = uModel * mat4(aI0, aI1, aI2, aI3); NM = transpose(inverse(mat3(M))); if (uInst > 1) vIC = aIC; }
  vec4 w = M * vec4(aPos, 1.0); vW = w.xyz; vN = NM * aNrm; vUv = aUv; vec4 e = uView * w; vD = -e.z; gl_Position = uProj * e; }`;
  const LIT_FS = HEAD + `precision highp sampler2DShadow;
in vec3 vW; in vec3 vN; in vec2 vUv; in float vD; in vec4 vIC;
uniform float uData, uHl; uniform vec3 uHlCol; uniform vec2 uPd[16]; uniform vec3 uShK;
uniform vec3 uCol; uniform float uAlpha; uniform vec3 uEmit; uniform vec2 uSpec; uniform float uRim; uniform int uMode;
uniform vec3 uEye, uKeyDir, uKeyCol, uFillDir, uFillCol, uSky, uGnd;
uniform vec4 uFog; uniform vec3 uFogCol;
uniform vec4 uLas; uniform vec3 uLasCol;
uniform float uFld; uniform mat4 uBeamInv; uniform vec3 uSrc; uniform float uSAD; uniform vec4 uJaw; uniform float uMlc; uniform vec2 uLeaf[64]; uniform vec2 uLeafG; uniform vec3 uFldCol;
uniform vec4 uClip; uniform float uClipOn; uniform vec4 uZf; uniform vec2 uGrid; uniform vec4 uGlow;
uniform sampler2DShadow uShadow; uniform mat4 uLVP; uniform float uShOn; uniform sampler2D uTex;
` + OUT + `float band(float d, float aa, float w) { return 1.0 - smoothstep(w, w + aa, d); }
void main() {
  if (uClipOn > 0.5 && dot(vec4(vW, 1.0), uClip) > 0.0) discard;
  float a = uAlpha;
  vec3 C0 = vIC.a > 0.5 ? vIC.rgb : uCol;
  if (uZf.w > 0.5) a *= 1.0 - smoothstep(uZf.y - uZf.z, uZf.y, abs(vW.z - uZf.x));
  float fg = uFog.w > 0.5 && uData < 0.5 ? smoothstep(uFog.x, uFog.y, vD) * uFog.z : 0.0;      // no fog on data: the depth cue is not worth a wrong colour
  if (uMode == 3) { vec4 t = texture(uTex, vUv); float ta = uData > 0.5 ? step(0.5, t.a) : t.a; if (ta * a < 0.02) discard; oC = vec4(mix(t.rgb, pow(uFogCol, vec3(0.4545)), fg), ta * a);      // data: a texel is drawn whole or not at all, so every texel drawn holds its exact colour
     BLOOM(vec3(0.0), uData); return; }
  vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
  vec3 V = normalize(uEye - vW);
  if (uMode == 1) {
    float fr = 1.0 - abs(dot(n, V)), fall = 1.0;
    if (uGlow.w > 0.0) fall = clamp(uGlow.w / (length(vW - uGlow.xyz) + 1e-3), 0.0, 1.6);
    float k = a * (0.3 + 0.7 * fr * fr) * fall * (1.0 - fg) * (1.0 + 0.8 * uHl);
    oC = vec4(pow(C0, vec3(0.4545)) * k, k); BLOOM(C0 * k * 0.5, 0.0); return;    // glow volumes are large: half weight, or they haze the view (the planning beams)
  }
  vec3 col;
#ifdef STUDIO
  // Studio supplies the colour of the opaque model. Keep this pass for depth,
  // the actual field footprint, laser planes, collision light and selection.
  if (uMode == 5) {
    col = pow(texelFetch(uTex, ivec2(gl_FragCoord.xy), 0).rgb, vec3(2.2)) + uEmit;
    fg = 0.0;
  } else
#endif
  if (uMode == 2) col = C0 + uEmit;
  else {
    float hemi = 0.5 + 0.5 * n.y; vec3 amb = mix(uGnd, uSky, hemi);
    float kd = max(dot(n, uKeyDir), 0.0), fd = max(dot(n, uFillDir), 0.0), sh = 1.0;
    if (uShOn > 0.5 && kd > 0.0) {
      // soft shadow: 16 samples of a Poisson disc turned by a per-pixel angle; the point is first moved along its normal by
      // about a texel of the map (more where the light grazes), so flat surfaces do not shadow themselves (no acne) and the
      // remaining depth bias can stay small (shadows stay attached to what casts them)
      vec4 l = uLVP * vec4(vW + n * uShK.y * (1.0 + 2.0 * (1.0 - kd)), 1.0); vec3 s = l.xyz / l.w * 0.5 + 0.5;
      if (s.z < 1.0 && s.x > 0.0 && s.x < 1.0 && s.y > 0.0 && s.y < 1.0) {
        float an = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        mat2 rot = mat2(cos(an), sin(an), -sin(an), cos(an)); float b = uShK.z * (1.0 + 2.0 * (1.0 - kd)), acc = 0.0;
        for (int i = 0; i < 16; i++) acc += texture(uShadow, vec3(s.xy + rot * uPd[i] * uShK.x, s.z - b));
        sh = mix(0.25, 1.0, acc / 16.0);
      }
    }
    vec3 base = uMode == 4 ? (uData > 0.5 ? decS(texture(uTex, vUv).rgb) : pow(texture(uTex, vUv).rgb, vec3(2.2))) : C0;
    if (uGrid.y > 0.0) { vec2 q = vW.xz / uGrid.x; vec2 gq = abs(fract(q - 0.5) - 0.5) / max(fwidth(q), vec2(1e-4)); base *= 1.0 - uGrid.y * (1.0 - min(min(gq.x, gq.y), 1.0)); }
    vec3 Hh = normalize(uKeyDir + V);
    float sp = pow(max(dot(n, Hh), 0.0), uSpec.y) * uSpec.x;
    col = base * (amb + uKeyCol * kd * sh + uFillCol * fd) + uKeyCol * sp * sh;
    col += pow(1.0 - max(dot(n, V), 0.0), 3.0) * uRim * uSky * 1.6 + uEmit;
  }
  if (uHl > 0.0) col += uHlCol * uHl * (0.14 + 0.8 * pow(1.0 - max(dot(n, V), 0.0), 2.0));      // hover and selection (never on data surfaces)
  if (uFld > 0.5) {
    vec3 q = (uBeamInv * vec4(vW, 1.0)).xyz; float dz = uSAD - q.z;
    if (dz > 1.0) {
      vec2 p = q.xy * (uSAD / dz); vec2 aa = fwidth(p) + 0.06;
      float m = smoothstep(uJaw.x - aa.x, uJaw.x + aa.x, p.x) * (1.0 - smoothstep(uJaw.y - aa.x, uJaw.y + aa.x, p.x)) * smoothstep(uJaw.z - aa.y, uJaw.z + aa.y, p.y) * (1.0 - smoothstep(uJaw.w - aa.y, uJaw.w + aa.y, p.y));
      if (uMlc > 0.5 && m > 0.0) {
        int i = int(floor(p.y / uLeafG.x + uLeafG.y * 0.5));
        if (i >= 0 && i < int(uLeafG.y)) { vec2 L = uLeaf[i]; m *= smoothstep(L.x - aa.x, L.x + aa.x, p.x) * (1.0 - smoothstep(L.y - aa.x, L.y + aa.x, p.x)); } else m = 0.0;
      }
      col += uFldCol * m * (0.18 + 0.82 * max(dot(n, normalize(uSrc - vW)), 0.0));
    }
  }
  vec3 gb = vec3(0.0);
  if (uLas.w > 0.5) {
    vec3 d = abs(vW - uLas.xyz), aa = fwidth(vW); float l = 0.0;
    l = max(l, band(d.x, aa.x * 1.1, max(0.05, aa.x * 0.3)) * step(0.15, 1.0 - abs(n.x)));
    l = max(l, band(d.y, aa.y * 1.1, max(0.05, aa.y * 0.3)) * step(0.15, 1.0 - abs(n.y)));
    l = max(l, band(d.z, aa.z * 1.1, max(0.05, aa.z * 0.3)) * step(0.15, 1.0 - abs(n.z)));
    col = mix(col, uLasCol * 1.15, l * 0.85); gb = uLasCol * l * (uMode == 5 ? 0.46 : 1.2);
  }
  col = mix(col, uFogCol, fg);
  oC = vec4(uData > 0.5 ? encS(col) : pow(clamp(col, 0.0, 1.0), vec3(0.4545)), a);
  BLOOM(gb * (1.0 - fg), uData);
}`;
  const DEPTH_VS = HEAD + INST + `layout(location=0) in vec3 aPos; uniform mat4 uModel, uLVP; void main() { mat4 M = uModel; if (uInst > 0) M = uModel * mat4(aI0, aI1, aI2, aI3); gl_Position = uLVP * M * vec4(aPos, 1.0); }`;
  const DEPTH_FS = HEAD + `void main() { }`;
  const LINE_VS = HEAD + `layout(location=0) in vec2 aQ; layout(location=1) in vec3 aA; layout(location=2) in vec3 aB; layout(location=3) in vec4 aC; layout(location=4) in vec4 aT; layout(location=5) in float aW;
uniform mat4 uModel, uView, uProj; uniform vec2 uVp; uniform float uNear, uTime, uTimed, uWk, uCap, uHl;
out vec4 vC; out float vX; out float vS; out float vD; out float vAge; out float vHw;
void main() {
  vec3 A = aA, B = aB; vAge = 0.0;
  if (uTimed > 0.5) { if (uTime < aT.x) { gl_Position = vec4(0.0, 0.0, -2.0, 1.0); return; } float f = clamp((uTime - aT.x) / max(aT.y - aT.x, 1e-6), 0.0, 1.0); B = mix(A, B, f); vAge = uTime - aT.y; }
  vec4 va = uView * uModel * vec4(A, 1.0), vb = uView * uModel * vec4(B, 1.0); float nz = -uNear * 1.001;
  if (va.z > nz && vb.z > nz) { gl_Position = vec4(0.0, 0.0, -2.0, 1.0); return; }
  if (va.z > nz) va = mix(va, vb, (va.z - nz) / (va.z - vb.z)); else if (vb.z > nz) vb = mix(vb, va, (vb.z - nz) / (vb.z - va.z));
  vec4 ca = uProj * va, cb = uProj * vb; vec2 sa = ca.xy / ca.w * uVp * 0.5, sb = cb.xy / cb.w * uVp * 0.5, dv = sb - sa;
  float L = length(dv); vec2 dir = L > 1e-5 ? dv / L : vec2(1.0, 0.0), nr = vec2(-dir.y, dir.x);
  float w = 0.5 * aW * uWk * (1.0 + 0.7 * uHl); vec4 c = aQ.x < 0.5 ? ca : cb;
  c.xy += (nr * aQ.y * w + dir * (aQ.x * 2.0 - 1.0) * w * uCap) / (uVp * 0.5) * c.w;
  gl_Position = c; vC = aC; vX = aQ.y; vS = mix(aT.z, aT.w, aQ.x); vD = -(aQ.x < 0.5 ? va.z : vb.z); vHw = w;
}`;
  const LINE_FS = HEAD + `in vec4 vC; in float vX; in float vS; in float vD; in float vAge; in float vHw;
uniform vec2 uDash; uniform float uGlowK; uniform vec4 uFog; uniform vec2 uDecay; uniform float uData, uBloomK, uHl;
` + OUT + `void main() {
  if (uDash.x > 0.0 && mod(vS, uDash.x + uDash.y) > uDash.x) discard;
  float x = abs(vX), aa = 1.0 / max(vHw, 0.5);
  float k = mix(1.0 - smoothstep(1.0 - aa * 1.6, 1.0, x), exp(-x * x * 3.2), uGlowK), a = vC.a * k;
  if (uDecay.x > 0.0 && vAge > 0.0) a *= mix(uDecay.y, 1.0, exp(-vAge / uDecay.x));
  if (uFog.w > 0.5 && uData < 0.5) a *= 1.0 - smoothstep(uFog.x, uFog.y, vD) * uFog.z;
  oC = vec4(pow(vC.rgb, vec3(0.4545)) * a * (1.0 + 0.9 * uHl), a);
  BLOOM(vC.rgb * a * uBloomK, a * uData);
}`;
  const PT_VS = HEAD + `layout(location=0) in vec3 aP; layout(location=1) in vec4 aC; layout(location=2) in float aS;
uniform mat4 uModel, uView, uProj; uniform float uWk, uPersp, uMaxPt; out vec4 vC; out float vD;
void main() { vec4 e = uView * uModel * vec4(aP, 1.0); gl_Position = uProj * e; gl_PointSize = min(uMaxPt, uPersp > 0.0 ? aS * uPersp / max(-e.z, 1e-3) : aS * uWk); vC = aC; vD = -e.z; }`;
  const PT_FS = HEAD + `in vec4 vC; in float vD; uniform vec4 uFog;
` + OUT + `void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float r2 = dot(q, q); if (r2 > 1.0) discard; float a = vC.a * (exp(-r2 * 4.5) * 0.85 + 0.6 * (1.0 - smoothstep(0.05, 0.12, r2)));
  if (uFog.w > 0.5) a *= 1.0 - smoothstep(uFog.x, uFog.y, vD) * uFog.z; oC = vec4(pow(vC.rgb, vec3(0.4545)) * a, a); BLOOM(vC.rgb * a, 0.0); }`;
  const VOL_VS = HEAD + `layout(location=0) in vec3 aPos; uniform mat4 uModel, uView, uProj; out vec3 vL; void main() { vL = aPos; gl_Position = uProj * uView * uModel * vec4(aPos, 1.0); }`;
  const VOL_FS = HEAD + `precision highp sampler3D;
in vec3 vL; uniform sampler3D uVol; uniform vec3 uCamL, uSize, uVox; uniform vec2 uWin; uniform int uMode; uniform float uSteps, uDens, uClipOn, uFrame, uOpow; uniform vec4 uClipL;
uniform vec3 uTint0, uTint1; uniform float uData;
` + OUT + `float smp(vec3 p) { return texture(uVol, p).r; }
void main() {
  vec3 d = normalize(vL - uCamL), inv = 1.0 / d, t0 = (vec3(0.0) - uCamL) * inv, t1 = (vec3(1.0) - uCamL) * inv, tn = min(t0, t1), tf = max(t0, t1);
  float a0 = max(max(max(tn.x, tn.y), tn.z), 0.0), a1 = min(min(tf.x, tf.y), tf.z);
  if (uClipOn > 0.5) { float dn = dot(uClipL.xyz, d), sn = dot(uClipL.xyz, uCamL) + uClipL.w; if (abs(dn) > 1e-7) { float tp = -sn / dn; if (dn > 0.0) a1 = min(a1, tp); else a0 = max(a0, tp); } else if (sn > 0.0) discard; }
  if (a0 >= a1) discard;
  float len = a1 - a0; int n = int(clamp(len * uSteps, 8.0, 700.0)); float dt = len / float(n), dphys = dt * length(d * uSize);
  float jit = fract(sin(dot(gl_FragCoord.xy + uFrame, vec2(12.9898, 78.233))) * 43758.5453);
  vec3 p = uCamL + d * (a0 + dt * jit), st = d * dt;
  float w0 = uWin.x, iw = 1.0 / max(uWin.y - uWin.x, 1e-6);
  if (uMode == 0) {
    float m = -1e9; for (int i = 0; i < 700; i++) { if (i >= n) break; m = max(m, smp(p)); p += st; }
    float s = clamp((m - w0) * iw, 0.0, 1.0); oC = vec4(vec3(s), s); BLOOM(vec3(0.0), s * uData); return;
  }
  vec3 acc = vec3(0.0); float al = 0.0; vec3 ld = normalize(-d * uSize);
  for (int i = 0; i < 700; i++) {
    if (i >= n || al > 0.985) break;
    float s = clamp((smp(p) - w0) * iw, 0.0, 1.0);
    if (s > 0.004) {
      float as = 1.0 - exp(-uDens * pow(s, uOpow) * dphys);
      vec3 g = vec3(smp(p + vec3(uVox.x, 0.0, 0.0)) - smp(p - vec3(uVox.x, 0.0, 0.0)), smp(p + vec3(0.0, uVox.y, 0.0)) - smp(p - vec3(0.0, uVox.y, 0.0)), smp(p + vec3(0.0, 0.0, uVox.z)) - smp(p - vec3(0.0, 0.0, uVox.z))) / (uVox * uSize);
      float gl = length(g), sh = gl > 1e-4 ? 0.38 + 0.62 * abs(dot(g / gl, ld)) : 0.8;
      vec3 c = mix(uTint0, uTint1, s) * s * sh;
      acc += (1.0 - al) * as * c; al += (1.0 - al) * as;
    }
    p += st;
  }
  if (al < 0.002) discard;
  oC = vec4(pow(acc, vec3(0.4545)), al); BLOOM(vec3(0.0), al * uData);
}`;
  const BG_VS = HEAD + `out vec2 vP; void main() { vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); vP = p; gl_Position = vec4(p * 2.0 - 1.0, 0.9999, 1.0); }`;
  const BG_FS = HEAD + `in vec2 vP; uniform vec3 uTop, uBot; uniform float uVig;
#ifdef STUDIO
uniform bool uUseStudio; uniform sampler2D uStudio;
#endif
` + OUT + `void main() {
#ifdef STUDIO
  if (uUseStudio) { oC = vec4(texelFetch(uStudio, ivec2(gl_FragCoord.xy), 0).rgb, 1.0); BLOOM(vec3(0.0), 0.0); return; }
#endif
  vec3 c = mix(uBot, uTop, smoothstep(0.0, 1.0, vP.y)); float v = length((vP - vec2(0.5, 0.6)) * vec2(1.0, 1.25)); c *= 1.0 - uVig * smoothstep(0.3, 1.05, v); oC = vec4(c, 1.0); BLOOM(vec3(0.0), 0.0); }`;
  // ---- the post path: a full-screen triangle; the bloom's half-size steps down and up (a dual filter); the composite
  const FS_VS = HEAD + `out vec2 vUv; void main() { vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); vUv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
  const DOWN_FS = HEAD + `in vec2 vUv; uniform sampler2D uSrc; uniform vec2 uTx; out vec4 oC;
void main() { vec3 c = texture(uSrc, vUv).rgb * 4.0 + texture(uSrc, vUv - uTx).rgb + texture(uSrc, vUv + uTx).rgb + texture(uSrc, vUv + vec2(uTx.x, -uTx.y)).rgb + texture(uSrc, vUv - vec2(uTx.x, -uTx.y)).rgb; oC = vec4(c * 0.125, 1.0); }`;
  const UP_FS = HEAD + `in vec2 vUv; uniform sampler2D uSrc; uniform vec2 uTx; out vec4 oC;
void main() { vec2 t = uTx;
  vec3 c = texture(uSrc, vUv + vec2(-2.0 * t.x, 0.0)).rgb + texture(uSrc, vUv + vec2(2.0 * t.x, 0.0)).rgb + texture(uSrc, vUv + vec2(0.0, -2.0 * t.y)).rgb + texture(uSrc, vUv + vec2(0.0, 2.0 * t.y)).rgb
    + 2.0 * (texture(uSrc, vUv + t).rgb + texture(uSrc, vUv - t).rgb + texture(uSrc, vUv + vec2(t.x, -t.y)).rgb + texture(uSrc, vUv + vec2(-t.x, t.y)).rgb);
  oC = vec4(c / 12.0, 1.0); }`;
  // decode, add the bloom, the tone curve (G.tonemap), encode; data pixels (mask in the second attachment's alpha) keep their
  // stored colour and take no bloom. A faint dither only where the bloom is, against banding in its soft edge.
  // INSET (compiled only for a view that has an inset): inside the inset's rectangle (uRect, device pixels, x0 y0 x1 y1) the bloom
  // comes from a second chain that saw only the inset's glow; outside it from the chain that saw only the main view's.
  const COMP_FS = HEAD + `in vec2 vUv; uniform sampler2D uCol, uAux, uBloom; uniform float uBk, uKnee; out vec4 oC;
#ifdef INSET
uniform sampler2D uBloomB; uniform vec4 uRect;
#endif
vec3 tone(vec3 c) { c = max(c, vec3(0.0)); float p = max(c.r, max(c.g, c.b)); if (p <= uKnee) return c;
  float d = 1.0 - uKnee, np = 1.0 - d * d / (p - uKnee + d); c *= np / p; float w = 1.0 - 1.0 / (0.15 * (p - np) + 1.0); return mix(c, vec3(np), w); }
void main() {
  ivec2 ip = ivec2(gl_FragCoord.xy);
  vec3 c = texelFetch(uCol, ip, 0).rgb; float m = clamp(texelFetch(uAux, ip, 0).a, 0.0, 1.0);
#ifdef INSET
  bool ins = gl_FragCoord.x >= uRect.x && gl_FragCoord.x < uRect.z && gl_FragCoord.y >= uRect.y && gl_FragCoord.y < uRect.w;
  vec3 b = uBk > 0.0 ? (ins ? textureLod(uBloomB, vUv, 0.0) : textureLod(uBloom, vUv, 0.0)).rgb * uBk : vec3(0.0);
#else
  vec3 b = uBk > 0.0 ? texture(uBloom, vUv).rgb * uBk : vec3(0.0);
#endif
  vec3 o = pow(tone(pow(max(c, vec3(0.0)), vec3(2.2)) + b), vec3(1.0 / 2.2));
  float nz = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  o += nz / 255.0 * clamp(max(b.r, max(b.g, b.b)) * 60.0, 0.0, 1.0);
  oC = vec4(mix(o, clamp(c, 0.0, 1.0), m), 1.0);
}`;

  // ================================================================ styles
  const CSS = `
.gl-wrap { position: relative; width: 100%; background: var(--screen); overflow: hidden; }
.gl-wrap[data-studio="loading"]::after, .gl-wrap[data-studio="restoring"]::after {
  content: "Preparing Studio…"; position: absolute; left: 10px; top: 10px;
  padding: 4px 8px; border-radius: 4px; background: rgba(11, 16, 24, .86);
  color: var(--screen-ink); font: 500 var(--t-xs)/var(--lh) var(--font-b); pointer-events: none;
}
.gl-wrap[data-studio="restoring"]::after { content: "Restoring Studio…"; }
.gl-canvas { display: block; width: 100%; touch-action: none; cursor: grab; outline: none; -webkit-tap-highlight-color: transparent; }
.gl-canvas.is-drag { cursor: grabbing; }
.gl-canvas:focus-visible { outline: 2px solid var(--lamp); outline-offset: -2px; }
.gl-labels { position: absolute; inset: 0; pointer-events: none; overflow: hidden; }
.gl-leader { position:absolute; left:0; top:0; height:1px; background:rgba(228,248,250,.76); box-shadow:0 1px 1px rgba(5,16,24,.6); transform-origin:0 50%; }
.gl-leader::before { position:absolute; content:""; top:-1.5px; left:-2px; width:4px; height:4px; border-radius:50%; background:#dbfaf4; box-shadow:0 0 2px #0b1018; }
.gl-label { position: absolute; left: 0; top: 0; white-space: nowrap; font: 500 12px/1.25 var(--font-b); color: var(--screen-ink); background: rgba(11, 16, 24, .74); border: 1px solid var(--screen-line); border-radius: 5px; padding: 2px 7px; will-change: transform; }
.gl-label.dim { color: var(--screen-dim); }
.gl-label.warn { color: #ffd2d6; border-color: rgba(255, 77, 94, .7); background: rgba(60, 10, 18, .82); }
.gl-label.lamp { color: #1a1204; background: var(--lamp); border-color: var(--lamp); font-weight: 600; }
.gl-label.plain { background: none; border-color: transparent; padding: 0; text-shadow: 0 0 3px var(--screen), 0 0 6px var(--screen); }
.gl-label i { position: absolute; left: 50%; bottom: -5px; width: 1px; height: 4px; background: var(--screen-dim); }
.gl-inset { position: absolute; border: 1px solid var(--screen-line); border-radius: 6px; pointer-events: none; box-shadow: 0 0 0 1px rgba(0, 0, 0, .35); }
.gl-inset-cap { position: absolute; left: 7px; top: 5px; font: 600 12px/1.2 var(--font-d); letter-spacing: var(--ls); text-transform: none; color: var(--screen-dim); }
.gl-hint { position: absolute; left: 10px; bottom: 8px; max-width: calc(100% - 20px); font: 12px/1.3 var(--font-b); color: var(--screen-dim); background: rgba(11, 16, 24, .66); padding: 3px 8px; border-radius: 4px; pointer-events: none; transition: opacity .5s; }
.gl-hint.is-gone { opacity: 0; }
.gl-note { display: flex; gap: 8px; align-items: center; margin: 0; padding: 8px 12px; font-size: var(--t-s); color: var(--screen-dim); background: var(--screen-2); border-bottom: 1px solid var(--screen-line); }
.gl-note .ui-icon { flex: none; }
.gl-meter { position: absolute; right: 6px; top: 6px; font: 12px/1.3 var(--font-b); font-variant-numeric: tabular-nums; color: var(--screen-ink); background: rgba(11, 16, 24, .8); border: 1px solid var(--screen-line); border-radius: 4px; padding: 2px 6px; pointer-events: none; white-space: nowrap; }
@media (max-width: 600px) { .gl-hint { display: none; } .gl-tool-reset .btn-label { display: none; } }
`;

  // ================================================================ the view
  // view(box, opts): opts { aspect, height(cw), minH, maxH, dprMax, camera: { target, dist, yaw, pitch, fov, minDist, maxDist,
  //   minPitch, maxPitch }, radius (scene size, for near and far), label (canvas name), hint, shadows: { center, radius, dir },
  //   fog: [near, far, amount], bg: [top, bottom] (CSS colours), onKey(ev), onPointer(kind, ev) -> true to take it }
  G.views = [];                       // the views now open (for the console and for tests)
  G.view = function (box, opts) {
    if (!box || !G.supported()) return null;
    try { return makeView(box, opts || {}); } catch (e) { console.error(e); return null; }
  };
  // the frame-time meter (development only): ?fps in the address, or meter(true) from the console or a test
  G.meterOn = G.urlFlag(SEARCH(), 'fps');
  G.meter = function (on) { G.meterOn = on === undefined ? true : !!on; for (const v of G.views) if (v.showMeter) v.showMeter(G.meterOn); return G.meterOn; };
  let postBroken = false;               // the post path failed once here (a shader or a target): later views take the 8-bit path
  function makeView(box, o) {
    BL.addStyle('gl', CSS);
    // the post path owns multisampling (its own target), so its canvas asks for none and no depth buffer
    let post = G.pickPath(true, G.basic || postBroken, G.postCaps()) === 'hdr' ? G.postCaps() : null;
    const ctxOpts = () => ({ antialias: !post, depth: !post, stencil: false, alpha: false, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
    // the canvas is a group a keyboard can turn: its name carries the view's state, a description lists the
    // keys; the state is said once, in the name, and is not spoken at each key (no live region)
    const gid = o.id || BL.ui.uid('gl');
    let canvas = h('canvas', { class: 'gl-canvas', tabindex: '0', role: 'group', 'aria-roledescription': '3D view', 'aria-label': o.label || '3D view' });
    const labelsEl = h('div', { class: 'gl-labels', 'aria-hidden': 'true' });
    const hint = o.hint === false ? null : h('div', { class: 'gl-hint', id: gid + '-hint', text: o.hint || 'Drag to turn · Shift or right-drag to move · Ctrl and the wheel, or pinch, to zoom · double-click resets' });
    const keysEl = h('p', { class: 'sr gl-keys', id: gid + '-keys', text: 'Keys: the arrows turn and tilt the view, Shift and the arrows move it, plus and minus zoom in and out, 0 puts the view back.' });
    const wrap = h('div', { class: 'gl-wrap', id: o.id || null }, canvas, labelsEl, hint, keysEl);
    const describe = c => c.setAttribute('aria-describedby', [gid + '-keys'].concat(hint ? [hint.id] : []).join(' '));
    describe(canvas);
    box.appendChild(wrap);
    let gl = canvas.getContext('webgl2', ctxOpts());
    if (!gl) { wrap.remove(); return null; }
    const V = { canvas: canvas, el: wrap, gl: gl, nodes: [], labels: [], anims: new Set(), dead: false, lost: false, ok: true, w: 0, h: 0, dpr: 1, dirty: true, quality: 1, id: o.id || '' };
    G.views.push(V); V.afterDraw = []; V.opts = o;
    const cam0 = Object.assign({ target: [0, 0, 0], dist: 400, yaw: 30, pitch: 20, fov: 40, minDist: 10, maxDist: 5000, minPitch: -85, maxPitch: 88 }, o.camera || {});
    cam0.target = cam0.target.slice();
    const cam = Object.assign({}, cam0, { target: cam0.target.slice() });
    V.cam = cam; V.home = cam0;
    let P = null, R = null;                 // programs, shared resources
    let raf = 0, last = 0, visible = true, pendingVis = false, anim = null, vel = null, inset = null, lasers = null, field = null, clip = null;
    let VIEW = m4.id(), PROJ = m4.id(), VP = m4.id(), EYE = [0, 0, 0], NEAR = 1, LVP = m4.id(), SHT = 0, shadowDirty = true;
    const TH = {};                          // theme colours
    function readTheme() {
      const bg = o.bg || ['--screen-2', '--screen'];
      TH.top = G.srgb(bg[0]); TH.bot = G.srgb(bg[1]);
      const scr = G.col('--screen');
      TH.fog = scr; TH.sky = o.sky ? G.col(o.sky) : [0.30, 0.34, 0.42]; TH.gnd = o.gnd ? G.col(o.gnd) : [0.07, 0.075, 0.085];
      TH.hl = G.col('--lamp'); TH.las = G.col('--laser'); TH.fld = v3.scale(G.col('--lightfield'), 0.75);
      V.dirty = true;
    }
    readTheme();

    // ---- GL resources (made again after a lost context)
    // compile(vs, fs, name, defs): defs (such as '#define POST 1') go in after the #version line
    function compile(vs, fs, name, defs) {
      const put = s => (defs ? s.replace('\n', '\n' + defs + '\n') : s);
      const mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, put(src)); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error('BL.gl ' + name + ' shader: ' + gl.getShaderInfoLog(s)); return s; };
      const p = gl.createProgram(), a = mk(gl.VERTEX_SHADER, vs), b = mk(gl.FRAGMENT_SHADER, fs);
      gl.attachShader(p, a); gl.attachShader(p, b); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error('BL.gl ' + name + ' program: ' + gl.getProgramInfoLog(p));
      gl.deleteShader(a); gl.deleteShader(b);
      const locs = {};
      return { p: p, u: n => (n in locs ? locs[n] : (locs[n] = gl.getUniformLocation(p, n))) };
    }
    function init() {
      const d = post ? '#define POST 1' : '';
      const surface = o.studio ? d + '\n#define STUDIO 1' : d;
      P = { lit: compile(LIT_VS, LIT_FS, 'lit', surface), depth: compile(DEPTH_VS, DEPTH_FS, 'depth'), line: compile(LINE_VS, LINE_FS, 'line', d), pt: compile(PT_VS, PT_FS, 'point', d), vol: compile(VOL_VS, VOL_FS, 'volume', d), bg: compile(BG_VS, BG_FS, 'background', surface) };
      if (post) postInit();
      R = {};
      R.bgVao = gl.createVertexArray();
      // the corners of a line quad (a triangle strip)
      R.quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, R.quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, -1, 0, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
      // a 1 x 1 depth texture, so the shadow sampler is always valid
      R.noShadow = depthTex(1);
      R.white = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, R.white); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
      R.maxPt = (gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE) || [1, 64])[1];
      if (o.shadows) { R.shSize = 2048; R.shTex = depthTex(R.shSize); R.shFbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, R.shFbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, R.shTex, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { R.shFbo = null; } gl.bindFramebuffer(gl.FRAMEBUFFER, null); }
      for (const n of V.nodes) n.gpu = null;
      shadowDirty = true;
    }
    function depthTex(size) {
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, size, size, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, size === 1 ? new Uint32Array([0xffffffff]) : null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
      return t;
    }
    // ---- the post path's targets: a multisampled frame of two attachments (RGBA16F colour; RGBA8 glow and data mask) and a
    // depth buffer, resolved into two textures; the bloom's chain of half-size RGBA16F textures. Made again after a lost context
    // and whenever the canvas changes size.
    let PP = null, T = null;
    // the glow's strength, judged by eye on the room with the beam on and on the tracks, in both themes (DESIGN_3D.md 5a): a view's
    // bloom (0 to 1, default 1) times BLOOM_GAIN; glowing meshes feed it at half weight, lasers and additive lines at LINE_BLOOM
    const BLOOM_LEVELS = 5, BLOOM_GAIN = 0.8;
    V.bloom = clamp(o.bloom === undefined ? 1 : +o.bloom || 0, 0, 1);
    function postInit() {
      if (!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))) throw new Error('BL.gl post target: no float colour buffers in this context');
      PP = { comp: compile(FS_VS, COMP_FS, 'post composite'), down: compile(FS_VS, DOWN_FS, 'post bloom down'), up: compile(FS_VS, UP_FS, 'post bloom up'), compI: null, insetFail: false };
      T = { w: 0, h: 0 };
    }
    function postFree() {
      if (!T || V.lost) { T = T && { w: 0, h: 0 }; return; }
      for (const f of ['ms', 'r0', 'r1', 'r2']) if (T[f]) gl.deleteFramebuffer(T[f]);
      for (const r of ['rbC', 'rbA', 'rbD']) if (T[r]) gl.deleteRenderbuffer(T[r]);
      for (const t of ['tC', 'tA', 'tB']) if (T[t]) gl.deleteTexture(T[t]);
      for (const L of (T.lv || []).concat(T.lvB || [])) { gl.deleteFramebuffer(L.fb); gl.deleteTexture(L.tex); }
      T = { w: 0, h: 0 };
    }
    function tex2(w, hh, fmt, type, filter) {
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, fmt, w, hh, 0, gl.RGBA, type, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    }
    function fboTex(t) { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return f; }
    function postSize(W, H) {
      if (T.w === W && T.h === H) return;
      postFree();
      // four samples (or what the GPU offers); two on a very large canvas, where four would cost a lot of memory
      const ns = Math.min(post.samples, W * H > 4.2e6 ? 2 : 4);
      T.samples = ns;
      T.ms = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, T.ms);
      const rb = (f, at) => { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); if (ns) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, ns, f, W, H); else gl.renderbufferStorage(gl.RENDERBUFFER, f, W, H); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, r); return r; };
      T.rbC = rb(gl.RGBA16F, gl.COLOR_ATTACHMENT0); T.rbA = rb(gl.RGBA8, gl.COLOR_ATTACHMENT1); T.rbD = rb(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('BL.gl post target: the multisampled frame is incomplete');
      T.tC = tex2(W, H, gl.RGBA16F, gl.HALF_FLOAT, gl.NEAREST); T.r0 = fboTex(T.tC);
      T.tA = tex2(W, H, gl.RGBA8, gl.UNSIGNED_BYTE, gl.LINEAR); T.r1 = fboTex(T.tA);
      T.lv = [];
      for (let i = 0, w = W, hh = H; i < BLOOM_LEVELS; i++) {
        w = Math.max(1, w >> 1); hh = Math.max(1, hh >> 1); if (w < 4 || hh < 4) break;
        const t = tex2(w, hh, gl.RGBA16F, gl.HALF_FLOAT, gl.LINEAR); T.lv.push({ w: w, h: hh, tex: t, fb: fboTex(t) });
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      T.w = W; T.h = H;
    }
    // clear the frame (and, on the post path, the glow and the mask) to a colour; the scissor, when on, limits it
    function clearAll(c) {
      if (post) { gl.clearBufferfv(gl.COLOR, 0, [c[0], c[1], c[2], 1]); gl.clearBufferfv(gl.COLOR, 1, [0, 0, 0, 0]); gl.clearBufferfv(gl.DEPTH, 0, [1]); }
      else { gl.clearColor(c[0], c[1], c[2], 1); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); }
    }
    // The glow's blur chain: the dual filter down the half-size levels, then up again (added). box (or null): the rectangle, in
    // device pixels [x0, y0, x1, y1], that the passes are limited to (a scissor, grown by BLOOM_PAD texels of each level); the
    // rest of the level textures must then have been cleared. Called with a box only for the inset's chain.
    const BLOOM_PAD = 6;
    function blurChain(src0, lv, W, H, box) {
      const at = (k, L) => { const s = 2 << k; gl.scissor(Math.max(0, Math.floor(box[0] / s) - BLOOM_PAD), Math.max(0, Math.floor(box[1] / s) - BLOOM_PAD), Math.min(L.w, Math.ceil(box[2] / s) + BLOOM_PAD) - Math.max(0, Math.floor(box[0] / s) - BLOOM_PAD), Math.min(L.h, Math.ceil(box[3] / s) + BLOOM_PAD) - Math.max(0, Math.floor(box[1] / s) - BLOOM_PAD)); };
      let p = PP.down, src = src0, sw = W, sh = H; gl.useProgram(p.p); gl.uniform1i(p.u('uSrc'), 0);
      for (let k = 0; k < lv.length; k++) { const L = lv[k]; gl.bindFramebuffer(gl.FRAMEBUFFER, L.fb); gl.viewport(0, 0, L.w, L.h); if (box) at(k, L); gl.bindTexture(gl.TEXTURE_2D, src); gl.uniform2f(p.u('uTx'), 1 / sw, 1 / sh); gl.drawArrays(gl.TRIANGLES, 0, 3); src = L.tex; sw = L.w; sh = L.h; }
      p = PP.up; gl.useProgram(p.p); gl.uniform1i(p.u('uSrc'), 0); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      for (let i = lv.length - 1; i >= 1; i--) { const S = lv[i], D = lv[i - 1]; gl.bindFramebuffer(gl.FRAMEBUFFER, D.fb); gl.viewport(0, 0, D.w, D.h); if (box) at(i - 1, D); gl.bindTexture(gl.TEXTURE_2D, S.tex); gl.uniform2f(p.u('uTx'), 0.5 / S.w, 0.5 / S.h); gl.drawArrays(gl.TRIANGLES, 0, 3); }
      gl.disable(gl.BLEND);
    }
    // The second blur chain, made on the first frame that has an inset (and kept until the canvas changes size): the composite
    // variant with the rectangle test, a full-size RGBA8 texture that holds the inset's glow alone, and its own chain of levels.
    // False (once logged) if any of it fails: the view then blurs one chain, as a view without an inset does.
    function insetPost() {
      if (PP.insetFail) return false;
      try {
        if (!PP.compI) PP.compI = compile(FS_VS, COMP_FS, 'post composite (inset)', '#define INSET 1');
        if (!T.tB) {
          T.tB = tex2(T.w, T.h, gl.RGBA8, gl.UNSIGNED_BYTE, gl.LINEAR); T.r2 = fboTex(T.tB);
          T.lvB = T.lv.map(L => ({ w: L.w, h: L.h, tex: tex2(L.w, L.h, gl.RGBA16F, gl.HALF_FLOAT, gl.LINEAR), fb: 0 }));
          for (const L of T.lvB) L.fb = fboTex(L.tex);
        }
        return true;
      } catch (e) { console.error(e && e.message ? e.message : e); PP.insetFail = true; return false; }
    }
    // resolve both attachments, blur the glow, compose the canvas. With an inset (ir: its rectangle in device pixels) the glow is
    // blurred in two chains, so that neither view's glow crosses the border into the other: the main view's glow is blurred with
    // the rectangle zeroed and shows outside it, the inset's alone is blurred in a second chain and shows inside it.
    function postFinish(W, H, ir) {
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.CULL_FACE); gl.depthMask(true);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.ms);
      gl.readBuffer(gl.COLOR_ATTACHMENT0); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, T.r0); gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.readBuffer(gl.COLOR_ATTACHMENT1); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, T.r1); gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.ms); gl.readBuffer(gl.COLOR_ATTACHMENT0);
      gl.bindVertexArray(R.bgVao);
      const bk = V.bloom * BLOOM_GAIN, lv = T.lv, useBloom = bk > 0 && lv.length > 0;
      const two = useBloom && !!ir && insetPost();
      gl.activeTexture(gl.TEXTURE0);
      if (useBloom) {
        if (two) {
          // the inset's glow goes to a texture of its own (cleared, then the rectangle copied); in the main texture the rectangle's
          // glow (rgb only: the alpha is the data mask, which the composite still needs) is zeroed
          gl.bindFramebuffer(gl.FRAMEBUFFER, T.r2); gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.r1); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, T.r2);
          gl.blitFramebuffer(ir[0], ir[1], ir[2], ir[3], ir[0], ir[1], ir[2], ir[3], gl.COLOR_BUFFER_BIT, gl.NEAREST);
          gl.bindFramebuffer(gl.FRAMEBUFFER, T.r1); gl.enable(gl.SCISSOR_TEST); gl.scissor(ir[0], ir[1], ir[2] - ir[0], ir[3] - ir[1]);
          gl.colorMask(true, true, true, false); gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]); gl.colorMask(true, true, true, true); gl.disable(gl.SCISSOR_TEST);
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.ms);
          for (const L of T.lvB) { gl.bindFramebuffer(gl.FRAMEBUFFER, L.fb); gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]); }
        }
        blurChain(T.tA, lv, W, H, null);
        if (two) { gl.enable(gl.SCISSOR_TEST); gl.activeTexture(gl.TEXTURE0); blurChain(T.tB, T.lvB, W, H, ir); gl.disable(gl.SCISSOR_TEST); }
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
      const p = two ? PP.compI : PP.comp; gl.useProgram(p.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, T.tC); gl.uniform1i(p.u('uCol'), 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, T.tA); gl.uniform1i(p.u('uAux'), 1);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, useBloom ? lv[0].tex : T.tA); gl.uniform1i(p.u('uBloom'), 2);
      if (two) { gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, T.lvB[0].tex); gl.uniform1i(p.u('uBloomB'), 3); gl.uniform4f(p.u('uRect'), ir[0], ir[1], ir[2], ir[3]); }
      gl.uniform1f(p.u('uBk'), useBloom ? bk : 0); gl.uniform1f(p.u('uKnee'), G.TONE_KNEE);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (two) { gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, null); }
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0);
      gl.bindVertexArray(null);
    }
    V.path = () => (post ? 'hdr' : 'basic');
    V.setBloom = k => { V.bloom = clamp(+k || 0, 0, 1); V.dirty = true; schedule(); };
    function fail(e) { wrap.remove(); const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); G.views.splice(G.views.indexOf(V), 1); throw e; }
    try { init(); } catch (e) {
      if (!post) fail(e);
      // the post path did not start here: say why once, then a fresh canvas on the 8-bit path (with the canvas's own multisampling)
      console.error(e && e.message ? e.message : e); postBroken = true; post = null; PP = null; T = null;
      const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext();
      const c2 = h('canvas', { class: 'gl-canvas', tabindex: '0', role: 'group', 'aria-roledescription': '3D view', 'aria-label': canvas.getAttribute('aria-label') || o.label || '3D view' });
      describe(c2);
      wrap.replaceChild(c2, canvas); canvas = V.canvas = c2;
      gl = V.gl = canvas.getContext('webgl2', ctxOpts());
      if (!gl) { wrap.remove(); G.views.splice(G.views.indexOf(V), 1); return null; }
      try { init(); } catch (e2) { fail(e2); }
    }

    // ---- nodes
    function Node(kind, data, mat) {
      this.kind = kind; this.data = data; this.mat = mat || {}; this.M = m4.id(); this.N = m4.nm3(this.M); this.visible = true; this.layer = this.mat.layer || 'both'; this.order = this.mat.order || 0; this.gpu = null;
      if (this.mat.transform) this.setM(this.mat.transform);
      this.resolve();
    }
    Node.prototype.resolve = function () {
      const m = this.mat;
      this.col = m.color === undefined ? [0.6, 0.62, 0.66] : G.col(m.color);
      this.emit = m.emit ? G.col(m.emit) : [0, 0, 0];
      if (m.emitK) this.emit = v3.scale(this.emit, m.emitK);
      this.alpha = m.alpha === undefined ? 1 : m.alpha;
      this.mode = { lit: 0, glow: 1, flat: 2, tex: 3, litTex: 4 }[m.mode || 'lit'] || 0;
      this.pass = this.kind !== 'mesh' ? this.kind : this.mode === 1 ? 'add' : (this.alpha < 0.999 || m.blend) ? 'blend' : 'opaque';
      // data: colour that carries data (a colour map): no tone curve, no bloom, the exact sRGB colour. Volumes are data unless told not.
      this.isData = (this.kind === 'volume' ? m.data !== false : !!m.data) ? 1 : 0;
      if (m.texture && this.gpu && this.gpu.texSrc !== m.texture) this.texDirty = true;
    };
    Node.prototype.setM = function (M) { this.M = M instanceof Float32Array ? M : new Float32Array(M); this.N = m4.nm3(this.M); V.dirty = true; shadowDirty = true; schedule(); return this; };
    const INST_KEYS = ['matrices', 'positions', 'scales', 'colors'];
    Node.prototype.set = function (p) {
      p = p || {};
      if (this.inst && INST_KEYS.some(k => p[k] !== undefined)) {    // new instance data: matrices replace positions and scales, and the reverse
        const s = Object.assign({}, this.instSrc);
        if (p.matrices) { delete s.positions; delete s.scales; } else if (p.positions || p.scales) delete s.matrices;
        for (const k of INST_KEYS) if (p[k] !== undefined) s[k] = p[k];
        this.instSrc = s; this.inst = G.instanceData(s); this.instDirty = true; shadowDirty = true;
        p = Object.assign({}, p); for (const k of INST_KEYS) delete p[k];
      }
      Object.assign(this.mat, p); if (p.layer) this.layer = p.layer; if (p.order !== undefined) this.order = p.order; this.resolve(); V.dirty = true; if (p.texture || p.textureVersion !== undefined) this.texDirty = true; schedule(); return this;
    };
    Node.prototype.show = function (on) { if (this.visible !== !!on) { this.visible = !!on; V.dirty = true; shadowDirty = true; schedule(); } return this; };
    Node.prototype.setData = function (d) {
      freeGpu(this); this.data = d;
      if (o.studio) this.geometryVersion = (this.geometryVersion || 0) + 1;
      V.dirty = true; shadowDirty = true; schedule(); return this;
    };
    Node.prototype.remove = function () { freeGpu(this); const i = V.nodes.indexOf(this); if (i >= 0) V.nodes.splice(i, 1); V.dirty = true; shadowDirty = true; schedule(); };
    function freeGpu(n) {
      const g = n.gpu; n.gpu = null;
      if (!g || V.lost) return;
      for (const k of ['vao']) if (g[k]) gl.deleteVertexArray(g[k]);
      for (const k of ['b0', 'b1', 'b2', 'bi', 'b3', 'b4']) if (g[k]) gl.deleteBuffer(g[k]);
      if (g.tex) gl.deleteTexture(g.tex);
    }
    function upload(n) {
      const g = n.gpu = {}, d = n.data;
      g.vao = gl.createVertexArray(); gl.bindVertexArray(g.vao);
      const buf = (loc, arr, size) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0); return b; };
      if (n.kind === 'mesh' || n.kind === 'volume') {
        g.b0 = buf(0, d.pos, 3); if (d.nrm) g.b1 = buf(1, d.nrm, 3); if (d.uv) g.b2 = buf(2, d.uv, 2);
        g.bi = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.bi); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, d.idx, gl.STATIC_DRAW); g.n = d.idx.length;
        if (n.inst) uploadInst(n);
      } else if (n.kind === 'lines') {
        gl.bindBuffer(gl.ARRAY_BUFFER, R.quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        g.b0 = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, g.b0); gl.bufferData(gl.ARRAY_BUFFER, d.buf, gl.STATIC_DRAW);
        const st = 15 * 4, at = (loc, size, off) => { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, st, off * 4); gl.vertexAttribDivisor(loc, 1); };
        at(1, 3, 0); at(2, 3, 3); at(3, 4, 6); at(4, 4, 10); at(5, 1, 14); g.n = d.n;
      } else if (n.kind === 'points') {
        g.b0 = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, g.b0); gl.bufferData(gl.ARRAY_BUFFER, d.buf, gl.STATIC_DRAW);
        const st = 8 * 4; gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, st, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, st, 12); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, st, 28); g.n = d.n;
      }
      gl.bindVertexArray(null);
      if (n.kind === 'volume') uploadVolume(n);
    }
    // the per-instance attributes (a matrix in locations 3 to 6, a colour in 7), one step per instance; with the node's VAO bound
    function uploadInst(n) {
      const g = n.gpu, I = n.inst;
      if (!g.b3) g.b3 = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, g.b3); gl.bufferData(gl.ARRAY_BUFFER, I.mat, gl.DYNAMIC_DRAW);
      for (let k = 0; k < 4; k++) { gl.enableVertexAttribArray(3 + k); gl.vertexAttribPointer(3 + k, 4, gl.FLOAT, false, 64, 16 * k); gl.vertexAttribDivisor(3 + k, 1); }
      if (I.col) { if (!g.b4) g.b4 = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, g.b4); gl.bufferData(gl.ARRAY_BUFFER, I.col, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(7); gl.vertexAttribPointer(7, 4, gl.FLOAT, false, 16, 0); gl.vertexAttribDivisor(7, 1); }
      else gl.disableVertexAttribArray(7);
      n.instDirty = false;
    }
    function uploadVolume(n) {
      const g = n.gpu, vol = n.vol;
      if (g.tex) gl.deleteTexture(g.tex);
      g.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_3D, g.tex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage3D(gl.TEXTURE_3D, 0, gl.R16F, vol.nx, vol.ny, vol.nz, 0, gl.RED, gl.FLOAT, vol.v instanceof Float32Array ? vol.v : new Float32Array(vol.v));
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_3D, k, v);
      n.volDirty = false;
    }
    function uploadTex(n) {
      const g = n.gpu, src = n.mat.texture;
      if (!g.tex) g.tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, g.tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); } catch (e) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0])); }
      const f = n.mat.smooth === false ? gl.NEAREST : gl.LINEAR;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      g.texSrc = src; n.texDirty = false;
    }
    const add = n => { V.nodes.push(n); V.dirty = true; shadowDirty = true; schedule(); return n; };
    // mesh(geometry, { color, alpha, emit, spec: [strength, shininess], rim, mode: 'lit' | 'glow' | 'flat' | 'tex', texture (canvas or ImageData),
    //   lasers, field, clip, zfade: [centre z, half length, fade], grid: [spacing, strength], cast (shadow), cull, glow: [x, y, z, k],
    //   layer: 'both' | 'main' | 'inset', order, transform })
    V.mesh = (g, mat) => add(new Node('mesh', g, mat));
    // instances(geometry, material, { matrices: Float32Array(16 n) } or { positions, scales }, colors): one geometry drawn n times
    // in one call (drawElementsInstanced), each with its own matrix (after the node's own) and, if given, its own colour. A mesh
    // node in every other way: set (also new instance data), setM, show, remove, shadows, lost context.
    V.instances = function (g, mat, spec) { const n = new Node('mesh', g, mat); n.instSrc = Object.assign({}, spec || {}); n.inst = G.instanceData(n.instSrc); return add(n); };
    // lines(packed segments from G.segs(), { add, glow, dash: [on, off], timed, decay: [time, floor], cap, order, layer })
    V.lines = (d, mat) => add(new Node('lines', d, mat));
    // points(packed from G.pts(), { persp: size in world units }) — glowing sprites
    V.points = (d, mat) => add(new Node('points', d, mat));
    // volume(vol, { lo, hi, mode: 'mip' | 'composite', density, quality, tint: [low, high] }): ray marching in the box of vol
    V.volume = function (vol, mat) {
      const n = new Node('volume', geo.box(1, 1, 1), mat);
      const box = geo.box(1, 1, 1); for (let i = 0; i < box.pos.length; i++) box.pos[i] += 0.5;
      n.data = box; n.vol = vol; n.pass = 'volume';
      n.setVolume = function (v2) { n.vol = v2; n.volDirty = true; placeVol(); V.dirty = true; schedule(); };
      const placeVol = () => { const vv = n.vol; n.setM(m4.chain(m4.T(vv.x0, vv.y0, vv.z0), m4.S(vv.nx * vv.dx, vv.ny * vv.dy, vv.nz * vv.dz))); };
      placeVol();
      return add(n);
    };
    // label(text, [x, y, z], { class: 'dim' | 'warn' | 'lamp' | 'plain', dx, dy, align: 'center' | 'left' | 'right', layer }) -> { el, set, move, show, remove }
    V.label = function (text, p, lo) {
      lo = lo || {};
      const el = h('div', { class: 'gl-label' + (lo.class ? ' ' + lo.class : '') }, text);
      labelsEl.appendChild(el);
      if (ro) ro.observe(el);
      const line = lo.leader ? h('span', { class: 'gl-leader', hidden: true }) : null;
      if (line) labelsEl.insertBefore(line, labelsEl.firstChild);
      const L = { el: el, line: line, p: p.slice(), o: lo, vis: true, x: -1e9, y: -1e9, w: 0, hgt: 0,
        set(t, cls) { if (el.textContent !== t) { el.textContent = t; L.w = 0; } if (cls !== undefined) el.className = 'gl-label' + (cls ? ' ' + cls : ''); schedule(); return L; },
        move(q) { L.p = q.slice(); V.dirty = true; schedule(); return L; },
        show(on) { L.vis = !!on; V.dirty = true; schedule(); return L; },
        remove() { if (ro) ro.unobserve(el); if (line) line.remove(); el.remove(); const i = V.labels.indexOf(L); if (i >= 0) V.labels.splice(i, 1); } };
      V.labels.push(L); V.dirty = true; schedule();
      return L;
    };
    V.clear = function () { for (const n of V.nodes.slice()) n.remove(); for (const l of V.labels.slice()) l.remove(); };

    // ---- size: the kit's own measure (ui.stage.fit), so a 3D view stands inside the same cap as every picture: --stage-h where it
    // is set, at least 240 px at compact in a stage body. fill: true takes the height of the pane or stage body it stands in
    // (--stage-h there) whatever its width. A view elsewhere keeps minH and maxH as before.
    function measure() {
      const cw = Math.max(160, Math.round(wrap.clientWidth || box.clientWidth || 640)), K = BL.ui && BL.ui.stage;
      let ch = o.height ? o.height(cw) : cw * (o.aspect || 0.6);
      const cap = o.fill && K && K.cap ? K.cap(wrap) : Infinity;
      if (isFinite(cap)) ch = Math.round(cap);
      else if (K && K.fit) ch = K.fit(wrap, ch, { minH: o.minH || 220, maxH: o.maxH || 720 });
      else ch = Math.round(clamp(ch, o.minH || 220, o.maxH || 720));
      const dpr = clamp((window.devicePixelRatio || 1) * V.quality, 1, o.dprMax || 2), bw = Math.round(cw * dpr), bh = Math.round(ch * dpr);
      if (canvas.width !== bw || canvas.height !== bh) { canvas.width = bw; canvas.height = bh; V.dirty = true; }
      if (canvas.style.height !== ch + 'px') canvas.style.height = ch + 'px';
      V.w = cw; V.h = ch; V.dpr = bw / cw;
    }
    measure();

    // ---- camera
    function camMats(c, asp) {
      const eye = G.orbitEye(c), rad = o.radius || c.dist;
      const near = Math.max(0.5, c.dist - rad * 1.6, c.dist * 0.02), far = c.dist + rad * 2.5;
      return { eye: eye, near: near, view: m4.lookAt(eye, c.target, [0, 1, 0]), proj: m4.persp(c.fov * D2R, asp, near, far) };
    }
    V.setCamera = function (p, animate) {
      const to = Object.assign({}, cam, p || {}); to.target = (p && p.target ? p.target : cam.target).slice();
      to.pitch = clamp(to.pitch, cam.minPitch, cam.maxPitch); to.dist = clamp(to.dist, cam.minDist, cam.maxDist);
      if (animate && !reduced()) { anim = { from: { target: cam.target.slice(), dist: cam.dist, yaw: cam.yaw, pitch: cam.pitch, fov: cam.fov }, to: to, t: 0 }; }
      else { Object.assign(cam, to); anim = null; }
      vel = null; V.dirty = true; schedule();
      if (!anim && V._stateSoon) V._stateSoon();     // a preset or a tour step: the name follows the view (an animation says it at its end)
    };
    V.reset = animate => V.setCamera({ target: V.home.target.slice(), dist: V.home.dist, yaw: V.home.yaw, pitch: V.home.pitch, fov: V.home.fov }, animate !== false);
    V.setHome = function (p) { Object.assign(V.home, p); if (p.target) V.home.target = p.target.slice(); };
    V.zoom = f => V.setCamera({ dist: cam.dist * f }, true);
    function stepCam(dt) {
      let more = false;
      if (anim) {
        anim.t = Math.min(1, anim.t + dt / 0.45); const e = 1 - Math.pow(1 - anim.t, 3), A = anim.from, B = anim.to;
        let dy = B.yaw - A.yaw; dy = ((dy + 540) % 360) - 180;
        cam.yaw = A.yaw + dy * e; cam.pitch = A.pitch + (B.pitch - A.pitch) * e; cam.dist = A.dist * Math.pow(B.dist / A.dist, e); cam.fov = A.fov + (B.fov - A.fov) * e; cam.target = v3.lerp(A.target, B.target, e);
        if (anim.t >= 1) { anim = null; if (V._stateSoon) V._stateSoon(); } else more = true; V.dirty = true;
      }
      if (vel && !drag) {
        const k = Math.exp(-dt * 5.5); cam.yaw += vel[0] * dt; cam.pitch = clamp(cam.pitch + vel[1] * dt, cam.minPitch, cam.maxPitch); vel[0] *= k; vel[1] *= k;
        if (Math.abs(vel[0]) + Math.abs(vel[1]) < 0.5) vel = null; else more = true; V.dirty = true;
      }
      return more;
    }

    // ---- interaction: drag to orbit, shift / right / two fingers to pan, ctrl + wheel or pinch to zoom, keys
    const ptrs = new Map(); let drag = null, pinch = null, hintGone = false, lastTap = 0;
    // V.onCamMove: functions called when a person moves the camera by hand (a drag, a pinch, the wheel, a key); a press or a
    // click that does not move it calls none (gl_scene.js leaves a viewpoint only then)
    V.onCamMove = [];
    // the state of the view in words: on the canvas's name, a moment after the view stops moving (a hand move, a preset, a tour)
    let baseLabel = o.label || '3D view', stateT = 0;
    const deg = v => Math.round(((v % 360) + 540) % 360 - 180);
    V._stateSoon = () => stateSoon();
    const stateText = () => 'Turned ' + deg(cam.yaw) + ' degrees, tilted ' + Math.round(cam.pitch) + ' degrees, ' + (cam.dist < cam0.dist * 0.95 ? 'zoomed in' : cam.dist > cam0.dist * 1.05 ? 'zoomed out' : 'at the usual distance') + '.';
    const sayState = () => { stateT = 0; if (V.dead) return; const t = stateText(); canvas.setAttribute('aria-label', baseLabel.replace(/[.\s]+$/, '') + ': ' + t.replace(/\.$/, '')); };
    const stateSoon = () => { if (stateT) clearTimeout(stateT); stateT = setTimeout(sayState, 250); };
    const handMoved = () => { stateSoon(); for (const f of V.onCamMove) { try { f(); } catch (e) { console.error(e); } } };
    const local = ev => { const r = canvas.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };
    const goneHint = () => { if (hint && !hintGone) { hintGone = true; hint.classList.add('is-gone'); } };
    function pan(dx, dy) {
      const c = camMats(cam, V.w / V.h), s = 2 * cam.dist * Math.tan(cam.fov * D2R / 2) / V.h, vm = c.view, right = [vm[0], vm[4], vm[8]], up = [vm[1], vm[5], vm[9]];
      cam.target = v3.add(cam.target, v3.add(v3.scale(right, -dx * s), v3.scale(up, dy * s)));
    }
    function onDown(ev) {
      if (o.onPointer && o.onPointer('down', ev, local(ev)) === true) return;
      const p = local(ev); ptrs.set(ev.pointerId, p);
      try { canvas.setPointerCapture(ev.pointerId); } catch (e) { /* not essential */ }
      anim = null; vel = null; goneHint();
      if (ptrs.size === 2) { const q = Array.from(ptrs.values()); pinch = { d: Math.hypot(q[0][0] - q[1][0], q[0][1] - q[1][1]) || 1, dist: cam.dist, mid: [(q[0][0] + q[1][0]) / 2, (q[0][1] + q[1][1]) / 2] }; drag = null; return; }
      drag = { x: p[0], y: p[1], pan: ev.shiftKey || ev.button === 2 || ev.button === 1, t: performance.now(), vx: 0, vy: 0 };
      canvas.classList.add('is-drag');
      const now = performance.now(); if (now - lastTap < 320 && ev.pointerType !== 'mouse') { V.reset(true); drag = null; } lastTap = now;
    }
    function onMove(ev) {
      if (!ptrs.has(ev.pointerId)) { if (o.onPointer) o.onPointer('hover', ev, local(ev)); return; }
      const p = local(ev); ptrs.set(ev.pointerId, p);
      if (pinch && ptrs.size === 2) {
        const q = Array.from(ptrs.values()), d = Math.hypot(q[0][0] - q[1][0], q[0][1] - q[1][1]) || 1, mid = [(q[0][0] + q[1][0]) / 2, (q[0][1] + q[1][1]) / 2];
        cam.dist = clamp(pinch.dist * pinch.d / d, cam.minDist, cam.maxDist); pan(mid[0] - pinch.mid[0], mid[1] - pinch.mid[1]); pinch.mid = mid;
        handMoved(); V.dirty = true; schedule(); return;
      }
      if (!drag) return;
      const dx = p[0] - drag.x, dy = p[1] - drag.y, now = performance.now(), dt = Math.max(1, now - drag.t) / 1000;
      if (!dx && !dy) return;
      drag.x = p[0]; drag.y = p[1]; drag.t = now;
      if (drag.pan) pan(dx, dy);
      else { const k = 220 / Math.max(240, Math.min(V.w, 900)); cam.yaw -= dx * k; cam.pitch = clamp(cam.pitch + dy * k, cam.minPitch, cam.maxPitch); drag.vx = -dx * k / dt; drag.vy = dy * k / dt; }
      handMoved(); V.dirty = true; schedule();
    }
    function onUp(ev) {
      if (o.onPointer && o.onPointer('up', ev, local(ev)) === true) return;
      ptrs.delete(ev.pointerId);
      if (ptrs.size < 2) pinch = null;
      if (drag && !drag.pan && !reduced() && performance.now() - drag.t < 80 && Math.abs(drag.vx) + Math.abs(drag.vy) > 20) vel = [clamp(drag.vx, -400, 400), clamp(drag.vy, -300, 300)];
      if (!ptrs.size) { drag = null; canvas.classList.remove('is-drag'); }
      schedule();
    }
    function onWheel(ev) {
      if (!(ev.ctrlKey || ev.metaKey)) return;
      ev.preventDefault(); goneHint();
      cam.dist = clamp(cam.dist * Math.exp(clamp(ev.deltaY, -100, 100) * 0.0028), cam.minDist, cam.maxDist); anim = null; handMoved(); V.dirty = true; schedule();
    }
    function onKey(ev) {
      if (o.onKey && o.onKey(ev) === true) { ev.preventDefault(); return; }
      const k = ev.key, st = ev.shiftKey;
      let used = true;
      if (k === 'ArrowLeft') { if (st) pan(30, 0); else cam.yaw += 5; } else if (k === 'ArrowRight') { if (st) pan(-30, 0); else cam.yaw -= 5; }
      else if (k === 'ArrowUp') { if (st) pan(0, 30); else cam.pitch = clamp(cam.pitch + 4, cam.minPitch, cam.maxPitch); } else if (k === 'ArrowDown') { if (st) pan(0, -30); else cam.pitch = clamp(cam.pitch - 4, cam.minPitch, cam.maxPitch); }
      else if (k === '+' || k === '=' || k === 'PageUp') V.zoom(0.85); else if (k === '-' || k === '_' || k === 'PageDown') V.zoom(1 / 0.85);
      else if (k === '0' || k === 'Home') V.reset(true); else used = false;
      if (used) { ev.preventDefault(); goneHint(); handMoved(); anim = k === '0' || k === 'Home' || k === '+' || k === '-' || k === '=' || k === '_' || k === 'PageUp' || k === 'PageDown' ? anim : null; V.dirty = true; schedule(); }
    }
    const onDbl = ev => { if (o.onPointer && o.onPointer('dblclick', ev, local(ev)) === true) return; V.reset(true); };
    const noMenu = ev => ev.preventDefault();
    canvas.addEventListener('pointerdown', onDown); canvas.addEventListener('pointermove', onMove); canvas.addEventListener('pointerup', onUp); canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('wheel', onWheel, { passive: false }); canvas.addEventListener('keydown', onKey); canvas.addEventListener('dblclick', onDbl); canvas.addEventListener('contextmenu', noMenu);

    // ---- pause when hidden or off screen; size and theme; a lost context comes back
    let io = null, ro = null;
    try { io = new IntersectionObserver(es => { for (const e of es) visible = e.isIntersecting; if (visible && pendingVis) { pendingVis = false; schedule(); } }, { rootMargin: '80px' }); io.observe(wrap); } catch (e) { io = null; }
    const onVis = () => { if (!document.hidden && pendingVis) { pendingVis = false; schedule(); } };
    document.addEventListener('visibilitychange', onVis);
    try { ro = new ResizeObserver(entries => { let changed = entries.some(e => e.target === wrap); for (const L of V.labels) if (!L.el.hidden && (L.w !== L.el.offsetWidth || L.hgt !== L.el.offsetHeight)) { L.w = 0; changed = true; } if (changed) { measure(); V.dirty = true; schedule(); } }); ro.observe(wrap); } catch (e) { ro = null; }
    const onBudget = () => { if (!wrap.isConnected) return; const was = V.h; measure(); if (V.h !== was) { V.dirty = true; schedule(); } };      // the stage budget has changed
    document.addEventListener('bl:stagebudget', onBudget);
    const offTheme = BL.onTheme ? BL.onTheme(() => { readTheme(); schedule(); }) : () => {};
    const onLost = ev => { ev.preventDefault(); V.lost = true; if (raf) { cancelAnimationFrame(raf); raf = 0; } };
    // everything on the GPU is made again: programs, nodes (from their CPU copies), the post path's targets, the timer queries
    const onRestored = () => {
      V.lost = false; ST.q = []; ST.tq = undefined; qNow = null;
      R = null; PP = null; for (const n of V.nodes) n.gpu = null; if (B8) B8 = { w: 0, h: 0 };      // all gone with the old context
      try { init(); } catch (e) { if (!post) { console.error(e); return; } dropPost(e); }
      V.dirty = true; schedule();
    };
    canvas.addEventListener('webglcontextlost', onLost); canvas.addEventListener('webglcontextrestored', onRestored);

    // ---- the frame loop: frames only while something changes or moves, and only when the view can be seen
    function schedule() {
      if (V.dead || V.lost || raf) return;
      if (!visible || document.hidden) { pendingVis = true; return; }
      raf = requestAnimationFrame(frame);
    }
    V.redraw = () => { V.dirty = true; schedule(); };
    // animate(fn): fn(dt seconds, t seconds) is called every frame until it returns something other than true
    V.animate = fn => { V.anims.add(fn); schedule(); return () => V.anims.delete(fn); };
    function frame(now) {
      raf = 0;
      if (V.dead || V.lost) return;
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60; last = now;
      let more = stepCam(dt);
      for (const f of Array.from(V.anims)) { let r = false; try { r = f(dt, now / 1000) === true; } catch (e) { console.error(e); } if (r) more = true; else V.anims.delete(f); V.dirty = true; }
      if (V.dirty) render();
      const moving = !!(drag || pinch || vel || anim);
      if (V.moving && !moving && V.nodes.some(nd => nd.kind === 'volume')) { V.moving = false; V.dirty = true; more = true; } else V.moving = moving;      // volumes march with fewer steps while the view moves, then once more in full
      if (more || drag || pinch) schedule(); else last = 0;
    }

    // ---- drawing
    function lightMats() {
      const s = o.shadows; if (!s) return;
      const dir = v3.norm(s.dir || [-0.35, 1, 0.25]), c = s.center || [0, 0, 0], r = s.radius || 300, eye = v3.add(c, v3.scale(dir, r * 2));
      LVP = m4.mul(m4.ortho(-r, r, -r, r, r * 0.2, r * 4), m4.lookAt(eye, c, Math.abs(dir[1]) > 0.95 ? [0, 0, -1] : [0, 1, 0]));
      SHT = R.shSize ? 2 * r / R.shSize : 0;
    }
    function lit(p, n, useStudio) {
      if (!n.gpu) upload(n);
      gl.uniformMatrix4fv(p.u('uModel'), false, n.M); gl.uniformMatrix3fv(p.u('uNrmM'), false, n.N);
      const m = n.mat;
      gl.uniform3fv(p.u('uCol'), n.col); gl.uniform1f(p.u('uAlpha'), n.alpha); gl.uniform3fv(p.u('uEmit'), n.emit);
      gl.uniform2f(p.u('uSpec'), m.spec ? m.spec[0] : 0.25, m.spec ? m.spec[1] : 40); gl.uniform1f(p.u('uRim'), m.rim === undefined ? 0.12 : m.rim); gl.uniform1i(p.u('uMode'), useStudio ? 5 : n.mode);
      gl.uniform1f(p.u('uFld'), field && m.field ? 1 : 0);
      gl.uniform4f(p.u('uLas'), lasers ? lasers.iso[0] : 0, lasers ? lasers.iso[1] : 0, lasers ? lasers.iso[2] : 0, lasers && m.lasers !== false && n.mode === 0 ? 1 : 0);
      gl.uniform1f(p.u('uClipOn'), clip && m.clip ? 1 : 0);
      const z = m.zfade; gl.uniform4f(p.u('uZf'), z ? z[0] : 0, z ? z[1] : 0, z ? z[2] : 0, z ? 1 : 0);
      const gr = m.grid; gl.uniform2f(p.u('uGrid'), gr ? gr[0] : 1, gr ? gr[1] : 0);
      const gw = m.glow; gl.uniform4f(p.u('uGlow'), gw ? gw[0] : 0, gw ? gw[1] : 0, gw ? gw[2] : 0, gw ? gw[3] : 0);
      gl.uniform1f(p.u('uShOn'), R.shFbo && o.shadows && m.receive !== false ? 1 : 0);
      gl.uniform1f(p.u('uData'), n.isData); gl.uniform1f(p.u('uHl'), n.isData ? 0 : n.hl || 0); gl.uniform1i(p.u('uInst'), n.inst ? (n.inst.col ? 2 : 1) : 0);
      if (useStudio) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, R.studioTex); }
      else if (n.mode >= 3) { if (!n.gpu.tex || n.texDirty) uploadTex(n); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, n.gpu.tex); }
      else { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, R.white); }
    }
    function frameUniforms(p, c) {
      gl.uniformMatrix4fv(p.u('uView'), false, c.view); gl.uniformMatrix4fv(p.u('uProj'), false, c.proj); gl.uniform3fv(p.u('uEye'), c.eye);
      const kd = v3.norm(o.key || [-0.45, 0.85, 0.55]), fd = v3.norm(o.fill || [0.6, 0.25, -0.5]);
      gl.uniform3fv(p.u('uKeyDir'), kd); gl.uniform3fv(p.u('uKeyCol'), o.keyCol || [0.95, 0.92, 0.86]); gl.uniform3fv(p.u('uFillDir'), fd); gl.uniform3fv(p.u('uFillCol'), o.fillCol || [0.18, 0.22, 0.3]);
      gl.uniform3fv(p.u('uSky'), TH.sky); gl.uniform3fv(p.u('uGnd'), TH.gnd);
      const f = o.fog; gl.uniform4f(p.u('uFog'), f ? f[0] : 0, f ? f[1] : 1, f ? f[2] : 0, f ? 1 : 0); gl.uniform3fv(p.u('uFogCol'), TH.fog);
      gl.uniform3fv(p.u('uLasCol'), TH.las); gl.uniform3fv(p.u('uHlCol'), TH.hl);
      if (field) {
        gl.uniformMatrix4fv(p.u('uBeamInv'), false, field.inv); gl.uniform3fv(p.u('uSrc'), field.src); gl.uniform1f(p.u('uSAD'), field.sad);
        gl.uniform4fv(p.u('uJaw'), field.jaws); gl.uniform3fv(p.u('uFldCol'), field.col || TH.fld);
        gl.uniform1f(p.u('uMlc'), field.leaves ? 1 : 0);
        if (field.leaves) { gl.uniform2fv(p.u('uLeaf'), field.leaves); gl.uniform2f(p.u('uLeafG'), field.leafW, field.leafN); }
      }
      if (clip) gl.uniform4fv(p.u('uClip'), clip);
      gl.uniformMatrix4fv(p.u('uLVP'), false, LVP);
      // the soft shadow: kernel radius in map units (3.5 texels), the world size of a texel (the normal offset), the depth bias
      gl.uniform2fv(p.u('uPd'), PD16); gl.uniform3f(p.u('uShK'), R.shSize ? 3.5 / R.shSize : 0, SHT, 0.00035);
      gl.uniform1i(p.u('uShadow'), 1); gl.uniform1i(p.u('uTex'), 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, R.shFbo && o.shadows ? R.shTex : R.noShadow);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, R.white);
    }
    const inLayer = (n, layer) => n.visible && (n.layer === 'both' || n.layer === layer);
    function drawMesh(n) {
      if (!n.gpu) upload(n);
      gl.bindVertexArray(n.gpu.vao);
      if (!n.inst) { gl.drawElements(gl.TRIANGLES, n.gpu.n, gl.UNSIGNED_INT, 0); return; }
      if (n.instDirty) uploadInst(n);
      if (n.inst.n) gl.drawElementsInstanced(gl.TRIANGLES, n.gpu.n, gl.UNSIGNED_INT, 0, n.inst.n);
    }
    function renderShadow() {
      if (!R.shFbo || !o.shadows) return;
      lightMats();
      gl.bindFramebuffer(gl.FRAMEBUFFER, R.shFbo); gl.viewport(0, 0, R.shSize, R.shSize);
      gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2.0);
      const p = P.depth; gl.useProgram(p.p); gl.uniformMatrix4fv(p.u('uLVP'), false, LVP);
      gl.disable(gl.CULL_FACE);
      for (const n of V.nodes) if (n.kind === 'mesh' && n.pass === 'opaque' && n.mat.cast !== false && inLayer(n, 'main')) { gl.uniformMatrix4fv(p.u('uModel'), false, n.M); gl.uniform1i(p.u('uInst'), n.inst ? 1 : 0); drawMesh(n); }
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      shadowDirty = false;
    }
    function scene(c, layer, vp) {
      const vw = vp[2], vh = vp[3];
      // Data surfaces (data: true) are drawn after every translucent surface that is not data, so nothing but light (glowing
      // meshes, glowing lines, sprites) and overlays is ever drawn over them: a translucent cover, its tint and its highlight
      // never land on a colour that carries data. The order: opaque meshes, volumes, plain lines, translucent meshes, opaque
      // data, translucent data, light, overlays.
      let p = P.lit;
      // opaque meshes (and texture cut-outs); isD: the data surfaces or the others
      const opaque = isD => {
        const L = V.nodes.filter(n => n.kind === 'mesh' && n.pass === 'opaque' && (n.isData > 0) === isD && inLayer(n, layer)); if (!L.length) return;
        gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND);
        p = P.lit; gl.useProgram(p.p); frameUniforms(p, c);
        for (const n of L) {
          if (n.mat.cull === false || n.mode === 3) gl.disable(gl.CULL_FACE); else { gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); }
          lit(p, n, R.studioTex && layer === 'main' && !isD && n.mat.studio); drawMesh(n);
        }
      };
      // translucent meshes: back faces of all, then front faces in reverse order (nested shells composite correctly)
      const blend = isD => {
        const tr = V.nodes.filter(n => n.kind === 'mesh' && n.pass === 'blend' && (n.isData > 0) === isD && inLayer(n, layer)).sort((a, b) => a.order - b.order); if (!tr.length) return;
        p = P.lit; gl.useProgram(p.p); frameUniforms(p, c);
        gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.enable(gl.CULL_FACE);
        gl.cullFace(gl.FRONT); for (const n of tr) if (n.mat.cull !== 'back') { lit(p, n); drawMesh(n); }
        gl.cullFace(gl.BACK); for (let i = tr.length - 1; i >= 0; i--) { lit(p, tr[i]); drawMesh(tr[i]); }
      };
      opaque(false);
      // volumes, over what is behind them
      const vols = V.nodes.filter(n => n.kind === 'volume' && inLayer(n, layer));
      if (vols.length) {
        p = P.vol; gl.useProgram(p.p); gl.uniformMatrix4fv(p.u('uView'), false, c.view); gl.uniformMatrix4fv(p.u('uProj'), false, c.proj);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.enable(gl.CULL_FACE); gl.cullFace(gl.FRONT);
        for (const n of vols) {
          if (!n.gpu) upload(n); if (n.volDirty) uploadVolume(n);
          const vv = n.vol, m = n.mat, inv = m4.inv(n.M), cl = m4.apply(inv, c.eye), size = [vv.nx * vv.dx, vv.ny * vv.dy, vv.nz * vv.dz];
          gl.uniformMatrix4fv(p.u('uModel'), false, n.M); gl.uniform3fv(p.u('uCamL'), cl); gl.uniform3fv(p.u('uSize'), size); gl.uniform3f(p.u('uVox'), 1.5 / vv.nx, 1.5 / vv.ny, 1.5 / vv.nz);
          gl.uniform2f(p.u('uWin'), m.lo === undefined ? 0 : m.lo, m.hi === undefined ? 1 : m.hi); gl.uniform1i(p.u('uMode'), m.mode === 'composite' ? 1 : 0);
          gl.uniform1f(p.u('uSteps'), Math.max(vv.nx, vv.ny, vv.nz) * 1.6 * (m.quality || 1) * (V.quality < 1 || V.moving ? 0.55 : 1)); gl.uniform1f(p.u('uDens'), m.density || 0.6); gl.uniform1f(p.u('uFrame'), 0); gl.uniform1f(p.u('uOpow'), m.opacityPower || 1);
          const t0 = G.col(m.tint ? m.tint[0] : [0.78, 0.84, 0.95]), t1 = G.col(m.tint ? m.tint[1] : [1, 0.97, 0.9]); gl.uniform3fv(p.u('uTint0'), t0); gl.uniform3fv(p.u('uTint1'), t1);
          if (m.clip) { const n2 = m.clip; // a world plane [a, b, c, d] taken into the box's unit coordinates
            const nl = [n2[0] * size[0], n2[1] * size[1], n2[2] * size[2]], dl = n2[0] * vv.x0 + n2[1] * vv.y0 + n2[2] * vv.z0 + n2[3];
            gl.uniform4f(p.u('uClipL'), nl[0], nl[1], nl[2], dl); gl.uniform1f(p.u('uClipOn'), 1); } else gl.uniform1f(p.u('uClipOn'), 0);
          gl.uniform1f(p.u('uData'), n.isData);
          gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_3D, n.gpu.tex); gl.uniform1i(p.u('uVol'), 0);
          drawMesh(n);
        }
        gl.bindTexture(gl.TEXTURE_3D, null);
      }
      // plain lines that are not glowing (outlines), drawn over the opaque scene
      const lineNodes = V.nodes.filter(n => n.kind === 'lines' && inLayer(n, layer));
      // add: glowing (additive) lines; over: overlays (no depth test), drawn last over everything
      const drawLines = (add, over) => {
        const L = lineNodes.filter(n => (over ? n.mat.depthTest === false : n.mat.depthTest !== false && !!n.mat.add === add)); if (!L.length) return;
        p = P.line; gl.useProgram(p.p); gl.uniformMatrix4fv(p.u('uView'), false, c.view); gl.uniformMatrix4fv(p.u('uProj'), false, c.proj);
        gl.uniform2f(p.u('uVp'), vw, vh); gl.uniform1f(p.u('uNear'), c.near); gl.uniform1f(p.u('uWk'), V.dpr);
        const f = o.fog; gl.uniform4f(p.u('uFog'), f ? f[0] : 0, f ? f[1] : 1, f ? f[2] : 0, f ? 1 : 0);
        gl.disable(gl.CULL_FACE); gl.depthMask(false); gl.enable(gl.BLEND);
        for (const n of L) {
          if (!n.gpu) upload(n); if (!n.gpu.n) continue;
          const m = n.mat; gl.uniformMatrix4fv(p.u('uModel'), false, n.M);
          gl.blendFunc(gl.ONE, m.add ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
          gl.uniform1f(p.u('uTime'), m.time || 0); gl.uniform1f(p.u('uTimed'), m.timed ? 1 : 0); gl.uniform1f(p.u('uCap'), m.cap === undefined ? (m.add ? 0 : 1) : m.cap);
          gl.uniform2f(p.u('uDash'), m.dash ? m.dash[0] : 0, m.dash ? m.dash[1] : 0); gl.uniform1f(p.u('uGlowK'), m.glow === undefined ? (m.add ? 1 : 0) : m.glow);
          gl.uniform2f(p.u('uDecay'), m.decay ? m.decay[0] : 0, m.decay ? m.decay[1] : 1);
          gl.uniform1f(p.u('uData'), n.isData); gl.uniform1f(p.u('uHl'), n.isData ? 0 : n.hl || 0); gl.uniform1f(p.u('uBloomK'), m.add && m.bloom !== false ? LINE_BLOOM : 0);
          if (m.depthTest === false) gl.disable(gl.DEPTH_TEST); else gl.enable(gl.DEPTH_TEST);
          gl.bindVertexArray(n.gpu.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n.gpu.n);
        }
        gl.enable(gl.DEPTH_TEST);
      };
      drawLines(false);
      blend(false); opaque(true); blend(true);
      // light: glowing meshes, glowing lines, sprites
      const ad = V.nodes.filter(n => n.kind === 'mesh' && n.pass === 'add' && inLayer(n, layer));
      if (ad.length) {
        p = P.lit; gl.useProgram(p.p); frameUniforms(p, c);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); gl.disable(gl.CULL_FACE);
        for (const n of ad) { lit(p, n); drawMesh(n); }
      }
      drawLines(true);
      const pts = V.nodes.filter(n => n.kind === 'points' && inLayer(n, layer));
      if (pts.length) {
        p = P.pt; gl.useProgram(p.p); gl.uniformMatrix4fv(p.u('uView'), false, c.view); gl.uniformMatrix4fv(p.u('uProj'), false, c.proj); gl.uniform1f(p.u('uWk'), V.dpr); gl.uniform1f(p.u('uMaxPt'), R.maxPt);
        const f = o.fog; gl.uniform4f(p.u('uFog'), f ? f[0] : 0, f ? f[1] : 1, f ? f[2] : 0, f ? 1 : 0);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
        for (const n of pts) { if (!n.gpu) upload(n); if (!n.gpu.n) continue; gl.uniformMatrix4fv(p.u('uModel'), false, n.M); gl.uniform1f(p.u('uPersp'), n.mat.persp ? n.mat.persp * vh / (2 * Math.tan(c.fov * D2R / 2)) : 0); if (n.mat.depthTest === false) gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(n.gpu.vao); gl.drawArrays(gl.POINTS, 0, n.gpu.n); gl.enable(gl.DEPTH_TEST); }
      }
      drawLines(null, true);
      gl.bindVertexArray(null); gl.depthMask(true); gl.disable(gl.BLEND);
    }
    // ---- the 8-bit path in a canvas that was made for the post path (that canvas has no depth buffer or multisampling of its own):
    // a frame of its own, RGBA8 with depth (multisampled where offered), resolved and copied to the canvas. Used only after the
    // post path failed at run time (a target at a new size, or after a lost context), so occlusion and edges stay as they were.
    let B8 = null;
    function b8Free() {
      if (B8 && !V.lost) { for (const f of ['ms', 'r0']) if (B8[f]) gl.deleteFramebuffer(B8[f]); for (const r of ['rbC', 'rbD', 'rb0']) if (B8[r]) gl.deleteRenderbuffer(B8[r]); }
      if (B8) B8 = { w: 0, h: 0 };
    }
    function b8Size(W, H) {
      if (B8.w === W && B8.h === H) return;
      b8Free();
      const ns = Math.min(4, gl.getParameter(gl.MAX_SAMPLES) || 0);
      const rb = (f, at, k) => { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); if (k) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, k, f, W, H); else gl.renderbufferStorage(gl.RENDERBUFFER, f, W, H); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, r); return r; };
      B8.ms = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, B8.ms);
      B8.rbC = rb(gl.RGBA8, gl.COLOR_ATTACHMENT0, ns); B8.rbD = rb(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT, ns);
      const okMs = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      if (okMs && ns) { B8.r0 = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, B8.r0); B8.rb0 = rb(gl.RGBA8, gl.COLOR_ATTACHMENT0, 0); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (!okMs) throw new Error('BL.gl 8-bit frame: incomplete');
      B8.samples = ns; B8.w = W; B8.h = H;
    }
    // multisampled to single-sampled (formats alike), then to the canvas (a plain copy, which may change the format)
    function b8Finish(W, H) {
      gl.disable(gl.SCISSOR_TEST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, B8.ms);
      if (B8.r0) { gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, B8.r0); gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, B8.r0); }
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null); gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    // the programs, shared resources and node buffers of this context, before init() makes them again in the same context
    function freeCore() {
      if (!V.lost) {
        for (const n of V.nodes) freeGpu(n);
        for (const set of [P, PP]) if (set) for (const k of Object.keys(set)) if (set[k] && set[k].p) gl.deleteProgram(set[k].p);
        if (R) { if (R.bgVao) gl.deleteVertexArray(R.bgVao); if (R.quad) gl.deleteBuffer(R.quad); for (const t of ['noShadow', 'white', 'shTex', 'studioTex']) if (R[t]) gl.deleteTexture(R[t]); if (R.shFbo) gl.deleteFramebuffer(R.shFbo); }
      }
      P = null; R = null; PP = null;
    }
    // the post path failed at run time: the 8-bit path in the same canvas from now on, through a frame with depth when the
    // canvas has none (it was made for the post path); everything of the post path is freed first
    function dropPost(e) {
      console.error(e && e.message ? e.message : e); postBroken = true;
      try { postFree(); } catch (x) { /* gone */ }
      try { freeCore(); } catch (x) { /* gone */ }
      post = null; T = null;
      const ca = gl.getContextAttributes(); B8 = ca && !ca.depth ? { w: 0, h: 0 } : null;
      init(); V.dirty = true;
    }
    function render() {
      if (V.dead || V.lost) return;
      const t0 = performance.now();
      measure();
      V.dirty = false;
      if (o.onDraw) { try { o.onDraw(V); } catch (e) { console.error(e); } }
      meterBegin();
      try { draw(); } finally { meterEnd(t0); }      // the timer query is always ended, even if a draw throws
      placeLabels();
      for (const f of V.afterDraw) { try { f(); } catch (e) { console.error(e); } }
    }
    // A display-only renderer can supply an opaque background for this frame.
    // Cache it across object hovers, labels and other changes to the overlays.
    // The inset, data meshes, transparency and exports use the same path as before.
    function studioFrame(c, W, H) {
      try {
        const layer = V.studio && V.studio.frame(c, W, H, !R.studioTex);
        if (layer) {
          if (!R.studioTex || layer.changed) {
            if (layer.canvas.width !== W || layer.canvas.height !== H) throw new Error('Mismatched Studio viewport');
            gl.activeTexture(gl.TEXTURE0);
            if (!R.studioTex) {
              R.studioTex = gl.createTexture();
              if (!R.studioTex) throw new Error('Cannot allocate a Studio frame');
              gl.bindTexture(gl.TEXTURE_2D, R.studioTex);
              gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
              gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
            } else gl.bindTexture(gl.TEXTURE_2D, R.studioTex);
            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
            try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, layer.canvas); }
            finally { gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); }
            // A failed allocation sets a WebGL error without throwing. Do not
            // announce Studio, or reuse a stale colour frame, after that failure.
            const error = gl.getError();
            if (error === gl.CONTEXT_LOST_WEBGL || gl.isContextLost()) return;
            if (error !== gl.NO_ERROR) throw new Error('Studio upload failed (' + error + ').');
            V.studio.uploaded();
          }
          return;
        }
      } catch (e) { V.studio.fail(e); }
      if (R.studioTex) { gl.deleteTexture(R.studioTex); R.studioTex = null; }
    }
    function draw() {
      const W = canvas.width, H = canvas.height, c = camMats(cam, W / H);
      let insetPx = null;                       // the inset's rectangle in device pixels (clipped to the canvas), for the post path
      c.fov = cam.fov; VIEW = c.view; PROJ = c.proj; VP = m4.mul(c.proj, c.view); EYE = c.eye; NEAR = c.near;
      if (post) { try { postSize(W, H); } catch (e) { dropPost(e); } }      // (before the shadow: a dropped post path makes everything again)
      if (B8) { try { b8Size(W, H); } catch (e) { console.error(e && e.message ? e.message : e); b8Free(); B8 = null; } }
      if (shadowDirty) renderShadow();
      if (o.studio) studioFrame(c, W, H);
      gl.bindFramebuffer(gl.FRAMEBUFFER, post ? T.ms : B8 ? B8.ms : null); gl.viewport(0, 0, W, H); gl.disable(gl.SCISSOR_TEST);
      gl.colorMask(true, true, true, true); gl.depthMask(true);
      clearAll(TH.bot);
      // the background: a soft gradient with a vignette
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.useProgram(P.bg.p); gl.uniform3fv(P.bg.u('uTop'), TH.top); gl.uniform3fv(P.bg.u('uBot'), TH.bot); gl.uniform1f(P.bg.u('uVig'), o.vignette === undefined ? 0.35 : o.vignette);
      if (o.studio) {
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, R.studioTex || R.white);
        gl.uniform1i(P.bg.u('uStudio'), 0); gl.uniform1i(P.bg.u('uUseStudio'), R.studioTex ? 1 : 0);
      }
      gl.bindVertexArray(R.bgVao); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null);
      scene(c, 'main', [0, 0, W, H]);
      // the inset (a beam's-eye view, for example): its own camera, in a corner
      if (inset) {
        const r = inset.rect(V.w, V.h), x = Math.round(r.x * V.dpr), w = Math.round(r.w * V.dpr), hh = Math.round(r.h * V.dpr), y = Math.round(H - (r.y + r.h) * V.dpr);
        const ic = inset.camera(), eye = ic.eye, ifov = ic.fov || 30, near = ic.near || 5, far = ic.far || 600;
        const cc = { eye: eye, near: near, fov: ifov, view: m4.lookAt(eye, ic.target, ic.up || [0, 1, 0]), proj: m4.persp(ifov * D2R, w / hh, near, far) };
        gl.enable(gl.SCISSOR_TEST); gl.scissor(x, y, w, hh); gl.viewport(x, y, w, hh);
        const bgc = TH.top; clearAll([bgc[0] * 0.6, bgc[1] * 0.6, bgc[2] * 0.6]);
        scene(cc, 'inset', [x, y, w, hh]);
        gl.disable(gl.SCISSOR_TEST); gl.viewport(0, 0, W, H);
        insetPx = [Math.max(0, x), Math.max(0, y), Math.min(W, x + w), Math.min(H, y + hh)]; if (insetPx[2] <= insetPx[0] || insetPx[3] <= insetPx[1]) insetPx = null;
        const f = inset.frame; f.style.left = r.x + 'px'; f.style.top = r.y + 'px'; f.style.width = r.w + 'px'; f.style.height = r.h + 'px';
        if (inset.onDraw) inset.onDraw(cc, r);
      }
      if (post) postFinish(W, H, insetPx); else if (B8) b8Finish(W, H);
    }

    // ---- frame times (always kept, cheap): CPU time of a draw, time between drawn frames; GPU time only while the meter is on
    // and the browser offers EXT_disjoint_timer_query_webgl2. The overlay shows only with ?fps or BL.gl.meter(true).
    const ST = { cpu: [], gap: [], gpu: [], lastAt: 0, frames: 0, q: [], tq: undefined, el: null, shown: 0 };
    const push = (a, x) => { a.push(x); if (a.length > 120) a.shift(); };
    function timerExt() { if (ST.tq === undefined) { try { ST.tq = gl.getExtension('EXT_disjoint_timer_query_webgl2') || null; } catch (e) { ST.tq = null; } } return ST.tq; }
    function pollGpu() {
      const X = ST.tq; if (!X || V.lost) return;
      while (ST.q.length) {
        const q = ST.q[0]; if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
        ST.q.shift(); const disjoint = gl.getParameter(X.GPU_DISJOINT_EXT), ns = gl.getQueryParameter(q, gl.QUERY_RESULT); gl.deleteQuery(q);
        if (!disjoint) push(ST.gpu, ns / 1e6);
      }
    }
    let qNow = null;
    function meterBegin() {
      qNow = null;
      if (!G.meterOn) return;
      const X = timerExt(); if (!X) return;
      pollGpu();
      if (ST.q.length < 4) { qNow = gl.createQuery(); gl.beginQuery(X.TIME_ELAPSED_EXT, qNow); }
    }
    function meterEnd(t0) {
      if (qNow) { gl.endQuery(ST.tq.TIME_ELAPSED_EXT); ST.q.push(qNow); qNow = null; }
      const t1 = performance.now(); push(ST.cpu, t1 - t0);
      if (ST.lastAt && t1 - ST.lastAt < 1000) push(ST.gap, t1 - ST.lastAt);
      ST.lastAt = t1; ST.frames++;
      if (ST.el && G.meterOn && t1 - ST.shown > 250) { ST.shown = t1; showText(); }
    }
    const mean = a => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
    const p95 = a => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(0.95 * s.length))]; };
    function showText() {
      pollGpu();
      const f = x => (x === null ? '–' : x.toFixed(1)), last = a => (a.length ? a.slice(-20) : a);
      ST.el.textContent = (post ? 'HDR ×' + ((T && T.samples) || 0) : '8-bit') + ' · draw ' + f(mean(last(ST.cpu))) + ' ms · every ' + f(mean(last(ST.gap))) + ' ms' + (ST.tq ? ' · GPU ' + f(mean(last(ST.gpu))) + ' ms' : '');
    }
    V.showMeter = function (on) {
      if (on && !ST.el) { ST.el = h('div', { class: 'gl-meter', 'aria-hidden': 'true' }); wrap.appendChild(ST.el); showText(); }
      else if (!on && ST.el) { ST.el.remove(); ST.el = null; }
      if (on) schedule();
    };
    // stats(): the recent figures (ms), for tests and the console
    V.stats = function () {
      pollGpu();
      const sum = a => ({ last: a.length ? a[a.length - 1] : null, mean: mean(a), p95: p95(a), n: a.length });
      let cs = 0; if (!post && !V.lost) { try { gl.bindFramebuffer(gl.FRAMEBUFFER, null); cs = gl.getParameter(gl.SAMPLES) || 0; } catch (e) { cs = 0; } }
      if (B8) cs = B8.samples || 0;
      return { path: post ? 'hdr' : 'basic', samples: post ? (T && T.samples) || 0 : cs, depth: !!(post || B8 || (!V.lost && (gl.getContextAttributes() || {}).depth)), bloom: post ? V.bloom : 0, frames: ST.frames,
        cpu: sum(ST.cpu), interval: sum(ST.gap), gpu: ST.tq ? sum(ST.gpu) : null, recent: { cpu: ST.cpu.slice(), interval: ST.gap.slice(), gpu: ST.gpu.slice() } };
    };
    if (G.meterOn) V.showMeter(true);
    V.renderNow = () => { try { render(); } catch (e) { console.error(e); } };
    // project a world point to CSS pixels in the main view: [x, y, depth, onScreen]
    V.project = function (p) {
      const q = m4.clip(VP, p);
      if (q[3] <= 1e-6) return [0, 0, 0, false];
      const x = (q[0] / q[3] * 0.5 + 0.5) * V.w, y = (1 - (q[1] / q[3] * 0.5 + 0.5)) * V.h;
      return [x, y, q[3], x >= 0 && x <= V.w && y >= 0 && y <= V.h];
    };
    // labels follow their points; one that would cover the inset or a label of higher priority moves a row down or up, or
    // waits out of sight until there is room (o.always keeps it)
    function placeLabels() {
      const boxes = [], ins = inset ? inset.rect(V.w, V.h) : null;
      const list = V.labels.slice().sort((a, b) => (b.o.priority || 0) - (a.o.priority || 0));
      for (const L of list) {
        let show = L.vis, x = 0, y = 0;
        if (show) { const q = V.project(L.p); show = q[2] > 0; x = q[0] + (L.o.dx || 0); y = q[1] + (L.o.dy === undefined ? -8 : L.o.dy); }
        if (show) {
          if (!L.w) { L.el.hidden = false; L.w = L.el.offsetWidth || 60; L.hgt = L.el.offsetHeight || 18; }
          const al = L.o.align || 'center', left = al === 'left' ? x : al === 'right' ? x - L.w : x - L.w / 2;
          const bound = xx => clamp(xx, 4, Math.max(4, V.w - L.w - 4));
          let cl = bound(left);
          let top = clamp(y - L.hgt, 4, Math.max(4, V.h - L.hgt - 4));
          show = y > -20 && y < V.h + 40 && x > -40 && x < V.w + 40;
          const free = (xx, yy) => !(ins && xx < ins.x + ins.w + 4 && xx + L.w > ins.x - 4 && yy < ins.y + ins.h + 4 && yy + L.hgt > ins.y - 4) && !boxes.some(b => xx < b[0] + b[2] && xx + L.w > b[0] && yy < b[1] + b[3] && yy + L.hgt > b[1]);
          if (show) {
            let ok = false;
            // A leader lets a label cross to the other side of its anchor
            // when the inset and higher-priority labels fill its column.
            const step = L.hgt + (L.o.leader ? 6 : 3);
            const anchor = x - (L.o.dx || 0), columns = [cl];
            if (L.o.leader) columns.push(bound(anchor - L.w - 12), bound(anchor + 12));
            outer: for (const tx of columns) for (const d of (L.o.leader ? [0, step, -step, 2 * step, -2 * step, 3 * step, -3 * step] : [0, step, -step])) {
              const ty = clamp(top + d, 4, Math.max(4, V.h - L.hgt - 4));
              if (free(tx, ty)) { cl = tx; top = ty; ok = true; break outer; }
            }
            if (!ok && !L.o.always) show = false;
          }
          if (show) {
            boxes.push([cl - 3, top - 2, L.w + 6, L.hgt + 4]);
            if (Math.abs(cl - L.x) > 0.4 || Math.abs(top - L.y) > 0.4) { L.x = cl; L.y = top; L.el.style.transform = 'translate(' + cl.toFixed(1) + 'px,' + top.toFixed(1) + 'px)'; }
          }
        }
        if (L.el.hidden === show) L.el.hidden = !show;
        if (L.line) {
          const a = V.project(L.p);
          const bx = clamp(a[0], L.x, L.x + L.w), by = clamp(a[1], L.y, L.y + L.hgt);
          const dx = bx - a[0], dy = by - a[1], len = Math.hypot(dx, dy);
          L.line.hidden = !show || len < 12 || !a[3] || (ins && a[0] > ins.x && a[1] < ins.y + ins.h);
          if (!L.line.hidden) {
            L.ends = [a[0], a[1], bx, by];
            L.line.style.width = len.toFixed(1) + 'px';
            L.line.style.transform = 'translate(' + a[0].toFixed(1) + 'px,' + a[1].toFixed(1) + 'px) rotate(' + Math.atan2(dy, dx) + 'rad)';
          }
        }
      }
    }

    // ---- scene-wide features
    // lasers({ iso: [x, y, z] }) or null: thin red lines where the three laser planes through the isocentre meet lit surfaces
    V.setLasers = l => { lasers = l; V.dirty = true; schedule(); };
    // field({ src, inv (world to beam: origin at the isocentre, z towards the source), sad, jaws: [x1, x2, y1, y2] at the isocentre,
    //   leaves: Float32Array (pairs x1, x2), leafW, leafN }) or null: the light field projected on surfaces with field: true
    V.setField = f => { field = f; V.dirty = true; schedule(); };
    V.setClip = pl => { clip = pl; V.dirty = true; schedule(); };
    V.clipPlane = () => clip;               // the plane now, or null (picking leaves out what it cuts away)
    // inset({ rect(w, h) -> { x, y, w, h } in CSS px, camera() -> { eye, target, up, fov, near, far }, title }) or null
    V.setInset = function (s) {
      if (inset) { inset.frame.remove(); inset = null; }
      if (s) { inset = Object.assign({}, s); inset.frame = h('div', { class: 'gl-inset' }, s.title ? h('span', { class: 'gl-inset-cap', text: s.title }) : null); wrap.appendChild(inset.frame); }
      V.dirty = true; schedule();
    };
    V.insetFrame = () => (inset ? inset.frame : null);
    V.setQuality = q => { V.quality = q; measure(); V.dirty = true; schedule(); };
    // the camera's matrices now (not as of the last draw): { view, proj, vp, eye, near }, for picking
    V.matrices = function () { const c = camMats(cam, canvas.width / canvas.height); return { view: c.view, proj: c.proj, vp: m4.mul(c.proj, c.view), eye: c.eye, near: c.near }; };
    V.setLabel = t => { baseLabel = String(t || '3D view'); sayState(); };
    sayState();
    V.shadowsChanged = () => { shadowDirty = true; schedule(); };

    // ---- saving the picture: the canvas and the labels, as a PNG through BL.save
    // paint(scale, into): the canvas as last drawn, with its labels, on a 2D canvas (a new one, or into, kept if the size fits);
    // compose draws first. A recording calls paint from V.afterDraw, right after a draw, while the canvas still holds it.
    function compose(scale) { render(); return paint(scale); }
    function paint(scale, into) {
      const s = scale || 1, out = into || document.createElement('canvas'), ow = Math.round(canvas.width * s), oh = Math.round(canvas.height * s);
      if (out.width !== ow || out.height !== oh) { out.width = ow; out.height = oh; }
      const x = out.getContext('2d'), k = V.dpr * s; x.drawImage(canvas, 0, 0, out.width, out.height);
      for (const L of V.labels) if (L.line && !L.line.hidden && L.ends && L.vis) {
        const [x0, y0, x1, y1] = L.ends;
        x.strokeStyle = 'rgba(228,248,250,.76)'; x.lineWidth = k;
        x.beginPath(); x.moveTo(x0 * k, y0 * k); x.lineTo(x1 * k, y1 * k); x.stroke();
      }
      x.font = '500 ' + Math.round(12 * k) + 'px ' + (BL.css('--font-b') || 'sans-serif'); x.textBaseline = 'middle';
      for (const L of V.labels) {
        if (L.el.hidden || !L.vis) continue;
        const t = L.el.textContent, w = x.measureText(t).width + 14 * k, hh = 20 * k, lx = L.x * k, ly = L.y * k;
        x.fillStyle = 'rgba(11,16,24,0.78)'; x.fillRect(lx, ly, w, hh); x.fillStyle = BL.css('--screen-ink') || '#e3eaf4'; x.fillText(t, lx + 7 * k, ly + hh / 2);
      }
      if (inset) { const r = inset.rect(V.w, V.h); x.strokeStyle = BL.css('--screen-line') || '#243046'; x.lineWidth = k; x.strokeRect(r.x * k, r.y * k, r.w * k, r.h * k); }
      return out;
    }
    V.paint = paint;
    V.png = function (filename) {
      try {
        const out = compose(1), done = b => { if (b) BL.save(filename || 'view-3d.png', b, 'image/png'); else BL.toast('The picture could not be saved here.'); };
        if (out.toBlob) out.toBlob(done, 'image/png'); else done(null);
      } catch (e) { console.error(e); BL.toast('The picture could not be saved here.'); }
    };
    // snapshot(mime, quality, scale): the picture with its labels as a data URL, drawn now (for checks and tests)
    V.snapshot = (mime, q, scale) => compose(scale).toDataURL(mime || 'image/png', q);
    // toolbar buttons: reset view, zoom in, zoom out, save PNG (ids prefix-reset, prefix-zoom-in, prefix-zoom-out, prefix-png)
    V.tools = function (prefix, file) {
      const U = BL.ui;
      const reset = U.button({ id: prefix + '-reset', label: 'Reset view', icon: 'fit', kind: 'quiet', size: 'small', class: 'gl-tool-reset', title: 'Reset the view (0 or a double-click)', onClick: () => V.reset(true) });
      reset.setAttribute('aria-label', 'Reset view');      // its name stays when a narrow screen shows the icon alone
      return [reset,
        U.button({ id: prefix + '-zoom-in', icon: 'zoom-in', kind: 'quiet', size: 'small', ariaLabel: 'Zoom in (Ctrl and the wheel, or +)', onClick: () => V.zoom(0.8) }),
        U.button({ id: prefix + '-zoom-out', icon: 'zoom-out', kind: 'quiet', size: 'small', ariaLabel: 'Zoom out (or -)', onClick: () => V.zoom(1.25) }),
        U.button({ id: prefix + '-png', icon: 'download', kind: 'quiet', size: 'small', ariaLabel: 'Save the 3D view as a PNG', onClick: () => V.png(file || prefix + '.png') })];
    };
    const offLeave = BL.ui && BL.ui.onLeave ? BL.ui.onLeave(() => V.destroy()) : () => {};      // a view its page forgets goes with the page
    V.destroy = function () {
      if (V.dead) return;
      V.dead = true; offLeave(); if (raf) cancelAnimationFrame(raf); raf = 0; V.anims.clear();
      if (V.studio) { V.studio.dispose(); V.studio = null; }
      canvas.removeEventListener('pointerdown', onDown); canvas.removeEventListener('pointermove', onMove); canvas.removeEventListener('pointerup', onUp); canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('wheel', onWheel); canvas.removeEventListener('keydown', onKey); canvas.removeEventListener('dblclick', onDbl); canvas.removeEventListener('contextmenu', noMenu);
      canvas.removeEventListener('webglcontextlost', onLost); canvas.removeEventListener('webglcontextrestored', onRestored);
      document.removeEventListener('visibilitychange', onVis); document.removeEventListener('bl:stagebudget', onBudget);
      if (io) io.disconnect(); if (ro) ro.disconnect(); offTheme();
      if (!V.lost) { for (const n of V.nodes) freeGpu(n); if (post) postFree(); b8Free(); for (const q of ST.q) gl.deleteQuery(q); const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); }
      if (ST.el) ST.el.remove();
      V.nodes = []; wrap.remove();
      const i = G.views.indexOf(V); if (i >= 0) G.views.splice(i, 1);
    };
    V.dirty = true; schedule();
    return V;
  }

  // ================================================================ packing helpers for lines and points
  // segs(): an accumulator of segments; add(a, b, colour (linear rgb), alpha, width px, t0, t1, s0, s1); done() -> { buf, n }
  G.segs = function () {
    let buf = new Float32Array(15 * 256), n = 0;
    const S = {
      add(a, b, c, alpha, w, t0, t1, s0, s1) {
        if (15 * (n + 1) > buf.length) { const nb = new Float32Array(buf.length * 2); nb.set(buf); buf = nb; }
        const o = 15 * n++;
        buf[o] = a[0]; buf[o + 1] = a[1]; buf[o + 2] = a[2]; buf[o + 3] = b[0]; buf[o + 4] = b[1]; buf[o + 5] = b[2];
        buf[o + 6] = c[0]; buf[o + 7] = c[1]; buf[o + 8] = c[2]; buf[o + 9] = alpha === undefined ? 1 : alpha;
        buf[o + 10] = t0 || 0; buf[o + 11] = t1 || 0; buf[o + 12] = s0 || 0; buf[o + 13] = s1 === undefined ? Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) + (s0 || 0) : s1; buf[o + 14] = w || 1.5;
        return S;
      },
      // a closed or open polyline
      path(pts, c, alpha, w, closed) { let s = 0; for (let i = 0; i + 1 < pts.length + (closed ? 1 : 0); i++) { const a = pts[i], b = pts[(i + 1) % pts.length], L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); S.add(a, b, c, alpha, w, 0, 0, s, s + L); s += L; } return S; },
      count: () => n,
      done: () => ({ buf: buf.subarray(0, 15 * n), n: n }),
    };
    return S;
  };
  G.pts = function () {
    let buf = new Float32Array(8 * 64), n = 0;
    const S = {
      add(p, c, alpha, size) { if (8 * (n + 1) > buf.length) { const nb = new Float32Array(buf.length * 2); nb.set(buf); buf = nb; } const o = 8 * n++; buf[o] = p[0]; buf[o + 1] = p[1]; buf[o + 2] = p[2]; buf[o + 3] = c[0]; buf[o + 4] = c[1]; buf[o + 5] = c[2]; buf[o + 6] = alpha === undefined ? 1 : alpha; buf[o + 7] = size || 8; return S; },
      done: () => ({ buf: buf.subarray(0, 8 * n), n: n }),
    };
    return S;
  };
})();
