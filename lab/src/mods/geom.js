/* Beamline Lab geometry viewer: a small solid-geometry kernel (named parts made of analytic solids, ray casting
 * through the part list) and four views of any object in the library: shaded with a cut plane, a computed
 * radiograph, layers that peel and explode, and a dimensioned slice that can be sent to the Monte Carlo bench.
 * The objects themselves are in geom_lib.js. Lengths are in cm throughout. */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt, S2 = BL.s2;
  // missions
  S2.mission({ id: 'geom-rays', section: 'geom', title: 'Find the most attenuating path', level: 2, preset: 'farmer',
    goal: 'In the X-ray view, click rays until you have found one that passes less than 5% of the photons, and one that goes through the object but passes more than 90%.',
    steps: ['Switch to the X-ray view', 'Click a ray to read what it crosses', 'Find a path below 5% transmission and one above 90%'],
    hint: 'A lower photon energy absorbs more. The table lists the path length, μ and μt in every part the ray crosses.',
    learn: 'Transmission along a ray is exp(−Σμt): a thin dense part (a wire, a wall) can absorb as much as a thick light one, and the picture is a map of the sum of μt along each path.',
    stars: ['A ray under 50% transmission', 'A ray under 5%', 'Both a low and a high transmission path through the object'] });
  S2.mission({ id: 'geom-peel', section: 'geom', title: 'Peel it to the core', level: 1, preset: 'farmer',
    goal: 'In the Layers view, peel the object layer by layer until only the innermost layer is left, then select the part at the core.',
    steps: ['Switch to the Layers view', 'Peel until only the core is left', 'Click the core part to read about it'],
    hint: 'Use Peel in the toolbar or the slider in the controls; the parts list shows which layer each part belongs to.',
    learn: 'Most detectors and machine parts are built outside in: a sensitive core, then the walls and housings that shape and protect it, and the order of the layers is the order of the radiation paths.',
    stars: ['Peeled to the core', 'Core part selected', 'And looked at in the X-ray view'] });
  S2.mission({ id: 'geom-bench', section: 'geom', title: 'From the solid to the Monte Carlo', level: 2, preset: 'farmer',
    goal: 'Cut a slice through the object, measure a part with the ruler, and send the slice to the Monte Carlo bench.',
    steps: ['Switch to the Slice view', 'Click a part or drag the ruler to measure it', 'Send the slice to the bench'],
    hint: 'Click a part in the slice to read its width and length through the point you clicked.',
    learn: 'The same geometry that you can see and measure here is the geometry the transport code sees: a slice of the object becomes a bench in which every particle is followed.',
    stars: ['Slice sent to the bench', 'After measuring a part', 'With every part switched on'] });
  const RAD = Math.PI / 180, CAP = 48, EPS = 1e-9;

  // ---------- solids: plain descriptions, compiled into ray-intersection functions ----------
  const withT = (s, o) => { if (o) { if (o.at) s.at = o.at; if (o.axis) s.axis = o.axis; if (o.rot) s.rot = o.rot; } return s; };
  const S = {
    box: (sx, sy, sz, o) => withT({ t: 'box', hx: sx / 2, hy: sy / 2, hz: sz / 2 }, o),          // centred on its origin
    cyl: (r, z0, z1, o) => withT({ t: 'cone', z0: z0, z1: z1, r0: r, r1: r }, o),                // along its own z axis
    cone: (r0, r1, z0, z1, o) => withT({ t: 'cone', z0: z0, z1: z1, r0: r0, r1: r1 }, o),        // radius r0 at z0, r1 at z1
    tube: (ri, ro, z0, z1, o) => withT({ t: 'diff', a: { t: 'cone', z0: z0, z1: z1, r0: ro, r1: ro }, b: { t: 'cone', z0: z0 - 1, z1: z1 + 1, r0: ri, r1: ri } }, o),
    sph: (r, o) => withT({ t: 'ell', a: r, b: r, c: r }, o),
    ell: (a, b, c, o) => withT({ t: 'ell', a: a, b: b, c: c }, o),
    rev: (profile, o, inner) => withT({ t: 'rev', p: profile, inner: inner || null }, o),        // [[z, r], ...] turned about z
    prism: (poly, z0, z1, o) => withT({ t: 'prism', poly: poly, z0: z0, z1: z1 }, o),            // [[x, y], ...] pushed along z
    union: (list, o) => withT({ t: 'union', of: list }, o),
    diff: (a, b, o) => withT({ t: 'diff', a: a, b: b }, o),
    inter: (a, b, o) => withT({ t: 'inter', a: a, b: b }, o),
  };

  // interval lists are sorted, disjoint [t0, t1] pairs in a Float64Array
  function iUnion(A, nA, B, nB, out) {
    let i = 0, j = 0, n = 0;
    while (i < nA || j < nB) {
      let s, e;
      if (j >= nB || (i < nA && A[i] <= B[j])) { s = A[i]; e = A[i + 1]; i += 2; } else { s = B[j]; e = B[j + 1]; j += 2; }
      if (n && s <= out[n - 1] + EPS) { if (e > out[n - 1]) out[n - 1] = e; } else if (n < CAP - 1) { out[n++] = s; out[n++] = e; }
    }
    return n;
  }
  function iDiff(A, nA, B, nB, out) {
    let n = 0, j = 0;
    for (let i = 0; i < nA; i += 2) {
      let s = A[i];
      const e = A[i + 1];
      while (j < nB && B[j + 1] <= s) j += 2;
      for (let k = j; k < nB && B[k] < e; k += 2) {
        if (B[k] > s + EPS && n < CAP - 1) { out[n++] = s; out[n++] = B[k]; }
        if (B[k + 1] > s) s = B[k + 1];
      }
      if (s < e - EPS && n < CAP - 1) { out[n++] = s; out[n++] = e; }
    }
    return n;
  }
  function iInter(A, nA, B, nB, out) {
    let i = 0, j = 0, n = 0;
    while (i < nA && j < nB) {
      const s = Math.max(A[i], B[j]), e = Math.min(A[i + 1], B[j + 1]);
      if (e > s + EPS && n < CAP - 1) { out[n++] = s; out[n++] = e; }
      if (A[i + 1] < B[j + 1]) i += 2; else j += 2;
    }
    return n;
  }

  // A cone frustum about z (a cylinder when r0 = r1). Inside means x^2 + y^2 <= r(z)^2 between the end planes.
  function frustum(z0, z1, r0, r1) {
    const k = (r1 - r0) / (z1 - z0);
    return function (ox, oy, oz, dx, dy, dz, out) {
      let ta = -Infinity, tb = Infinity;
      if (dz > 1e-12 || dz < -1e-12) { const a = (z0 - oz) / dz, b = (z1 - oz) / dz; if (a < b) { ta = a; tb = b; } else { ta = b; tb = a; } }
      else if (oz < z0 || oz > z1) return 0;
      const rz = r0 + k * (oz - z0), kd = k * dz;
      const A = dx * dx + dy * dy - kd * kd, Bh = ox * dx + oy * dy - rz * kd, C = ox * ox + oy * oy - rz * rz;
      if (A < 1e-14 && A > -1e-14) {
        if (Bh < 1e-14 && Bh > -1e-14) { if (C > 0) return 0; }
        else { const t = -C / (2 * Bh); if (Bh > 0) { if (t < tb) tb = t; } else if (t > ta) ta = t; }
      } else {
        const disc = Bh * Bh - A * C;
        if (A > 0) {
          if (disc <= 0) return 0;
          const s = Math.sqrt(disc), t1 = (-Bh - s) / A, t2 = (-Bh + s) / A;
          if (t1 > ta) ta = t1; if (t2 < tb) tb = t2;
        } else if (disc > 0) {                       // inside is outside the two roots; the solid is convex, so one piece
          const s = Math.sqrt(disc), t1 = (-Bh + s) / A, t2 = (-Bh - s) / A;
          const hi1 = tb < t1 ? tb : t1, lo2 = ta > t2 ? ta : t2;
          if (hi1 - ta > tb - lo2) tb = hi1; else ta = lo2;
        }
      }
      if (!(tb > ta) || ta === -Infinity || tb === Infinity) return 0;
      out[0] = ta; out[1] = tb;
      return 2;
    };
  }
  function boxNode(s) {
    const hx = s.hx, hy = s.hy, hz = s.hz;
    return { box: [-hx, -hy, -hz, hx, hy, hz], hit(ox, oy, oz, dx, dy, dz, out) {
      let ta = -Infinity, tb = Infinity, a, b, q;
      if (dx > 1e-12 || dx < -1e-12) { a = (-hx - ox) / dx; b = (hx - ox) / dx; if (a > b) { q = a; a = b; b = q; } if (a > ta) ta = a; if (b < tb) tb = b; } else if (ox < -hx || ox > hx) return 0;
      if (dy > 1e-12 || dy < -1e-12) { a = (-hy - oy) / dy; b = (hy - oy) / dy; if (a > b) { q = a; a = b; b = q; } if (a > ta) ta = a; if (b < tb) tb = b; } else if (oy < -hy || oy > hy) return 0;
      if (dz > 1e-12 || dz < -1e-12) { a = (-hz - oz) / dz; b = (hz - oz) / dz; if (a > b) { q = a; a = b; b = q; } if (a > ta) ta = a; if (b < tb) tb = b; } else if (oz < -hz || oz > hz) return 0;
      if (!(tb > ta)) return 0;
      out[0] = ta; out[1] = tb; return 2;
    } };
  }
  function ellNode(s) {
    const ia = 1 / s.a, ib = 1 / s.b, ic = 1 / s.c;
    return { box: [-s.a, -s.b, -s.c, s.a, s.b, s.c], hit(ox, oy, oz, dx, dy, dz, out) {
      const px = ox * ia, py = oy * ib, pz = oz * ic, qx = dx * ia, qy = dy * ib, qz = dz * ic;
      const A = qx * qx + qy * qy + qz * qz, Bh = px * qx + py * qy + pz * qz, C = px * px + py * py + pz * pz - 1, disc = Bh * Bh - A * C;
      if (disc <= 0) return 0;
      const r = Math.sqrt(disc);
      out[0] = (-Bh - r) / A; out[1] = (-Bh + r) / A; return 2;
    } };
  }
  function revNode(s) {
    const mk = prof => { const list = []; for (let i = 0; i + 1 < prof.length; i++) if (prof[i + 1][0] > prof[i][0] + 1e-9) list.push(frustum(prof[i][0], prof[i + 1][0], Math.max(0, prof[i][1]), Math.max(0, prof[i + 1][1]))); return list; };
    const outer = mk(s.p), inner = s.inner ? mk(s.inner) : null, tmp = new Float64Array(4), A = new Float64Array(CAP), Bf = new Float64Array(CAP);
    function run(list, ox, oy, oz, dx, dy, dz, buf) {
      let n = 0;
      const m = list.length;
      for (let q = 0; q < m; q++) {
        if (!list[dz >= 0 ? q : m - 1 - q](ox, oy, oz, dx, dy, dz, tmp)) continue;
        if (n && tmp[0] <= buf[n - 1] + 1e-7) { if (tmp[1] > buf[n - 1]) buf[n - 1] = tmp[1]; if (tmp[0] < buf[n - 2]) buf[n - 2] = tmp[0]; }
        else if (n < CAP - 1) { buf[n++] = tmp[0]; buf[n++] = tmp[1]; }
      }
      return n;
    }
    let rm = 0;
    for (const p of s.p) if (p[1] > rm) rm = p[1];
    return { box: [-rm, -rm, s.p[0][0], rm, rm, s.p[s.p.length - 1][0]], hit(ox, oy, oz, dx, dy, dz, out) {
      if (!inner) return run(outer, ox, oy, oz, dx, dy, dz, out);
      const nA = run(outer, ox, oy, oz, dx, dy, dz, A);
      if (!nA) return 0;
      return iDiff(A, nA, Bf, run(inner, ox, oy, oz, dx, dy, dz, Bf), out);
    } };
  }
  function prismNode(s) {
    const P = s.poly, n = P.length, z0 = s.z0, z1 = s.z1, ts = new Float64Array(CAP);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const p of P) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
    function inside(x, y) {
      let c = false;
      for (let i = 0, j = n - 1; i < n; j = i++) { const a = P[i], b = P[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; }
      return c;
    }
    return { box: [x0, y0, z0, x1, y1, z1], hit(ox, oy, oz, dx, dy, dz, out) {
      let ta = -Infinity, tb = Infinity;
      if (dz > 1e-12 || dz < -1e-12) { const a = (z0 - oz) / dz, b = (z1 - oz) / dz; if (a < b) { ta = a; tb = b; } else { ta = b; tb = a; } }
      else if (oz < z0 || oz > z1) return 0;
      if (dx * dx + dy * dy < 1e-20) { if (!inside(ox, oy)) return 0; out[0] = ta; out[1] = tb; return 2; }
      let m = 0;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const ax = P[j][0], ay = P[j][1], ex = P[i][0] - ax, ey = P[i][1] - ay, den = dx * ey - dy * ex;
        if (den < 1e-14 && den > -1e-14) continue;
        const u = ((ax - ox) * dy - (ay - oy) * dx) / den;
        if (u < 0 || u >= 1 || m >= CAP) continue;
        const t = ((ax - ox) * ey - (ay - oy) * ex) / den;
        let q = m++;
        while (q > 0 && ts[q - 1] > t) { ts[q] = ts[q - 1]; q--; }
        ts[q] = t;
      }
      let k = 0;
      for (let i = 0; i + 1 < m; i += 2) {
        const a = ts[i] > ta ? ts[i] : ta, b = ts[i + 1] < tb ? ts[i + 1] : tb;
        if (b > a + EPS && k < CAP - 1) { out[k++] = a; out[k++] = b; }
      }
      return k;
    } };
  }
  function setNode(kind, A, B) {
    const bA = new Float64Array(CAP), bB = new Float64Array(CAP), a = A.box, b = B.box;
    const box = kind === 'union' ? [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2]), Math.max(a[3], b[3]), Math.max(a[4], b[4]), Math.max(a[5], b[5])] : a;
    return { box: box, hit(ox, oy, oz, dx, dy, dz, out) {
      const nA = A.hit(ox, oy, oz, dx, dy, dz, bA);
      if (!nA && kind !== 'union') return 0;
      const nB = B.hit(ox, oy, oz, dx, dy, dz, bB);
      return kind === 'union' ? iUnion(bA, nA, bB, nB, out) : kind === 'diff' ? iDiff(bA, nA, bB, nB, out) : iInter(bA, nA, bB, nB, out);
    } };
  }
  function rotOf(s) {                      // local to world, row-major
    let R = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    if (s.axis === 'x') R = [0, 0, 1, 1, 0, 0, 0, 1, 0];          // the solid's z axis lies along world x
    else if (s.axis === 'y') R = [0, 1, 0, 0, 0, 1, 1, 0, 0];     // ... along world y
    if (s.rot) {
      const mul = (a, b) => [0, 1, 2].flatMap(r => [0, 1, 2].map(c => a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]));
      const cx = Math.cos(s.rot[0] * RAD), sx = Math.sin(s.rot[0] * RAD), cy = Math.cos(s.rot[1] * RAD), sy = Math.sin(s.rot[1] * RAD), cz = Math.cos(s.rot[2] * RAD), sz = Math.sin(s.rot[2] * RAD);
      R = mul(mul(mul([cz, -sz, 0, sz, cz, 0, 0, 0, 1], [cy, 0, sy, 0, 1, 0, -sy, 0, cy]), [1, 0, 0, 0, cx, -sx, 0, sx, cx]), R);
    }
    return R;
  }
  function xform(inner, R, T) {
    const b = inner.box, wb = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let c = 0; c < 8; c++) {
      const x = b[c & 1 ? 3 : 0], y = b[c & 2 ? 4 : 1], z = b[c & 4 ? 5 : 2];
      for (let r = 0; r < 3; r++) { const v = R[r * 3] * x + R[r * 3 + 1] * y + R[r * 3 + 2] * z + T[r]; if (v < wb[r]) wb[r] = v; if (v > wb[r + 3]) wb[r + 3] = v; }
    }
    const a = R[0], bb = R[1], c = R[2], d = R[3], e = R[4], f = R[5], g = R[6], hh = R[7], i = R[8], tx = T[0], ty = T[1], tz = T[2];
    return { box: wb, hit(ox, oy, oz, dx, dy, dz, out) {
      const px = ox - tx, py = oy - ty, pz = oz - tz;
      return inner.hit(a * px + d * py + g * pz, bb * px + e * py + hh * pz, c * px + f * py + i * pz, a * dx + d * dy + g * dz, bb * dx + e * dy + hh * dz, c * dx + f * dy + i * dz, out);
    } };
  }
  function compileSolid(s) {
    let node;
    if (s.t === 'box') node = boxNode(s);
    else if (s.t === 'cone') { const rm = Math.max(s.r0, s.r1); node = { box: [-rm, -rm, s.z0, rm, rm, s.z1], hit: frustum(s.z0, s.z1, s.r0, s.r1) }; }
    else if (s.t === 'ell') node = ellNode(s);
    else if (s.t === 'rev') node = revNode(s);
    else if (s.t === 'prism') node = prismNode(s);
    else if (s.t === 'union') { node = compileSolid(s.of[0]); for (let i = 1; i < s.of.length; i++) node = setNode('union', node, compileSolid(s.of[i])); }
    else if (s.t === 'diff' || s.t === 'inter') node = setNode(s.t, compileSolid(s.a), compileSolid(s.b));
    else throw new Error('unknown solid ' + s.t);
    if (s.at || s.axis || s.rot) node = xform(node, rotOf(s), s.at || [0, 0, 0]);
    return node;
  }

  // ---------- materials ----------
  // mu names the engine material whose NIST mass attenuation coefficient is used; exact: false marks a stand-in
  // (the nearest material in the engine's tables, used per gram at the part's own density). bench is the material a
  // slice becomes on the Monte Carlo bench. Densities of the stand-ins are typical handbook values.
  const M_ = (name, rho, mu, exact, bench, col, gas) => ({ name: name, rho: rho, mu: mu, exact: exact, bench: bench, col: col, gas: !!gas });
  const MAT = {
    vacuum: M_('Vacuum', 0, null, true, 'vacuum', [8, 11, 18], true),
    air: M_('Air', 0.001205, 'air', true, 'air', [24, 38, 66], true),
    water: M_('Water', 1, 'water', true, 'water', [30, 84, 140]),
    graphite: M_('Graphite', 1.7, 'graphite', true, 'graphite', [96, 104, 118]),
    aluminium: M_('Aluminium', 2.699, 'aluminium', true, 'aluminium', [182, 192, 206]),
    pmma: M_('PMMA (acrylic)', 1.19, 'pmma', true, 'pmma', [74, 160, 182]),
    polystyrene: M_('Polystyrene', 1.06, 'plastic', false, 'plastic', [70, 152, 122]),
    c552: M_('Air-equivalent plastic (C-552)', 1.76, 'air', false, 'graphite', [126, 134, 98]),
    delrin: M_('Acetal (Delrin)', 1.42, 'pmma', false, 'pmma', [216, 208, 186]),
    ptfe: M_('PTFE', 2.2, 'air', false, 'graphite', [234, 228, 206]),
    pe: M_('Polyethylene', 0.94, 'plastic', false, 'plastic', [188, 214, 186]),
    polymer: M_('Engineering plastic', 1.3, 'pmma', false, 'pmma', [204, 172, 120]),
    mylar: M_('Polyester film', 1.4, 'pmma', false, 'pmma', [168, 212, 232]),
    epoxy: M_('Epoxy resin', 1.2, 'pmma', false, 'pmma', [156, 112, 156]),
    silicon: M_('Silicon', 2.33, 'aluminium', false, 'aluminium', [238, 118, 108]),
    glass: M_('Glass', 2.23, 'concrete', false, 'concrete', [148, 204, 192]),
    ceramic: M_('Alumina ceramic', 3.9, 'aluminium', false, 'aluminium', [228, 222, 206]),
    oil: M_('Insulating oil', 0.87, 'plastic', false, 'plastic', [152, 132, 62]),
    steel: M_('Stainless steel', 8.0, 'iron', false, 'iron', [152, 162, 178]),
    iron: M_('Iron', 7.874, 'iron', true, 'iron', [138, 106, 94]),
    copper: M_('Copper', 8.96, 'copper', true, 'copper', [206, 126, 78]),
    brass: M_('Brass', 8.5, 'copper', false, 'copper', [202, 168, 86]),
    titanium: M_('Titanium', 4.51, 'iron', false, 'iron', [162, 178, 198]),
    silver: M_('Silver', 10.5, 'copper', false, 'copper', [228, 232, 238]),
    molybdenum: M_('Molybdenum', 10.2, 'copper', false, 'copper', [142, 152, 152]),
    tungsten: M_('Tungsten', 19.3, 'tungsten', true, 'tungsten', [130, 110, 178]),
    walloy: M_('Tungsten alloy', 18, 'tungsten', false, 'tungsten', [118, 102, 166]),
    tantalum: M_('Tantalum', 16.6, 'tungsten', false, 'tungsten', [134, 124, 154]),
    lead: M_('Lead', 11.35, 'lead', true, 'lead', [94, 110, 158]),
    gold: M_('Gold', 19.3, 'tungsten', false, 'tungsten', [242, 198, 82]),
    iridium: M_('Iridium', 22.4, 'tungsten', false, 'tungsten', [255, 172, 62]),
    cobalt: M_('Cobalt', 8.9, 'iron', false, 'iron', [255, 152, 72]),
    uranium: M_('Depleted uranium', 19, 'lead', false, 'lead', [152, 172, 92]),
    beryllium: M_('Beryllium', 1.85, 'graphite', false, 'graphite', [192, 222, 202]),
    helium: M_('Liquid helium', 0.125, 'air', false, 'air', [42, 72, 112]),
    scint: M_('Ceramic scintillator', 7.3, 'crystal', false, 'crystal', [152, 208, 122]),
    concrete: M_('Concrete', 2.3, 'concrete', true, 'concrete', [120, 126, 134]),
    bone: M_('Bone', 1.92, 'bone', true, 'bone', [214, 206, 180]),
    tissue: M_('Soft tissue', 1.0, 'water', false, 'water', [150, 96, 104]),
  };
  // colour roles for the shaded views: what a part does, not what it is made of
  const ROLE = { wall: [100, 110, 126], electrode: [238, 118, 108], guard: [232, 172, 70], insulator: [232, 224, 196], stem: [150, 160, 176], cap: [84, 158, 130], sleeve: [86, 168, 196],
    window: [176, 214, 236], body: [118, 132, 150], metal: [176, 186, 202], heavy: [124, 106, 172], copper: [206, 126, 78], source: [255, 170, 60], gas: [36, 56, 92], magnet: [96, 134, 220],
    detector: [150, 208, 122], cable: [70, 80, 96], filter: [210, 190, 120], mirror: [190, 226, 240], plastic: [92, 172, 190], water: [36, 92, 150], accent: [228, 112, 172], shield: [96, 112, 160], light: [222, 228, 236] };
  function mu(matKey, E, rho) {            // linear attenuation coefficient, 1/cm, from the engine's NIST tables
    const m = MAT[matKey];
    if (!m || !m.mu) return 0;
    const em = BL.B.MATS[BL.ID[m.mu]];
    return em.muRho(Math.max(0.01, Math.min(20, E))) * (rho === undefined ? m.rho : rho);
  }

  // ---------- objects ----------
  const AX = { x: 0, y: 1, z: 2 }, UNIT = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const part = (id, name, solid, mat, role, layer, desc, extra) => Object.assign({ id: id, name: name, solid: solid, mat: mat, role: role, layer: layer, desc: desc }, extra || {});
  function compile(def) {
    const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    let maxLayer = 0;
    const parts = def.parts.map((p, i) => {
      const node = compileSolid(p.solid), M = MAT[p.mat];
      if (!M) throw new Error('unknown material ' + p.mat + ' in ' + def.id + '/' + p.id);
      const b = node.box, rx = (b[3] - b[0]) / 2, ry = (b[4] - b[1]) / 2, rz = (b[5] - b[2]) / 2;
      for (let k = 0; k < 3; k++) { if (b[k] < box[k]) box[k] = b[k]; if (b[k + 3] > box[k + 3]) box[k + 3] = b[k + 3]; }
      if ((p.layer || 0) > maxLayer) maxLayer = p.layer;
      return { i: i, id: p.id, name: p.name, def: p, node: node, mat: p.mat, M: M, rho: p.rho === undefined ? M.rho : p.rho, gas: M.gas, role: p.role, col: ROLE[p.role] || ROLE.metal, layer: p.layer || 0,
        pri: p.pri === undefined ? i : p.pri, desc: p.desc || '', box: b, cx: (b[0] + b[3]) / 2, cy: (b[1] + b[4]) / 2, cz: (b[2] + b[5]) / 2, r2: (rx * rx + ry * ry + rz * rz) * 1.0002 + 1e-12, ox: 0, oy: 0, oz: 0 };
    });
    const ax = AX[def.axis || 'z'], C = { def: def, id: def.id, parts: parts, box: box, maxLayer: maxLayer, ax: ax, byId: {} };
    for (const p of parts) C.byId[p.id] = p;
    const mid = (box[ax] + box[ax + 3]) / 2, half = Math.max(1e-6, (box[ax + 3] - box[ax]) / 2);
    for (const p of parts) p.ex = p.def.ex !== undefined ? p.def.ex : def.explode === 'spread' ? ([p.cx, p.cy, p.cz][ax] - mid) / half * Math.max(1, maxLayer) * 0.7 : maxLayer - p.layer;
    C.gap = def.gap || 1.3 * 2 * half / Math.max(1, ...parts.map(p => Math.abs(p.ex)));
    explode(C, 0);
    return C;
  }
  // Moves each part along the object's main axis by its explode rank, and refits the bounding sphere.
  function explode(C, e) {
    const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (const p of C.parts) {
      const off = e * p.ex * C.gap;
      p.ox = C.ax === 0 ? off : 0; p.oy = C.ax === 1 ? off : 0; p.oz = C.ax === 2 ? off : 0;
      const o = [p.ox, p.oy, p.oz];
      for (let k = 0; k < 3; k++) { if (p.box[k] + o[k] < b[k]) b[k] = p.box[k] + o[k]; if (p.box[k + 3] + o[k] > b[k + 3]) b[k + 3] = p.box[k + 3] + o[k]; }
    }
    C.fit = { c: [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2], r: 0.5 * Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]), box: b };
  }
  // parts shown: not switched off, and not peeled (the peel removes layers below the given number, outside in)
  function visible(C, hidden, peel) { return C.parts.map(p => !(hidden && hidden[p.id]) && p.layer >= (peel || 0)); }

  // ---------- ray casting ----------
  const NI = 128, rT0 = new Float64Array(NI), rT1 = new Float64Array(NI), rP = new Int16Array(NI), rPri = new Float64Array(NI), bnd = new Float64Array(2 * NI), hitBuf = new Float64Array(CAP);
  const sT0 = new Float64Array(2 * NI), sT1 = new Float64Array(2 * NI), sP = new Int16Array(2 * NI);
  // The ordered segments of a ray through the visible parts, in sT0, sT1 (cm along the ray) and sP (part index).
  // Where parts overlap, the one with the higher priority (by default the later one in the list) owns the space.
  function sweep(C, ox, oy, oz, dx, dy, dz, vis) {
    const parts = C.parts, np = parts.length;
    let nI = 0;
    for (let k = 0; k < np; k++) {
      if (vis && !vis[k]) continue;
      const p = parts[k], px = ox - p.ox, py = oy - p.oy, pz = oz - p.oz;
      const qx = p.cx - px, qy = p.cy - py, qz = p.cz - pz, al = qx * dx + qy * dy + qz * dz;
      if (qx * qx + qy * qy + qz * qz - al * al > p.r2) continue;
      const n = p.node.hit(px, py, pz, dx, dy, dz, hitBuf);
      for (let q = 0; q < n && nI < NI; q += 2) { rT0[nI] = hitBuf[q]; rT1[nI] = hitBuf[q + 1]; rP[nI] = k; rPri[nI] = p.pri; nI++; }
    }
    if (!nI) return 0;
    if (nI === 1) { sT0[0] = rT0[0]; sT1[0] = rT1[0]; sP[0] = rP[0]; return 1; }
    let nb = 0;
    for (let i = 0; i < nI; i++) {
      for (let e = 0; e < 2; e++) { const t = e ? rT1[i] : rT0[i]; let q = nb++; while (q > 0 && bnd[q - 1] > t) { bnd[q] = bnd[q - 1]; q--; } bnd[q] = t; }
    }
    let ns = 0;
    for (let i = 0; i + 1 < nb; i++) {
      const a = bnd[i], b = bnd[i + 1];
      if (b - a < 1e-9) continue;
      const m = 0.5 * (a + b);
      let best = -1, bp = -Infinity;
      for (let q = 0; q < nI; q++) if (rT0[q] < m && rT1[q] > m && rPri[q] >= bp) { bp = rPri[q]; best = rP[q]; }
      if (best < 0) continue;
      if (ns && sP[ns - 1] === best && a - sT1[ns - 1] < 1e-9) sT1[ns - 1] = b;
      else { sT0[ns] = a; sT1[ns] = b; sP[ns] = best; ns++; }
    }
    return ns;
  }
  const norm = d => { const l = Math.hypot(d[0], d[1], d[2]) || 1; return [d[0] / l, d[1] / l, d[2] / l]; };
  function cast(C, origin, dir, vis) {
    const d = norm(dir), n = sweep(C, origin[0], origin[1], origin[2], d[0], d[1], d[2], vis || null), out = [];
    for (let q = 0; q < n; q++) { const p = C.parts[sP[q]]; out.push({ t0: sT0[q], t1: sT1[q], length: sT1[q] - sT0[q], part: p.id, name: p.name, mat: p.mat, index: p.i }); }
    return out;
  }
  // Line integral of the linear attenuation coefficient along a ray at photon energy E (MeV), and the transmission.
  function pathIntegral(C, origin, dir, E, vis) {
    const segs = cast(C, origin, dir, vis);
    let tau = 0;
    for (const s of segs) { const p = C.parts[s.index]; s.mu = mu(p.mat, E, p.rho); s.tau = s.mu * s.length; tau += s.tau; }
    return { tau: tau, T: Math.exp(-tau), segments: segs };
  }
  // The segment that contains a point, measured along a direction: the chord of that part through the point.
  function chordAt(C, point, dir, vis) {
    const d = norm(dir), L = 4 * C.fit.r + 10, segs = cast(C, [point[0] - d[0] * L, point[1] - d[1] * L, point[2] - d[2] * L], d, vis);
    for (const s of segs) if (s.t0 <= L && s.t1 >= L) return s;
    return null;
  }
  // Volume of one part as modelled, by summing chords of a grid of parallel rays (cm3).
  function volume(C, id, n) {
    const p = C.byId[id], b = p.box, N = n || 140, dx = (b[3] - b[0]) / N, dy = (b[4] - b[1]) / N;
    let sum = 0;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const ns = sweep(C, b[0] + (i + 0.5) * dx, b[1] + (j + 0.5) * dy, b[2] - 1, 0, 0, 1, null);
      for (let q = 0; q < ns; q++) if (sP[q] === p.i) sum += sT1[q] - sT0[q];
    }
    return sum * dx * dy;
  }

  // ---------- the camera and the pixel kernels ----------
  function camera(yaw, pitch) {            // right, up and forward (into the screen); z is up in the world
    const cy = Math.cos(yaw * RAD), sy = Math.sin(yaw * RAD), cp = Math.cos(pitch * RAD), sp = Math.sin(pitch * RAD);
    return { u: [cy, sy, 0], v: [-sy * sp, cy * sp, cp], w: [-sy * cp, cy * cp, -sp] };
  }
  // o: { W, H, yaw, pitch, zoom, vis, xray: bool, E, clip: { axis: 0..2, pos, ge } | null }
  function makeView(C, o) {
    const cam = camera(o.yaw, o.pitch), f = C.fit, V = { W: o.W, H: o.H, u: cam.u, v: cam.v, w: cam.w, c: o.fit ? o.fit.c : f.c, D: 2 * f.r + 5 + (o.fit ? 0.5 * Math.hypot(o.fit.c[0] - f.c[0], o.fit.c[1] - f.c[1], o.fit.c[2] - f.c[2]) : 0), R: f.r, s: 2.12 * f.r / Math.min(o.W, o.H) / (o.zoom || 1) * (o.fit ? o.fit.k : 1), vis: o.vis || null, xray: !!o.xray, clip: o.clip || null };
    if (o.xray) V.mu = C.parts.map(p => mu(p.mat, o.E, p.rho));
    return V;
  }
  // Centres the projected boxes of the shown parts and scales them to fill about 84% of the smaller side of the picture
  // (the boxes are a little larger than the parts, so this looks like about 80%). Returns { c, k } for makeView.
  function fitView(C, o) {
    const cam = camera(o.yaw, o.pitch), f = C.fit, vis = o.vis || null;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    C.parts.forEach((p, i) => {
      if (vis && !vis[i]) return;
      for (let q = 0; q < 8; q++) {
        const x = (q & 1 ? p.box[3] : p.box[0]) + p.ox, y = (q & 2 ? p.box[4] : p.box[1]) + p.oy, z = (q & 4 ? p.box[5] : p.box[2]) + p.oz;
        const a = x * cam.u[0] + y * cam.u[1] + z * cam.u[2], b = x * cam.v[0] + y * cam.v[1] + z * cam.v[2];
        if (a < u0) u0 = a; if (a > u1) u1 = a; if (b < v0) v0 = b; if (b > v1) v1 = b;
      }
    });
    if (!(u1 > u0) && !(v1 > v0)) return null;
    const mu = (u0 + u1) / 2 - (f.c[0] * cam.u[0] + f.c[1] * cam.u[1] + f.c[2] * cam.u[2]), mv = (v0 + v1) / 2 - (f.c[0] * cam.v[0] + f.c[1] * cam.v[1] + f.c[2] * cam.v[2]);
    const s0 = 2.12 * f.r / Math.min(o.W, o.H), sf = Math.max((u1 - u0) / (0.84 * o.W), (v1 - v0) / (0.84 * o.H), 1e-6);
    return { c: [f.c[0] + cam.u[0] * mu + cam.v[0] * mv, f.c[1] + cam.u[1] * mu + cam.v[1] * mv, f.c[2] + cam.u[2] * mu + cam.v[2] * mv], k: sf / s0 };
  }
  const buffers = (W, H) => ({ depth: new Float32Array(W * H), pid: new Int16Array(W * H).fill(-1), cut: new Uint8Array(W * H), tau: new Float32Array(W * H) });
  function pixel(C, V, B, i, j) {
    const X = (i + 0.5 - V.W / 2) * V.s, Y = (V.H / 2 - j - 0.5) * V.s, u = V.u, v = V.v, w = V.w, c = V.c, k = j * V.W + i;
    const ox = c[0] + u[0] * X + v[0] * Y - w[0] * V.D, oy = c[1] + u[1] * X + v[1] * Y - w[1] * V.D, oz = c[2] + u[2] * X + v[2] * Y - w[2] * V.D;
    const n = sweep(C, ox, oy, oz, w[0], w[1], w[2], V.vis);
    if (V.xray) { let tau = 0; for (let q = 0; q < n; q++) tau += V.mu[sP[q]] * (sT1[q] - sT0[q]); B.tau[k] = tau; B.pid[k] = n ? sP[0] : -1; return; }
    let tmin = -1e30, tmax = 1e30, dead = false;
    if (V.clip) {
      const a = V.clip.axis, o = a === 0 ? ox : a === 1 ? oy : oz, d = w[a];
      if (d < 1e-9 && d > -1e-9) dead = (o >= V.clip.pos) !== V.clip.ge;
      else if ((d > 0) === V.clip.ge) tmin = (V.clip.pos - o) / d; else tmax = (V.clip.pos - o) / d;
    }
    B.pid[k] = -1; B.depth[k] = 1e30; B.cut[k] = 0;
    if (dead) return;
    for (let q = 0; q < n; q++) {
      const p = C.parts[sP[q]];
      if (p.gas) continue;
      const a = sT0[q], b = sT1[q];
      if (b <= tmin + 1e-7 || a >= tmax - 1e-7) continue;
      if (a < tmin - 1e-7) { B.depth[k] = tmin; B.cut[k] = 1; } else B.depth[k] = a;
      B.pid[k] = sP[q];
      return;
    }
  }
  // the rim of a part: within two pixels of its edge
  const rim = (ids, p, k, i, j, W, H) => i < 2 || j < 2 || i > W - 3 || j > H - 3 || ids[k - 1] !== p || ids[k + 1] !== p || ids[k - W] !== p || ids[k + W] !== p || ids[k - 2] !== p || ids[k + 2] !== p || ids[k - 2 * W] !== p || ids[k + 2 * W] !== p;
  // Shades the depth and part buffers: normals come from the depth gradient, edges between parts are drawn dark,
  // faces made by the cut plane are flat and hatched.
  const SEL = [131, 214, 186];           // the selection colour until the page gives it (--screen-accent)
  function shade(C, V, B, px, step, sel) {
    const W = V.W, H = V.H, depth = B.depth, pid = B.pid, inv = 1 / (2 * step * V.s), near = V.D - V.R, span = 2 * V.R || 1;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const k = j * W + i, p = pid[k], o = k * 4;
      if (p < 0) { const g = j / H; px[o] = 9 + 5 * g; px[o + 1] = 14 + 7 * g; px[o + 2] = 24 + 10 * g; px[o + 3] = 255; continue; }
      const d = depth[k], l = i >= step ? k - step : -1, r = i + step < W ? k + step : -1, up = j >= step ? k - step * W : -1, dn = j + step < H ? k + step * W : -1;
      const okL = l >= 0 && pid[l] === p && B.cut[l] === B.cut[k], okR = r >= 0 && pid[r] === p && B.cut[r] === B.cut[k], okU = up >= 0 && pid[up] === p && B.cut[up] === B.cut[k], okD = dn >= 0 && pid[dn] === p && B.cut[dn] === B.cut[k];
      let f, col = C.parts[p].col;
      if (B.cut[k]) f = ((i + j) / Math.max(1, step) | 0) % 5 === 0 ? 0.62 : 0.84;
      else {
        let tx = 0, ty = 0;
        if (okL && okR) tx = (depth[r] - depth[l]) * inv; else if (okR) tx = (depth[r] - d) * 2 * inv; else if (okL) tx = (d - depth[l]) * 2 * inv;
        if (okU && okD) ty = (depth[up] - depth[dn]) * inv; else if (okU) ty = (depth[up] - d) * 2 * inv; else if (okD) ty = (d - depth[dn]) * 2 * inv;
        const nl = 1 / Math.sqrt(tx * tx + ty * ty + 1);
        let dif = (-0.46 * tx + 0.5 * ty + 0.73) * nl;
        if (dif < 0) dif = 0;
        const hl = dif > 0.93 ? (dif - 0.93) * 3.2 : 0;
        f = (0.3 + 0.72 * dif) * (1.04 - 0.3 * Math.max(0, Math.min(1, (d - near) / span))) + hl;
      }
      if (!(okL && okR && okU && okD) && step <= 2) f *= ((l >= 0 && pid[l] !== p) || (up >= 0 && pid[up] !== p) || (r >= 0 && pid[r] !== p) || (dn >= 0 && pid[dn] !== p)) ? 0.5 : 0.8;
      let cr = col[0] * f, cg = col[1] * f, cb = col[2] * f;
      if (sel === p) {
        const m = 0.38 * Math.min(1, f + 0.15);
        if (step <= 2 && rim(pid, p, k, i, j, W, H)) { cr = SEL[0]; cg = SEL[1]; cb = SEL[2]; } else { cr = cr * 0.62 + SEL[0] * m; cg = cg * 0.62 + SEL[1] * m; cb = cb * 0.62 + SEL[2] * m; }
      }
      px[o] = cr; px[o + 1] = cg; px[o + 2] = cb; px[o + 3] = 255;
    }
  }
  // Turns the line integrals into a grey image: transmission through a window and level; dense is white unless inverted.
  function tone(V, B, px, level, win, invert) {
    const tau = B.tau, n = V.W * V.H, lo = level - win / 2, iw = 1 / Math.max(1e-6, win);
    for (let k = 0; k < n; k++) {
      let v = (Math.exp(-tau[k]) - lo) * iw;
      v = v < 0 ? 0 : v > 1 ? 1 : v;
      const g = invert ? v : 1 - v, o = k * 4;
      px[o] = 6 + 236 * g; px[o + 1] = 9 + 238 * g; px[o + 2] = 14 + 238 * g; px[o + 3] = 255;
    }
  }
  // Renders a whole image at once (used by the tests and for small pictures). Returns the buffers and a count of pixels that hit a part.
  function render(C, mode, o) {
    const opt = Object.assign({ W: 96, H: 72, yaw: -32, pitch: 20, zoom: 1, E: 0.06 }, o || {});
    if (mode === 'slice') { const P = slicePlane(C, opt.axis || 'y', opt.pos, opt.W, opt.H, 1, 0, 0, 0), r = sliceIds(C, P, opt.vis || null); let hits = 0; for (let k = 0; k < r.ids.length; k++) if (r.ids[k] >= 0) hits++; r.hits = hits; return r; }
    explode(C, mode === 'layers' ? (opt.explode === undefined ? 0.6 : opt.explode) : 0);
    const fitO = { W: opt.W, H: opt.H, yaw: opt.yaw, pitch: opt.pitch, vis: opt.vis || null }, V = makeView(C, { W: opt.W, H: opt.H, yaw: opt.yaw, pitch: opt.pitch, zoom: opt.zoom, vis: opt.vis || null, fit: opt.fit === false ? null : fitView(C, fitO), xray: mode === 'xray', E: opt.E, clip: mode === 'solid' ? opt.clip : null }), B = buffers(opt.W, opt.H);
    for (let j = 0; j < opt.H; j++) for (let i = 0; i < opt.W; i++) pixel(C, V, B, i, j);
    const px = new Uint8ClampedArray(opt.W * opt.H * 4);
    if (mode === 'xray') tone(V, B, px, 0.5, 1, false); else shade(C, V, B, px, 1, -1);
    let hits = 0, tmax = 0;
    for (let k = 0; k < opt.W * opt.H; k++) { if (mode === 'xray' ? B.tau[k] > 0 : B.pid[k] >= 0) hits++; if (B.tau[k] > tmax) tmax = B.tau[k]; }
    explode(C, 0);
    return { W: opt.W, H: opt.H, V: V, B: B, px: px, hits: hits, tauMax: tmax };
  }

  // ---------- slices ----------
  // A plane across one axis. The picture's horizontal and vertical directions are the other two axes; rot turns it a quarter turn.
  function slicePlane(C, axis, pos, W, H, zoom, panH, panV, rot) {
    const a = typeof axis === 'number' ? axis : AX[axis], b = C.box;
    let eh = a === 0 ? [0, 1, 0] : [1, 0, 0], ev = a === 2 ? [0, 1, 0] : [0, 0, 1];
    if (rot) { const q = eh; eh = ev; ev = [-q[0], -q[1], -q[2]]; }
    const ext = e => { let lo = 0, hi = 0; for (let k = 0; k < 3; k++) { if (e[k] > 0) { lo += b[k]; hi += b[k + 3]; } else if (e[k] < 0) { lo -= b[k + 3]; hi -= b[k]; } } return [lo, hi]; };
    const xh = ext(eh), xv = ext(ev), wd = xh[1] - xh[0], ht = xv[1] - xv[0];
    const s = Math.max(wd / (W * 0.8), ht / (H * 0.74), 1e-6) / (zoom || 1);
    return { axis: a, n: UNIT[a], pos: pos === undefined || pos === null ? (b[a] + b[a + 3]) / 2 : pos, eh: eh, ev: ev, W: W, H: H, s: s, cx: (xh[0] + xh[1]) / 2 + (panH || 0), cy: (xv[0] + xv[1]) / 2 + (panV || 0), xh: xh, xv: xv };
  }
  const planePoint = (P, X, Y) => [P.n[0] * P.pos + P.eh[0] * X + P.ev[0] * Y, P.n[1] * P.pos + P.eh[1] * X + P.ev[1] * Y, P.n[2] * P.pos + P.eh[2] * X + P.ev[2] * Y];
  // Rasterises the slice with one ray per row and one per column, so edges are exact and layers thinner than a pixel still show.
  function sliceIds(C, P, vis) {
    const W = P.W, H = P.H, s = P.s, ids = new Int16Array(W * H).fill(-1), X0 = P.cx - W * s / 2, Y1 = P.cy + H * s / 2, eh = P.eh, ev = P.ev;
    let h0 = Infinity, h1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (let j = 0; j < H; j++) {
      const o = planePoint(P, X0, Y1 - (j + 0.5) * s), ns = sweep(C, o[0], o[1], o[2], eh[0], eh[1], eh[2], vis);
      for (let q = 0; q < ns; q++) {
        let a = Math.ceil(sT0[q] / s - 0.5), b = Math.ceil(sT1[q] / s - 0.5);
        if (b <= a) b = a + 1;
        if (a < 0) a = 0; if (b > W) b = W;
        for (let i = a; i < b; i++) ids[j * W + i] = sP[q];
        if (X0 + sT0[q] < h0) h0 = X0 + sT0[q]; if (X0 + sT1[q] > h1) h1 = X0 + sT1[q];
      }
    }
    for (let i = 0; i < W; i++) {
      const o = planePoint(P, X0 + (i + 0.5) * s, Y1), ns = sweep(C, o[0], o[1], o[2], -ev[0], -ev[1], -ev[2], vis);
      for (let q = 0; q < ns; q++) {
        if (Y1 - sT1[q] < v0) v0 = Y1 - sT1[q]; if (Y1 - sT0[q] > v1) v1 = Y1 - sT0[q];
        if (sT1[q] - sT0[q] > 1.5 * s) continue;
        const j = Math.floor((sT0[q] + sT1[q]) / 2 / s);
        if (j >= 0 && j < H) ids[j * W + i] = sP[q];
      }
    }
    return { ids: ids, W: W, H: H, s: s, P: P, extent: h1 > h0 && v1 > v0 ? [h0, h1, v0, v1] : null };
  }
  function slicePixels(C, R, px, sel) {
    const W = R.W, H = R.H, ids = R.ids;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const k = j * W + i, p = ids[k], o = k * 4;
      let r, g, b;
      if (p < 0) { const grid = 0; r = 9 + grid; g = 14; b = 24; }
      else { const c = C.parts[p].M.col; r = c[0]; g = c[1]; b = c[2]; if (sel === p) { r = r * 0.7 + 0.3 * SEL[0]; g = g * 0.7 + 0.3 * SEL[1]; b = b * 0.7 + 0.3 * SEL[2]; } }
      if ((i > 0 && ids[k - 1] !== p) || (j > 0 && ids[k - W] !== p)) { r *= 0.42; g *= 0.42; b *= 0.42; if (p < 0) { r += 34; g += 40; b += 52; } }
      if (sel >= 0 && sel === p && rim(ids, p, k, i, j, W, H)) { r = SEL[0]; g = SEL[1]; b = SEL[2]; }
      px[o] = r; px[o + 1] = g; px[o + 2] = b; px[o + 3] = 255;
    }
  }
  // The current slice as a bench scene: a grid of square cells, each row of the slice turned into rectangles of bench material.
  function sliceScene(C, P, vis, opts) {
    const o = opts || {}, fill = o.fill || 'water', xh = P.xh, xv = P.xv, size = Math.max(xh[1] - xh[0], xv[1] - xv[0]), m = Math.max(0.3, Math.min(4, 0.35 * size));
    const Wt = xh[1] - xh[0] + 2 * m, Ht = xv[1] - xv[0] + 2 * m, want = Math.max(Wt / 300, Ht / 180, 0.0125);
    const hh = [0.0125, 0.02, 0.025, 0.05, 0.1, 0.2, 0.25, 0.5, 1, 2].find(x => x >= want - 1e-9) || 2, nx = Math.ceil(Wt / hh), ny = Math.ceil(Ht / hh);
    const ops = [], open = {}, used = {}, lost = {};
    let anyAir = false;
    const close = k => { const r = open[k]; ops.push(['mat', r[0], r[1] * hh, r[2] * hh, r[3] * hh, r[4] * hh]); delete open[k]; };
    for (let iy = 0; iy <= ny; iy++) {
      const runs = [];
      if (iy < ny) {
        const org = planePoint(P, xh[0] - m, xv[1] + m - (iy + 0.5) * hh), ns = sweep(C, org[0], org[1], org[2], P.eh[0], P.eh[1], P.eh[2], vis);
        let q = 0, cur = null;
        for (let ix = 0; ix < nx; ix++) {
          const t = (ix + 0.5) * hh;
          while (q < ns && sT1[q] <= t) q++;
          let key = fill;
          if (q < ns && sT0[q] <= t) { const p = C.parts[sP[q]]; key = p.M.bench; used[p.mat] = key; if (key === 'air') anyAir = true; }
          if (cur && cur[0] === key) cur[2] = ix + 1; else { cur = [key, ix, ix + 1]; runs.push(cur); }
        }
        for (let q2 = 0; q2 < ns; q2++) if (sT1[q2] - sT0[q2] < hh) lost[C.parts[sP[q2]].name] = 1;
      }
      const seen = {};
      for (const r of runs) { if (r[0] === fill) continue; const k = r.join('|'); seen[k] = 1; if (open[k]) open[k][4] = iy + 1; else open[k] = [r[0], r[1], r[2], iy, iy + 1]; }
      for (const k of Object.keys(open)) if (!seen[k]) close(k);
    }
    if (anyAir && fill !== 'air') ops.push(['regif', 1, 'air', 0, nx * hh, 0, ny * hh]);
    const swaps = Object.keys(used).filter(k => !MAT[k].exact || MAT[k].bench !== k).map(k => MAT[k].name + ' → ' + BL.B.MATS[BL.ID[used[k]]].name.toLowerCase());
    const src = Object.assign({ q: 0, E: 1.25, geom: 'parallel', y: ny * hh / 2, width: Math.min(ny * hh, xv[1] - xv[0] + m), x: 0.0001 }, o.source || {});
    if (src.spec && !(BL.SPECTRA && BL.SPECTRA[src.spec])) delete src.spec;
    return { id: 'geomslice', group: 'From the geometry viewer', title: C.def.title + ', slice', blurb: 'A slice sent from the geometry viewer.', grid: [nx, ny, hh], fill: fill, ops: ops,
      regions: anyAir && fill !== 'air' ? [{ id: 1, name: 'Gas in the slice' }] : [], source: src, edit: 'all', instruments: ['regions', 'ledger'], target: 400000, show: { tracks: true, dose: true },
      guide: 'This is the slice you sent from the geometry viewer (' + 'xyz'[P.axis] + ' = ' + fmt.fix(P.pos, 2) + ' cm), on a grid of ' + fmt.sig(hh * 10, 3) + ' mm cells in ' + fill + '. The beam enters from the left of the picture. The bench is a two-dimensional slice that is uniform into the screen, so a circle here is a long cylinder and a rectangle is a long bar.'
        + (swaps.length ? ' Materials the bench does not have were replaced by the nearest it has: ' + swaps.join('; ') + '.' : '') + (Object.keys(lost).length ? ' Parts thinner than one cell may be missing or thickened: ' + Object.keys(lost).slice(0, 6).join(', ') + '.' : ''),
      tries: ['Press Run and watch where the energy goes. Then change the particle and energy in the Source controls.', anyAir && fill !== 'air' ? 'The gas in the slice is a scoring region: its dose and uncertainty are in the table below the bench.' : 'Paint a detector into the slice in the Build tools to score dose where you want it.', 'Go back to the geometry viewer, move the slice, and send it again to see how the result depends on where you cut.'] };
  }

  // ---------- the library ----------
  const BUILTIN = { id: 'steps', title: 'Test block: step wedge, ball and air hole', group: 'Test objects', make(S, P) {
    return { axis: 'x', source: 'schematic', dims: 'Schematic: an invented test object with round-number dimensions: a 6 × 2 × 4 cm acrylic block; aluminium steps 2, 4 and 8 mm thick; a 6 mm steel ball; a 6 mm air hole; a 1 mm graphite disc.',
      blurb: 'A block for learning the viewer: the same thicknesses of different materials, to see how contrast depends on photon energy.',
      view: { yaw: -28, pitch: 18, E: 0.06, level: 0.5, window: 1 }, bench: { fill: 'air' },
      parts: [
        P('block', 'Acrylic block', S.box(6, 2, 4), 'pmma', 'plastic', 0, 'A block of PMMA, 2 cm thick in the viewing direction of the front view. It is the uniform background against which the inserts are seen.'),
        P('step2', 'Aluminium step, 2 mm', S.box(1.2, 0.2, 1.2, { at: [-2.1, 0, 0.9] }), 'aluminium', 'metal', 1, 'A 2 mm aluminium plate. At 30 keV it is easily seen because photoelectric absorption rises steeply with atomic number; at megavoltage energies it almost disappears.'),
        P('step4', 'Aluminium step, 4 mm', S.box(1.2, 0.4, 1.2, { at: [-0.7, 0, 0.9] }), 'aluminium', 'metal', 1, 'A 4 mm aluminium plate: twice the thickness, twice the line integral of the attenuation coefficient.'),
        P('step8', 'Aluminium step, 8 mm', S.box(1.2, 0.8, 1.2, { at: [0.7, 0, 0.9] }), 'aluminium', 'metal', 1, 'An 8 mm aluminium plate, the thickest step of the wedge.'),
        P('ball', 'Steel ball', S.sph(0.3, { at: [2.1, 0, 0.9] }), 'steel', 'heavy', 1, 'A 6 mm steel ball. The chord through a sphere depends on where the ray crosses it, so its image is brightest at the centre.'),
        P('disc', 'Graphite disc, 1 mm', S.cyl(0.5, -0.05, 0.05, { axis: 'y', at: [-1.4, 0, -0.9] }), 'graphite', 'wall', 1, 'One millimetre of graphite, like a thick chamber wall. It has nearly the same atomic number as the acrylic around it, so it is visible only through its higher density.'),
        P('hole', 'Air hole', S.cyl(0.3, -1, 1, { axis: 'y', at: [0.6, 0, -0.9] }), 'air', 'gas', 2, 'A 6 mm hole drilled through the block. It transmits more than its surroundings: the opposite contrast to the metal inserts.'),
      ],
      why: [['Contrast depends on energy', 'At 30 to 60 keV the photoelectric effect matters and attenuation rises steeply with atomic number, so aluminium and steel stand out from plastic. Above about 1 MeV almost every interaction is Compton scattering, which depends on electron density alone: thin, low-density parts vanish and only thick, dense ones remain.'],
        ['The radiograph is a line integral', 'Each pixel shows exp(−Σ μ t) along one straight ray. Two parts in line multiply their transmissions, and the picture cannot tell you which came first. That is why the slice and layer views are needed as well.']] };
  } };
  const cache = {};
  const entries = () => (BL.GEOM_LIB || []).concat([BUILTIN]);
  function getObject(id) {
    if (cache[id]) return cache[id];
    const e = entries().find(x => x.id === id);
    if (!e) return null;
    return (cache[id] = compile(Object.assign({ id: e.id, title: e.title, group: e.group }, e.make(S, part))));
  }

  const state = { busy: false, obj: null, mode: null };
  BL.geom = { fitView: fitView, S: S, part: part, MAT: MAT, ROLE: ROLE, mu: mu, compile: compile, compileSolid: compileSolid, entries: entries, get: getObject, visible: visible, explode: explode, cast: cast, pathIntegral: pathIntegral,
    chordAt: chordAt, volume: volume, camera: camera, render: render, slicePlane: slicePlane, sliceIds: sliceIds, sliceScene: sliceScene, state: state, maxW: 760 };

  // ---------- the page: a workbench on the design system ----------
  BL.addStyle('geom', `
.geom-stagebox canvas.geom-ov { cursor: grab; }
.geom-stagebox canvas.geom-ov:active { cursor: grabbing; }
.geom-stagebox[data-tool="point"] canvas.geom-ov { cursor: crosshair; }
.geom-img { display: none; }
#geom-toolbar .ui-seg { flex-wrap: nowrap; max-width: none; }
#geom-toolbar .ui-seg button { min-width: calc(var(--sp-5) + var(--sp-1)); }
#view[data-tier="compact"] #geom-view button { padding-inline: var(--sp-1); }
.geom-say { display: grid; align-items: center; min-height: var(--sp-5); }
.geom-say > * { grid-area: 1 / 1; min-width: 0; }
.geom-say.is-said #geom-hint { visibility: hidden; }
.geom-now { display: flex; align-items: center; gap: var(--sp-0) var(--sp-3); }
#geom-probe { color: var(--screen-ink); font-family: var(--font-m); min-width: 0; }
.geom-more { flex: none; min-height: var(--sp-5); padding: 0 var(--sp-1); border: 0; border-radius: var(--r-xs); background: transparent; cursor: pointer; font: inherit; color: var(--screen-ink); text-decoration: underline; text-decoration-color: var(--screen-ctl); text-underline-offset: 3px; }
.geom-more:hover { color: var(--screen-accent-2); }
.geom-more:focus-visible { outline-offset: calc(-1 * var(--focus-w)); }
.geom-parts { display: flex; flex-direction: column; gap: var(--sp-0); }
.geom-layer-h { font: var(--w-head) var(--t-xs)/var(--lh-head) var(--font-d); letter-spacing: var(--ls-cap); color: var(--ink-3); text-transform: uppercase; padding: var(--sp-2) var(--sp-1) var(--sp-0); }
.geom-layer-h:first-child { padding-top: 0; }
.geom-part { display: grid; grid-template-columns: auto auto minmax(0, 1fr); gap: var(--sp-2); align-items: center; padding: 0 var(--sp-2) 0 var(--sp-1); min-height: var(--row); border-radius: var(--r-s); box-shadow: inset 0 0 0 1px transparent; }
.geom-part[aria-current="true"] { background: var(--tint); box-shadow: inset 0 0 0 1px var(--accent); }
.geom-vis { display: grid; place-items: center; min-width: var(--sp-6); min-height: var(--row); cursor: pointer; }
.geom-vis:has(:disabled) { cursor: default; }
.geom-part .ui-check { width: var(--sp-5); height: var(--sp-5); }
.geom-nm { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 0 var(--sp-3); min-width: 0; }
.geom-part button { flex: 1 1 auto; min-height: var(--row); max-width: 100%; border: 0; border-radius: var(--r-xs); background: transparent; color: var(--ink); text-align: left; cursor: pointer; padding: var(--sp-1) 0; font: inherit; font-weight: var(--w-num); overflow-wrap: anywhere; }
.geom-part button:hover { color: var(--accent); }
.geom-part small { color: var(--ink-3); font-size: var(--t-xs); overflow-wrap: anywhere; }
.geom-part.off button { color: var(--ink-3); text-decoration: line-through; }
#geom-send { white-space: normal; max-width: 100%; }
.geom-why { display: grid; gap: var(--sp-4) var(--sp-5); grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)); }
.geom-why h4 { margin-bottom: var(--sp-1); }
.geom-why p { color: var(--ink-2); max-width: 72ch; }
.geom-keys { display: flex; flex-wrap: wrap; gap: var(--sp-1) var(--sp-3); font-size: var(--t-xs); color: var(--ink-2); }
.geom-keys span { display: inline-flex; align-items: center; gap: var(--sp-2); }
@media (pointer: coarse) { #geom-toolbar .ui-seg button { min-width: var(--hit); } }
@media (forced-colors: active) {
  .geom-part .swatch, .geom-keys .swatch { forced-color-adjust: none; border-color: CanvasText; }
  .geom-part[aria-current="true"] { outline: 2px solid Highlight; outline-offset: -2px; }
}
`);
  const E_MIN = 0.03, E_MAX = 6, AXN = ['x', 'y', 'z'];
  const E_PRESETS = [[0.03, '30 keV'], [0.06, '60 keV'], [0.1, '100 keV'], [0.38, '0.38 MeV'], [1.25, '1.25 MeV'], [2, '2 MeV'], [6, '6 MeV']];
  const MEASURE = 'Click a part to measure it across and along through that point. The outer dimensions of the cut are drawn on the picture.';
  const SLOW = 700;                       // ms: a picture that takes longer than this says so through the frame
  const mm = (cm, d) => fmt.fix(cm * 10, d === undefined ? (cm < 1 ? 2 : 1) : d) + ' mm';
  const len = cm => (cm >= 10 ? fmt.sig(cm, 3) + ' cm' : mm(cm));
  const inText = s => (/^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);      // a material's name inside a sentence (PMMA keeps its capitals)
  const wrapDeg = a => ((a + 180) % 360 + 360) % 360 - 180;
  const swatchOf = (p, slice) => 'rgb(' + (slice ? p.M.col : p.col).join(',') + ')';      // the colour the picture is painted with
  const setSel = () => { const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(BL.css('--screen-accent') || '').trim()); if (m) for (let k = 0; k < 3; k++) SEL[k] = parseInt(m[k + 1], 16); };
  const kept = {};                        // object id -> the state it was left in, for going back to it in this visit
  const plain = {};                       // history entry of the plain route -> the object it showed, for going back to it
  const entryNo = () => { try { const s = history.state; return s && s.bl !== undefined && s.bl !== null ? String(s.bl) : ''; } catch (e) { return ''; } };

  let cleanup = null;
  BL.views.geom = {
    enter(root, arg) {
      const ux = BL.ui, list = entries(), saved = BL.store.get('geom', {}), known = list.some(e => e.id === arg);
      const at = known ? '' : entryNo(), id = known ? arg : at && plain[at] ? plain[at] : list.some(e => e.id === saved.obj) ? saved.obj : list[0].id;
      if (at) plain[at] = id;
      const C = getObject(id), def = C.def, dv = def.view || {};
      const YAW = dv.yaw === undefined ? -32 : dv.yaw, PITCH = dv.pitch === undefined ? 20 : dv.pitch;
      let st = null;
      // all that a set-up fixes, as one string, for the frame's mark "changed" (not the view, the selection or the automatic window)
      const setupState = () => (st ? JSON.stringify([st.cut.axis, st.cut.f, st.cut.flip, st.peel, st.explode, Object.keys(st.hidden).filter(k => st.hidden[k]).sort(), st.slice.axis, st.slice.f, st.slice.rot, st.E, st.invert, st.auto || [st.level, st.window], Math.round(st.yaw), Math.round(st.pitch)]) : '');
      const wb = ux.workbench({ id: 'geom', eyebrow: 'Physics lab', title: 'Geometry viewer',
        purpose: 'Take a detector, a source or a machine part, look through it as a radiograph, peel it apart layer by layer, cut it anywhere, and read what each part is and why it is there.',
        presets: { view: 'geom', current: id, items: list.map(e => ({ id: e.id, title: e.title, group: e.group })), state: setupState, restores: true }, stageTitle: 'Object view',
        limits: 'Every part is an idealised solid with nominal or typical dimensions and no drawing is a manufacturer’s design. The radiograph is a parallel, single-energy, primary-only projection, exp(−Σ μt), with no scatter, divergence or detector response.',
        about: [h('p', { text: 'Parts are analytic solids (boxes, cones, spheres, solids of revolution, prisms) combined by union, difference and intersection, and the pictures are made by casting rays through the part list. Welds, threads, glue, wiring and tolerances are left out. Attenuation uses the total coefficients in the engine’s NIST tables; a material that is not in those tables borrows the coefficient per gram of the nearest one that is, at its own typical density, and is listed whenever it is used.' }),
          h('p', null, 'Use it to understand construction, not as an engineering reference. For the named Varian and Elekta designs, and how the bending system and collimation differ between families, see ', h('a', { href: '#machines', text: 'Treatment machines' }), '.')] });
      BL.calmL2.setup(wb);

      // the object's own settings when it is picked or first opened; on going back, what the trainee left
      const fresh = () => ({ mode: ['solid', 'xray', 'layers', 'slice'].indexOf(saved.mode) >= 0 ? saved.mode : 'solid', yaw: YAW, pitch: PITCH, zoom: 1,
        E: dv.E || 0.06, level: dv.level === undefined ? 0.5 : dv.level, window: dv.window === undefined ? 1 : dv.window, invert: false,
        cut: { axis: dv.cut === undefined ? 'y' : dv.cut, f: dv.cutAt === undefined ? 0.5 : dv.cutAt, flip: !!dv.cutFlip }, peel: 0, explode: 0.6, hidden: (def.off || []).reduce((o, k) => { o[k] = true; return o; }, {}), sel: null,
        slice: { axis: dv.slice || 'y', f: dv.sliceAt === undefined ? 0.5 : dv.sliceAt, rot: 0, zoom: 1, panH: 0, panV: 0, tool: 'select' }, pin: null, ruler: null, chords: null, auto: true, fit: null });
      wb.setup(id, () => { st = fresh(); });
      if (!st) st = kept[id] || fresh();
      kept[id] = st;
      state.obj = id; state.mode = st.mode; state.st = st;
      const save = () => BL.store.set('geom', { obj: id, mode: st.mode });
      save();
      root.appendChild(wb.root);
      if (arg && !known) BL.unknownArg('geom', arg, 'object');
      setSel();

      // ----- the picture: a hidden canvas holds the rendered pixels; the stage canvas shows them with the labels on top
      const img = h('canvas', { class: 'geom-img', id: 'geom-canvas', 'aria-hidden': 'true' });
      const ov = h('canvas', { class: 'geom-ov', id: 'geom-overlay', 'aria-label': def.title });
      const box = h('div', { class: 'geom-stagebox', id: 'geom-stagebox' }, ov, img);       // the shown canvas first: the hidden pixel buffer is not the picture
      wb.stage.appendChild(box);

      // ----- the status line: how to use the picture, or what is under the pointer, or what is selected
      const small = () => !!ux.tier && ux.tier() === 'compact';
      const touch = () => { try { return !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || (ux.tier && ux.tier() === 'compact'); } catch (e) { return false; } };
      const hint = h('span', { id: 'geom-hint' }), probe = h('span', { id: 'geom-probe' });
      const more = h('button', { type: 'button', class: 'geom-more', id: 'geom-read', text: 'Read about it', hidden: true, on: { click: () => showPanel() } });
      const say = h('span', { class: 'geom-say', id: 'geom-say' }, hint, h('span', { class: 'geom-now' }, probe, more));
      wb.status(say);
      function paintHint() {
        const t = touch(), tool = st.slice.tool;
        const use = st.mode !== 'slice' ? 'drag to turn, ' + (st.mode === 'xray' ? (t ? 'tap to read a ray.' : 'click to read one ray.') : t ? 'tap to read a part.' : 'click a part to read about it.')
          : tool === 'ruler' ? (t ? 'tap two points to rule.' : 'drag, or click two points, to rule a distance.') : tool === 'pan' ? (t ? 'drag to move the slice.' : 'drag to move the slice, or click the point to centre.') : t ? 'tap a part to measure it.' : 'click a part to measure it.';
        hint.textContent = (t ? 'Pinch to zoom, ' : 'Ctrl + wheel to zoom, ') + use;
      }
      const selPart = () => (st.sel && C.byId[st.sel] ? C.parts[C.byId[st.sel].i] : null);
      const rest = () => { if (st.mode === 'xray') return st.pin && st.pin.text ? st.pin.text : ''; const p = selPart(); return p ? p.name + ', ' + inText(p.M.name) : ''; };
      function tell(text) { const r = rest(); probe.textContent = text || r; more.hidden = !!text || !r; say.classList.toggle('is-said', !!(text || r)); }
      function showPanel() {
        const x = BL.$(st.mode === 'xray' ? 'geom-ray-panel-title' : 'geom-selected-title'); if (!x) return;
        x.setAttribute('tabindex', '-1');
        try { x.focus({ preventScroll: true }); (x.closest('.ui-panel') || x).scrollIntoView({ block: 'start', behavior: ux.reduced() ? 'auto' : 'smooth' }); } catch (e) { /* the panel is on the page */ }
      }

      // ----- the toolbar: the view switch stays; the tools of a view are built when the view changes (drawTools)
      const viewSeg = ux.seg({ id: 'geom-view', label: null, ariaLabel: 'View', size: 'small', items: [['solid', 'Solid'], ['xray', 'X-ray'], ['layers', 'Layers'], ['slice', 'Slice']], value: st.mode, onChange: m => setMode(m) });
      wb.toolbar.insertBefore(viewSeg, wb.toolbar.firstChild);
      const qb = (bid, label, fn, icon, title, pressed) => ux.button({ id: bid, label: label, icon: icon, kind: 'quiet', size: 'small', title: title, onClick: fn, pressed: pressed });
      const ib = (bid, icon, name, fn) => ux.button({ id: bid, icon: icon, kind: 'quiet', size: 'small', ariaLabel: name, onClick: fn });
      const VIEW_TOOLS = [h('span', { class: 'sep' }), qb('geom-front', 'Front', () => orient(0, 0, 'y'), null, 'Look from the front'), qb('geom-side', 'Side', () => orient(90, 0, 'x'), null, 'Look from the side'), qb('geom-top', 'Top', () => orient(0, 90, 'z'), null, 'Look from above'), h('span', { class: 'vr' }),
        ib('geom-zoom-out', 'zoom-out', 'Zoom out (or -)', () => { zoomBy(1 / 1.25); saySoon(zoomSay); }), ib('geom-zoom-in', 'zoom-in', 'Zoom in (Ctrl and the wheel, or +)', () => { zoomBy(1.25); saySoon(zoomSay); }), ib('geom-reset', 'fit', 'Reset the view (or 0)', () => resetView())];
      let tools = {};
      function drawTools() {
        wb.clearOwn(); tools = {};
        const own = x => { wb.own(x); return x; };
        own(h('span', { class: 'vr' }));
        if (st.mode === 'solid') {
          tools.axis = own(ux.seg({ id: 'geom-cut-axis', ariaLabel: 'Cut across', size: 'small', items: [['off', 'No cut'], ['x', 'x'], ['y', 'y'], ['z', 'z']], value: st.cut.axis, onChange: a => { st.cut.axis = a; refresh(); } }));
          tools.flip = own(qb('geom-cut-flip', 'Other side', () => { st.cut.flip = !st.cut.flip; refresh(); }, 'layers', 'Keep the other side of the cut', st.cut.flip));
        } else if (st.mode === 'xray') {
          tools.energy = own(ux.seg({ id: 'geom-energy-set', ariaLabel: 'Photon energy presets', size: 'small', items: E_PRESETS, value: null, onChange: e => setEnergy(+e) }));
        } else if (st.mode === 'layers') {
          tools.peel = own(qb('geom-peel-more', 'Peel', () => peelBy(1), 'minus', 'Peel one more layer'));
          tools.unpeel = own(qb('geom-peel-less', 'Restore', () => peelBy(-1), 'plus', 'Put one layer back'));
          tools.explode = own(qb('geom-explode-toggle', 'Explode', () => { st.explode = st.explode > 0.01 ? 0 : 0.6; refresh(); }, 'layers', 'Explode or collapse the parts', st.explode > 0.01));
        } else {
          tools.slice = own(ux.seg({ id: 'geom-slice-axis', ariaLabel: 'Slice across', size: 'small', items: [['x', 'x'], ['y', 'y'], ['z', 'z']], value: st.slice.axis, onChange: setAxis }));
          tools.tool = own(ux.seg({ id: 'geom-slice-tool', ariaLabel: 'What a click or a drag does', size: 'small', items: [['select', 'Measure'], ['ruler', 'Ruler'], ['pan', 'Move']], value: st.slice.tool, onChange: setTool }));
          tools.rot = own(qb('geom-slice-rot', 'Turn 90°', () => setRot(!st.slice.rot), null, 'Turn the slice by 90 degrees', !!st.slice.rot));
        }
        VIEW_TOOLS.forEach(own);
        requestAnimationFrame(() => requestAnimationFrame(showPick));
      }
      // on a narrow bar the chosen view is brought clear of the bar's end (the bar scrolls inside itself, the page does not)
      function showPick() {
        const tb = wb.toolbar, b = viewSeg.button && viewSeg.button(st.mode), end = tb.querySelector('.wb-toolbar-end');
        if (!alive || !b || !(tb.scrollWidth - tb.clientWidth > 1)) return;
        const r = b.getBoundingClientRect(), t = tb.getBoundingClientRect(), stop = (end && end.getClientRects().length ? end.getBoundingClientRect().left : t.right) - 24;
        if (r.right > stop) tb.scrollLeft += Math.ceil(r.right - stop); else if (r.left < t.left + 8) tb.scrollLeft -= Math.ceil(t.left + 8 - r.left);
      }

      // ----- the dock: the controls of the view, the angle in numbers, the object
      const controls = h('div', { class: 'stack', id: 'geom-controls-body' });
      // "Reset set-up" opens the object with fresh(), which holds the value of every control here. The frame would also write back
      // what it noted at the first press in the dock, by the id of a control's box: values the picture or the toolbar had moved
      // by then. So these boxes carry no id (the number box, the slider and the label keep theirs)
      const free = c => { c.removeAttribute('id'); return c; };
      const turnS = free(ux.slider({ id: 'geom-yaw', label: 'Turn about z', min: -180, max: 180, step: 1, value: Math.round(st.yaw), unit: '°', onChange: v => { st.yaw = v; dropPin(); refresh(true); } }));
      const tiltS = free(ux.slider({ id: 'geom-pitch', label: 'Tilt', min: -90, max: 90, step: 1, value: Math.round(st.pitch), unit: '°', onChange: v => { st.pitch = v; dropPin(); refresh(true); } }));
      const angle = ux.group('Viewing angle', [turnS, tiltS], { id: 'geom-angle', collapsible: true, open: false });
      wb.rail.appendChild(ux.group('This view', [controls], { id: 'geom-controls' }));
      wb.rail.appendChild(angle);
      const objGroups = {}, objItems = [];
      for (const e of list) { (objGroups[e.group] || (objGroups[e.group] = { group: e.group, items: [] })).items.push([e.id, e.title]); }
      for (const g of Object.keys(objGroups)) objItems.push(objGroups[g]);
      wb.rail.appendChild(ux.group('Object', [
        ux.select({ id: 'geom-object', label: 'Object', items: objItems, value: id, onChange: v => BL.go('geom-' + v) }),
        h('div', null, ux.badge(def.source === 'published' ? 'Published dimensions' : 'Schematic: not to scale', def.source === 'published' ? 'good' : 'warn', { id: 'geom-source' })),
        def.blurb ? h('p', { class: 'ui-hint', id: 'geom-blurb', text: def.blurb }) : null]));

      // ----- the read-outs: the parts shown lead; the last two belong to the view
      const tParts = ux.tile({ id: 'geom-tile-parts', label: 'Parts shown' }), tSize = ux.tile({ id: 'geom-tile-size', label: 'Overall size (cm)' });
      const LABELS = { solid: ['Cut plane', 'Viewing angle'], xray: ['Photon energy', 'Window of transmission'], layers: ['Layers removed', 'Explode along ' + AXN[C.ax]], slice: ['Slice plane', 'Zoom'] };
      let tA = null, tB = null;
      function drawTiles() {
        tA = ux.tile({ id: 'geom-tile-a', label: LABELS[st.mode][0] }); tB = ux.tile({ id: 'geom-tile-b', label: LABELS[st.mode][1] });
        wb.strip.set([tParts, tSize, tA, tB], { lead: tParts });
      }
      const setTile = (t, value, unit, sub) => t.update({ value: value, unit: unit || '', sub: sub || '' });

      // ----- panels: parts, selected part, then the view's own results, then why it matters and sources
      const partsBox = h('div', { class: 'geom-parts', id: 'geom-parts' }), peelNote = h('span', { class: 'small dim', id: 'geom-peelnote' }), selBox = h('div', { class: 'stack', id: 'geom-selbox' });
      const seen = { lo: 1, hi: false };
      const rayPred = S2.predict({ id: 'geom-predict', prompt: 'Predict the percentage of the photons that get through the ray you click next. The scale in the picture shows the transmission of each grey.', unit: '%', tolerance: 15 }), seenModes = new Set([st.mode]);
      const showAll = ux.button({ id: 'geom-showall', label: 'Show all', size: 'small', icon: 'eye', onClick: () => { st.hidden = {}; st.peel = 0; refresh(); pinRay(); } });
      const partsPanel = ux.panel('Parts, outside in', [partsBox, h('div', { class: 'row' }, showAll, peelNote)], { id: 'geom-parts-panel', help: 'Layer 0 is the outermost. Each part has a visibility switch; peeling in the Layers view hides whole layers.' });
      const selPanel = ux.panel('Selected part', selBox, { id: 'geom-selected' });
      const rayBox = h('div', { class: 'wb-slot', id: 'geom-raybox' }), sliceBox = h('div', { class: 'wb-slot', id: 'geom-slicebox' });
      wb.panels.appendChild(partsPanel); wb.panels.appendChild(selPanel); wb.panels.appendChild(rayBox); wb.panels.appendChild(sliceBox);
      if (def.why && def.why.length) wb.panels.appendChild(ux.panel('Why it matters: from the geometry to the dosimetry', h('div', { class: 'geom-why', id: 'geom-why' }, def.why.map(w => h('div', null, h('h4', { text: w[0] }), h('p', { text: w[1] })))), { id: 'geom-why-panel', span: 'all' }));
      const srcBody = [h('p', { class: 'prose', text: def.dims || 'Schematic: typical proportions, not to scale.' })];
      if (def.refs && def.refs.length) srcBody.push(h('ul', { class: 'prose small' }, def.refs.map(r => h('li', { text: r }))));
      wb.panels.appendChild(ux.panel('Dimensions and sources', srcBody, { id: 'geom-dims', span: 'all' }));

      // ----- rendering
      let W = 0, H = 0, cw = 0, ch = 0, B = null, image = null, job = null, raf = 0, sliceR = null, sliceP = null, alive = true, lastV = null, wl = {}, kit = null, painted = 0, cost = 0, slow = false;
      const ictx = img.getContext('2d');
      // Studio is a desktop display of these same analytic buffers. It never
      // participates in ray casting, fitting, picking or quantitative read-outs.
      const studio = document.documentElement?.dataset?.desktop === 'studio' && BL.studio?.geometry
        ? BL.studio.geometry(box, wb.toolbar, () => { if (alive && image) paint(); }) : null;
      const vis = () => visible(C, st.hidden, st.peel);
      // the pixel buffer takes the shape of the stage as the kit measured it, and about the same number of pixels at every shape
      function size() {
        if (B && kit.w === cw && kit.h === ch) return;
        cw = kit.w; ch = kit.h;
        const w = Math.max(120, Math.round(Math.min(cw, BL.geom.maxW * Math.sqrt(0.68 * cw / ch)))), hgt = Math.max(80, Math.round(w * ch / cw));
        if (w === W && hgt === H) return;
        W = w; H = hgt; img.width = W; img.height = H;
        B = buffers(W, H); image = ictx.createImageData(W, H);
      }
      // on a phone the transmission scale would stand on the object: its columns of the buffer are left free at the right
      const beside = () => (st.mode === 'xray' && small() ? Math.round((38 + 2.6 * ux.px(12)) * W / cw) : 0);
      const clip = () => (st.mode === 'solid' && st.cut.axis !== 'off' ? { axis: AX[st.cut.axis], pos: C.box[AX[st.cut.axis]] + st.cut.f * (C.box[AX[st.cut.axis] + 3] - C.box[AX[st.cut.axis]]), ge: !st.cut.flip } : null);
      const viewOpts = () => ({ W: W, H: H, yaw: st.yaw, pitch: st.pitch, zoom: st.zoom, vis: vis(), xray: st.mode === 'xray', E: st.E, clip: clip(), fit: st.fit });
      const selIndex = () => (st.sel && C.byId[st.sel] ? C.byId[st.sel].i : -1);
      const slicePos = () => C.box[AX[st.slice.axis]] + st.slice.f * (C.box[AX[st.slice.axis] + 3] - C.box[AX[st.slice.axis]]);
      function paint() {
        if (!image) return;
        const t0 = performance.now();
        if (st.mode === 'slice') { if (sliceR) slicePixels(C, sliceR, image.data, selIndex()); }
        else if (st.mode === 'xray') tone(job ? job.V : lastV, B, image.data, st.level, st.window, st.invert);
        else shade(C, job ? job.V : lastV, B, image.data, job ? job.step : 1, selIndex());
        ictx.putImageData(image, 0, 0);
        if (studio) studio.paint(ictx, C, job ? job.V : lastV, B, st.mode, job ? job.step : 1, selIndex(), SEL);
        painted = performance.now(); cost = painted - t0;
        if (kit) kit.redraw();
      }
      function refresh(noFit) {            // something changed: draw again from the coarsest pass (noFit: keep the framing, as while turning)
        if (!alive) return;
        size();
        if (st.mode === 'slice') {
          job = null; explode(C, 0);
          sliceP = slicePlane(C, st.slice.axis, slicePos(), W, H, st.slice.zoom, st.slice.panH, st.slice.panV, st.slice.rot);
          sliceR = sliceIds(C, sliceP, vis());
          state.busy = false; endSlow(); drawState(); drawKeys(); paint();
          return;
        }
        explode(C, st.mode === 'layers' ? st.explode : 0);
        if (!noFit || !st.fit) {
          const w = W - beside(); st.fit = fitView(C, { W: w, H: H, yaw: st.yaw, pitch: st.pitch, vis: vis() });
          if (st.fit) st.fit.k *= Math.min(W, H) / Math.min(w, H);      // makeView scales by the whole picture
        }
        lastV = makeView(C, viewOpts());
        if (beside()) lastV.c = lastV.c.map((v, a) => v + lastV.u[a] * 0.5 * beside() * lastV.s);
        placePin();
        drawState();
        job = { V: lastV, pass: 0, step: 8, y: 0, t0: performance.now(), shown: false };
        state.busy = true;
        if (!raf) raf = requestAnimationFrame(tick);
      }
      // the part of the picture's rays that is done: a pass with step s leaves one pixel in s x s cast
      const doneOf = j => { const s = j.step, was = j.pass ? 1 / (4 * s * s) : 0; return was + (1 / (s * s) - was) * Math.min(1, j.y / H); };
      // the rays are cast in slices of 11 ms a frame, so that keys and typing get in between; the picture sharpens as they come (on a
      // slow computer in fewer steps, so that showing it does not take the time that casting needs). With
      // motion reduced or paused it shows the end only (and, when that is not there at once, one coarse picture to turn by)
      function tick() {
        raf = 0;
        if (!job || !alive) return;
        const t0 = performance.now(), V = job.V;
        while (job && performance.now() - t0 < 11) {
          const s = job.step, j = job.y, first = job.pass === 0;
          for (let i = 0; i < W; i += s) {
            if (!first && i % (2 * s) === 0 && j % (2 * s) === 0) continue;
            pixel(C, V, B, i, j);
            if (s > 1) {
              const k = j * W + i, d = B.depth[k], p = B.pid[k], c = B.cut[k], t = B.tau[k], x1 = Math.min(W, i + s), y1 = Math.min(H, j + s);
              for (let y = j; y < y1; y++) for (let x = i; x < x1; x++) { const q = y * W + x; B.depth[q] = d; B.pid[q] = p; B.cut[q] = c; B.tau[q] = t; }
            }
          }
          job.y += s;
          if (job.y >= H) { if (s === 1) { job = null; break; } job.pass++; job.step = s / 2; job.y = 0; if (first) break; }
        }
        if (!job) { state.busy = false; if (st.mode === 'xray' && st.auto) autoWin(); drawInfo(); paint(); endSlow(); return; }
        if (ux.motionPaused() ? !job.shown && t0 - painted > 120 : t0 - painted > 3 * cost) { job.shown = true; paint(); }
        if (slow || t0 - job.t0 > SLOW) { slow = true; wb.busy(true, { label: 'Drawing', lamp: 'Drawing', stop: true, value: doneOf(job), max: 1 }); }
        raf = requestAnimationFrame(tick);
      }
      // the frame says the end of a long render. With nothing focused, or the read-outs out of view, it would move the focus or
      // leave a "Results ready" chip on the picture, which a view redrawn at each turn must not: then only the sentence is said
      function endSlow(leaving) {
        if (!slow) return;
        slow = false;
        if (leaving) { wb.busy(false, { done: false }); return; }
        const a = document.activeElement, r = wb.strip.el.getBoundingClientRect(), quiet = !a || a === document.body || r.top >= (window.innerHeight || 800) || r.bottom <= 0;
        if (quiet) { wb.busy(false, { done: false }); ux.announce('Picture drawn.'); } else wb.busy(false, { say: 'Picture drawn.' });
      }
      // Window and level from the 1st and 99th percentiles of transmission over the object's footprint.
      function autoWin() {
        if (!B) return;
        let n = 0; const t = new Float64Array(W * H);
        for (let k = 0; k < W * H; k++) if (B.pid[k] >= 0) t[n++] = Math.exp(-B.tau[k]);
        if (n < 20) return;
        const q = t.subarray(0, n).sort(), lo = q[Math.floor(0.01 * (n - 1))], hi = q[Math.ceil(0.99 * (n - 1))], win = Math.max(0.005, (hi - lo) * 1.08), lev = (lo + hi) / 2;
        st.level = Math.round(lev * 1000) / 1000; st.window = Math.round(win * 1000) / 1000;
        if (wl.sl) { wl.sl.set(st.level, false); wl.sw.set(st.window, false); }
      }

      // ----- the stage: the rendered pixels, then scale bar, axes, colour bar, dimensions and the ruler
      function niceLen(cm) { const p = Math.pow(10, Math.floor(Math.log10(cm))), f = cm / p; return (f >= 5 ? 5 : f >= 2 ? 2 : 1) * p; }
      function drawStage(c, S) {
        if (!image || !W) return;
        if (S.w !== cw || S.h !== ch) refresh();        // the stage has a new size (the window, a sheet, the full window): the buffer follows it
        c.save(); c.imageSmoothingEnabled = true; c.drawImage(img, 0, 0, S.w, S.h); c.restore();
        overlay(c, S);
      }
      // a line in the stage's own colour on a dark one, so that it reads over a light part and a dark one
      function lined(c, color, width, path) {
        c.save(); c.lineCap = 'round'; c.strokeStyle = BL.css('--screen'); c.lineWidth = width + 2.5; c.globalAlpha = 0.7; c.beginPath(); path(); c.stroke();
        c.globalAlpha = 1; c.strokeStyle = color; c.lineWidth = width; c.beginPath(); path(); c.stroke(); c.restore();
      }
      function cross(c, x, y, r, color) { lined(c, color, 1.5, () => { if (r) { c.moveTo(x + r, y); c.arc(x, y, r, 0, 6.2832); } c.moveTo(x - 12, y); c.lineTo(x + 12, y); c.moveTo(x, y - 12); c.lineTo(x, y + 12); }); }
      function overlay(c, S) {
        const w = S.w, hgt = S.h, k = w / W, T = S.text, f = ux.px(12);
        const ink = BL.css('--screen-ink'), dim = BL.css('--screen-dim'), pick = BL.css('--screen-accent');
        c.lineWidth = 1;
        const s = st.mode === 'slice' ? (sliceP ? sliceP.s : 1) : (lastV ? lastV.s : 1), bar = niceLen(W * s * 0.22), bw = bar / s * k, bx = 14, by = hgt - 14;
        c.strokeStyle = ink; c.lineWidth = 1.5; c.beginPath(); c.moveTo(bx, by - 5); c.lineTo(bx, by); c.lineTo(bx + bw, by); c.lineTo(bx + bw, by - 5); c.stroke(); c.lineWidth = 1;
        T(bar >= 1 ? fmt.sig(bar, 2) + ' cm' : fmt.sig(bar * 10, 2) + ' mm', bx, by - 9, { size: 12, mono: true });
        // on the plain route a phone's top bar names the page, not the object, so the picture carries its name, in three lines at most
        let cap = 0;
        if (!known && small()) {
          const wide = t => S.textWidth(t, { size: 12 }), room = w - 28 - (st.mode === 'xray' ? wide('transmission') + 8 : 0), rows = [''];
          for (const word of def.title.split(' ')) { const t = (rows[rows.length - 1] + ' ' + word).trim(); if (!rows[rows.length - 1] || rows.length === 3 || wide(t) <= room) rows[rows.length - 1] = t; else rows.push(word); }
          for (let t of rows) { if (wide(t) > room) { while (t.length > 1 && wide(t + '…') > room) t = t.slice(0, -1); t = t.trim() + '…'; } T(t, 14, 8 + f + cap, { size: 12, color: dim }); cap += f + 3; }
        }
        const m = mark && document.activeElement === ov ? toBuf(mark) : null;
        if (st.mode !== 'slice') {
          if (!lastV) return;
          const L = 24, ox = w - L - f - 8, oy = hgt - L - f - 4, cols = [BL.css('--ss2'), BL.css('--ss3'), BL.css('--ss1')];
          for (let a = 0; a < 3; a++) {
            const ex = UNIT[a][0] * lastV.u[0] + UNIT[a][1] * lastV.u[1] + UNIT[a][2] * lastV.u[2], ey = UNIT[a][0] * lastV.v[0] + UNIT[a][1] * lastV.v[1] + UNIT[a][2] * lastV.v[2];
            c.strokeStyle = cols[a]; c.lineWidth = 1.8; c.beginPath(); c.moveTo(ox, oy); c.lineTo(ox + ex * L, oy - ey * L); c.stroke();
            if (Math.hypot(ex, ey) > 0.2) T(AXN[a], ox + ex * (L + f * 0.75), oy - ey * (L + f * 0.75) + f / 3, { size: 12, align: 'center', color: ink });
          }
          c.lineWidth = 1;
          if (st.mode === 'xray') {            // transmission scale: the grey that each transmission is drawn with
            const bx2 = w - 26, by0 = small() ? f + 18 : 16, bh = Math.max(64, Math.min(96, hgt * 0.4)), lo2 = st.level - st.window / 2, hi2 = st.level + st.window / 2;
            for (let q = 0; q < 48; q++) {
              const Tq = hi2 - (hi2 - lo2) * q / 47, v = Math.max(0, Math.min(1, (Tq - lo2) / Math.max(1e-6, st.window))), g = st.invert ? v : 1 - v;
              c.fillStyle = 'rgb(' + Math.round(6 + 236 * g) + ',' + Math.round(9 + 238 * g) + ',' + Math.round(14 + 238 * g) + ')'; c.fillRect(bx2, by0 + bh * q / 48, 10, bh / 48 + 1);
            }
            c.strokeStyle = dim; c.strokeRect(bx2 + 0.5, by0 + 0.5, 10, bh);
            T(fmt.fix(Math.min(1, hi2), 2), bx2 - 6, by0 + f * 0.8, { size: 12, align: 'right', mono: true });
            T(fmt.fix(Math.max(0, lo2), 2), bx2 - 6, by0 + bh, { size: 12, align: 'right', mono: true });
            T('transmission', bx2 + 10, small() ? 8 + f : by0 + bh + f + 4, { size: 12, align: 'right', color: dim });
            if (st.pin) cross(c, (st.pin.i + 0.5) * k, (st.pin.j + 0.5) * k, 7, pick);
          }
          if (m) cross(c, m[0] * k, m[1] * k, 0, ink);
          return;
        }
        if (!sliceR) return;
        const P = sliceP, toX = X => (X - (P.cx - W * P.s / 2)) / P.s * k, toY = Y => ((P.cy + H * P.s / 2) - Y) / P.s * k;
        const an = AXN[P.eh.findIndex(v => v !== 0)], vn = AXN[P.ev.findIndex(v => v !== 0)], sg = v => (v.some(x => x < 0) ? '−' : '');
        T(sg(P.eh) + an + ' →', w - 12, hgt - 12, { size: 12, align: 'right', color: dim }); T('↑ ' + sg(P.ev) + vn, 12, 8 + f + cap + (cap ? 4 : 0), { size: 12, color: dim });
        const ex = sliceR.extent;
        if (ex) {                           // overall dimensions of what the plane cuts
          const x0 = toX(ex[0]), x1 = toX(ex[1]), y0 = toY(ex[3]), y1 = toY(ex[2]), yy = Math.min(hgt - 2.8 * f, y1 + 16), xx = Math.max(f + 18, x0 - 16);
          c.strokeStyle = dim; c.beginPath();
          c.moveTo(x0, yy - 4); c.lineTo(x0, yy + 4); c.moveTo(x0, yy); c.lineTo(x1, yy); c.moveTo(x1, yy - 4); c.lineTo(x1, yy + 4);
          c.moveTo(xx - 4, y0); c.lineTo(xx + 4, y0); c.moveTo(xx, y0); c.lineTo(xx, y1); c.moveTo(xx - 4, y1); c.lineTo(xx + 4, y1); c.stroke();
          T(len(ex[1] - ex[0]), (x0 + x1) / 2, yy + f + 3, { size: 12, align: 'center', mono: true });
          c.save(); c.translate(xx - 7, (y0 + y1) / 2); c.rotate(-Math.PI / 2); T(len(ex[3] - ex[2]), 0, 0, { size: 12, align: 'center', mono: true }); c.restore();
        }
        // a measured line with its length: beside its right end when it runs across, above its top end when it runs up
        const dimLine = (a, b, label, free) => {
          const x0 = toX(a[0]), y0 = toY(a[1]), x1 = toX(b[0]), y1 = toY(b[1]), up = Math.abs(y1 - y0) > Math.abs(x1 - x0), tw = S.textWidth(label, { size: 12, mono: true });
          lined(c, pick, 1.5, () => { c.moveTo(x0, y0); c.lineTo(x1, y1); });
          c.fillStyle = pick; c.beginPath(); c.arc(x0, y0, 3, 0, 6.2832); c.arc(x1, y1, 3, 0, 6.2832); c.fill();
          let tx, ty;
          if (free) { tx = (x0 + x1) / 2 + (up ? 10 : -tw / 2); ty = (y0 + y1) / 2 + (up ? f / 3 : -10); }
          else if (up) { tx = (x0 + x1) / 2 - tw / 2; ty = Math.min(y0, y1) - 9; } else { tx = Math.max(x0, x1) + 9; ty = (y0 + y1) / 2 + f / 3; if (tx + tw > w - 6) { tx = w - 6 - tw; ty = (y0 + y1) / 2 - 10; } }
          T(label, Math.max(6, Math.min(w - 6 - tw, tx)), Math.max(f + 2, Math.min(hgt - 6, ty)), { size: 12, mono: true });
        };
        if (st.chords) { if (st.chords.h) dimLine(st.chords.h[0], st.chords.h[1], len(st.chords.h[2])); if (st.chords.v) dimLine(st.chords.v[0], st.chords.v[1], len(st.chords.v[2])); }
        if (st.ruler) dimLine(st.ruler[0], st.ruler[1], len(Math.hypot(st.ruler[1][0] - st.ruler[0][0], st.ruler[1][1] - st.ruler[0][1])), true);
        if (m) cross(c, m[0] * k, m[1] * k, 0, ink);
      }
      // the picture turns and zooms by its own keys (the keydown below): the kit makes it a group whose name carries them, and its
      // state sentence says the view
      const KEYS_SAY = { turn: 'Drag or use the arrow keys to turn, plus and minus to zoom. Shift and the arrow keys move a marker, and Enter reads what is under it.',
        move: 'Use the arrow keys to move the slice, plus and minus to zoom. Shift and the arrow keys move a marker, and Enter measures what is under it.' };
      const MODE_SAY = { solid: 'Solid view', xray: 'X-ray view', layers: 'Layers view', slice: 'Slice view' };
      const turnSay = () => (st.mode === 'slice' ? 'Slice across ' + st.slice.axis + ', middle of the picture at ' + placeSay([sliceP.cx, sliceP.cy]) + '.' : 'Turned to ' + Math.round(st.yaw) + ' degrees, tilted ' + Math.round(st.pitch) + '.');
      const zoomSay = () => 'Zoom ' + Math.round(100 * (st.mode === 'slice' ? st.slice.zoom : st.zoom)) + ' per cent.';
      const viewSay = () => { const p = selPart(); return def.title + '. ' + (p ? p.name + ' selected. ' : '') + (MODE_SAY[st.mode] || 'View') + (st.mode === 'slice' ? ', at ' + Math.round(100 * st.slice.zoom) + ' per cent.'
        : ', turned to ' + Math.round(st.yaw) + ' degrees and tilted ' + Math.round(st.pitch) + ' degrees, at ' + Math.round(100 * st.zoom) + ' per cent.'); };
      kit = ux.stage(ov, { zoom: false, pan: false, pad: 0, aspect: 0.68, maxH: Infinity, draw: drawStage, keys: KEYS_SAY.turn, describe: viewSay });      // no height of its own: the stage budget caps it
      ov.style.touchAction = 'none';       // a finger turns the picture; the page scrolls beside it
      const nameStage = () => { const t = def.title + '. ' + (st.mode === 'slice' ? KEYS_SAY.move : KEYS_SAY.turn); if (ov.getAttribute('aria-label') !== t) ov.setAttribute('aria-label', t); };
      if (ux.keys && ux.keys.describe) {
        const where = 'Geometry viewer picture';
        ux.keys.describe({ id: 'geom-turn', keys: ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'], label: 'Turn the object; in the Slice view, move the slice', where: where });
        ux.keys.describe({ id: 'geom-zoom', keys: ['+', '-', '0'], label: 'Zoom in, zoom out, reset the view', where: where });
        ux.keys.describe({ id: 'geom-mark', keys: ['Shift+ArrowLeft', 'Shift+ArrowRight', 'Shift+ArrowUp', 'Shift+ArrowDown'], label: 'Move a marker over the picture', where: where });
        ux.keys.describe({ id: 'geom-read-key', keys: ['Enter', 'Space'], label: 'Read the part or the ray under the marker; with the Ruler, set one end', where: where });
        ux.keys.describe({ id: 'geom-esc', keys: ['Escape'], label: 'Put away the marker, or a ruler with one end set', where: where });
      }

      // ----- what the page says about the state: the tiles, the parts list, the tools and controls. Everything is updated in place,
      // so the focus stays where it is
      const layersSay = k => (k === 1 ? 'layer 0' : 'layers 0 to ' + (k - 1));
      const cutText = () => (st.cut.axis === 'off' ? 'no cut' : st.cut.axis + ' = ' + fmt.fix(clip().pos, 2) + ' cm');
      function missionPeel() {
        if (st.mode !== 'layers' || C.maxLayer < 1 || st.peel < C.maxLayer) return;
        const sel = selPart(), core = !!sel && sel.layer === C.maxLayer;
        S2.done('geom-peel', { stars: S2.stars([true, core, core && seenModes.has('xray')]), value: st.peel, unit: 'layers peeled' });
      }
      function drawInfo() {
        const b = C.box, e = [b[3] - b[0], b[4] - b[1], b[5] - b[2]].map(v => fmt.sig(v, 3)).join('×\u200b');
        setTile(tSize, e, '', 'along x, y and z');
        const v = vis(), shown = v.filter(Boolean).length, n = C.parts.filter(p => p.layer < st.peel).length, off = Object.keys(st.hidden).filter(k => st.hidden[k]).length;
        const gone = (n ? n + ' peeled' : '') + (n && off ? ', ' : '') + (off ? off + ' switched off' : '');
        setTile(tParts, shown + ' of ' + C.parts.length, '', gone || 'none hidden');
        peelNote.textContent = gone || 'All ' + C.parts.length + ' parts shown';
        if (st.mode === 'solid') { setTile(tA, cutText(), '', st.cut.axis === 'off' ? 'Choose an axis to cut across' : 'the side with ' + (st.cut.flip ? 'smaller ' : 'larger ') + st.cut.axis + ' is kept'); setTile(tB, fmt.fix(st.yaw, 0) + ' / ' + fmt.fix(st.pitch, 0), '°', 'turn about z / tilt'); }
        else if (st.mode === 'xray') { setTile(tA, st.E >= 1 ? fmt.sig(st.E, 3) : fmt.sig(st.E * 1000, 3), st.E >= 1 ? 'MeV' : 'keV', 'parallel beam, primary only'); setTile(tB, fmt.fix(Math.max(0, st.level - st.window / 2), 2) + ' to ' + fmt.fix(Math.min(1, st.level + st.window / 2), 2), '', st.auto ? 'auto window' : 'set by hand'); }
        else if (st.mode === 'layers') { setTile(tA, n ? layersSay(st.peel) : 'none', '', 'of ' + (C.maxLayer + 1) + ' layers'); setTile(tB, fmt.fix(100 * st.explode, 0), '%', 'spacing of the parts'); }
        else { setTile(tA, sliceP ? AXN[sliceP.axis] + ' = ' + fmt.fix(sliceP.pos, 3) : '–', 'cm', st.slice.rot ? 'turned 90°' : 'where the object is cut'); setTile(tB, fmt.fix(st.slice.zoom, 2), '×', touch() ? 'pinch the picture' : 'Ctrl and the wheel'); }
      }
      const rows = [];
      function buildParts() {
        let layer = -1;
        for (const p of C.parts.slice().sort((a, b) => a.layer - b.layer || a.i - b.i)) {
          if (p.layer !== layer) { layer = p.layer; partsBox.appendChild(h('div', { class: 'geom-layer-h', text: 'Layer ' + layer + (layer === 0 ? ' · outermost' : '') })); }
          const cb = h('input', { type: 'checkbox', class: 'ui-check', id: 'geom-vis-' + p.id, 'aria-label': 'Show ' + p.name });
          cb.addEventListener('change', () => { st.hidden[p.id] = !cb.checked; refresh(); pinRay(); });
          const sw = h('span', { class: 'swatch', 'aria-hidden': 'true' });
          const btn = h('button', { type: 'button', id: 'geom-part-' + p.id, 'aria-pressed': 'false', text: p.name, on: { click: () => select(p.id) } });
          const row = h('div', { class: 'geom-part', 'data-layer': String(p.layer) }, h('label', { class: 'geom-vis' }, cb), sw, h('div', { class: 'geom-nm' }, btn, h('small', { text: p.M.name })));
          rows.push({ p: p, cb: cb, sw: sw, btn: btn, row: row }); partsBox.appendChild(row);
        }
      }
      function drawParts() {
        for (const r of rows) {
          const p = r.p, on = !st.hidden[p.id] && p.layer >= st.peel, sel = st.sel === p.id, col = swatchOf(p, st.mode === 'slice');
          r.cb.checked = !st.hidden[p.id]; r.cb.disabled = p.layer < st.peel;
          r.row.classList.toggle('off', !on); r.btn.setAttribute('aria-pressed', String(sel));
          if (sel) r.row.setAttribute('aria-current', 'true'); else r.row.removeAttribute('aria-current');
          if (r.col !== col) { r.col = col; r.sw.style.background = col; }
        }
      }
      function drawState() {
        drawParts(); drawInfo(); missionPeel();
        if (tools.axis) { tools.axis.set(st.cut.axis, false); tools.flip.setPressed(st.cut.flip); }
        if (tools.energy) tools.energy.set(E_PRESETS.some(e => Math.abs(e[0] - st.E) < 1e-9) ? st.E : null, false);
        if (tools.peel) { tools.peel.setAttribute('aria-disabled', String(st.peel >= C.maxLayer)); tools.unpeel.setAttribute('aria-disabled', String(st.peel <= 0)); tools.explode.setPressed(st.explode > 0.01); }
        if (tools.slice) { tools.slice.set(st.slice.axis, false); tools.tool.set(st.slice.tool, false); tools.rot.setPressed(!!st.slice.rot); }
        if (wl.sync) wl.sync();
        measured();
        turnS.set(Math.round(st.yaw), false); tiltS.set(Math.round(st.pitch), false);
        tell('');
      }
      const volCache = {};
      function drawSelected() {
        BL.clear(selBox);
        const p = st.sel && C.byId[st.sel];
        if (!p) { selBox.appendChild(h('p', { class: 'small dim', id: 'geom-sel-empty', text: 'Click a part in the picture or in the list to read what it is, what it is made of and why it is there.' })); return; }
        const m = mu(p.mat, st.E, p.rho);
        if (volCache[p.id] === undefined) volCache[p.id] = volume(C, p.id, 110);
        selBox.appendChild(h('div', { class: 'row' }, h('div', { class: 'grow' }, h('div', { class: 'legend', text: 'Layer ' + p.layer }), h('h4', { id: 'geom-sel-name', text: p.name })), ux.badge(p.M.name, p.M.exact ? '' : 'warn')));
        selBox.appendChild(h('p', { class: 'prose', id: 'geom-sel-desc', text: p.desc }));
        const hv = m ? Math.LN2 / m : NaN;
        selBox.appendChild(ux.tiles([
          ux.tile({ id: 'geom-sel-rho', label: 'Density', value: p.rho >= 0.01 ? fmt.sig(p.rho, 3) : fmt.sig(p.rho * 1000, 3), unit: p.rho >= 0.01 ? 'g/cm³' : 'mg/cm³' }),
          ux.tile({ id: 'geom-sel-vol', label: 'Volume as drawn', value: fmt.sig(volCache[p.id], 3), unit: 'cm³' }),
          ux.tile({ id: 'geom-sel-mu', label: 'μ at ' + fmt.energy(st.E), value: m ? fmt.sig(m, 3) : '0', unit: 'cm⁻¹' }),
          ux.tile({ id: 'geom-sel-hvl', label: 'Half-value layer', value: isFinite(hv) ? (hv >= 100 ? fmt.sig(hv / 100, 3) : fmt.sig(hv, 3)) : '–', unit: isFinite(hv) && hv >= 100 ? 'm' : 'cm' })], { dense: true }));
        if (!p.M.exact) selBox.appendChild(h('p', { class: 'small dim', text: p.M.name + ' is not in the engine’s tables: its attenuation uses the coefficient per gram of ' + inText(BL.B.MATS[BL.ID[p.M.mu]].name) + ', at ' + fmt.sig(p.rho, 3) + ' g/cm³ (a typical density).' }));
      }
      function select(pid) { st.sel = st.sel === pid ? null : pid; st.chords = null; measured(); drawParts(); drawSelected(); tell(''); paint(); missionPeel(); }
      function standIns() {
        const seen = {}, v = vis();
        C.parts.forEach((p, i) => { if (v[i] && !p.M.exact && p.M.mu) seen[p.M.name + ' as ' + inText(BL.B.MATS[BL.ID[p.M.mu]].name) + ' per gram at ' + fmt.sig(p.rho, 3) + ' g/cm³'] = 1; });
        return Object.keys(seen);
      }
      function setEnergy(v) { st.E = v; drawSelected(); pinRay(); refresh(); }
      function setPeel(n) { if (n < 0 || n > C.maxLayer) return false; st.peel = n; refresh(); return true; }
      // the toolbar's Peel and Restore say what they did (the slider says its own value)
      function peelBy(d) {
        const layer = d > 0 ? st.peel : st.peel - 1;
        if (setPeel(st.peel + d)) saySoon(() => 'Layer ' + layer + (d > 0 ? ' removed, ' : ' put back, ') + vis().filter(Boolean).length + ' of ' + C.parts.length + ' parts shown.');
      }
      function setAxis(a) { st.slice.axis = a; newSlice(); refresh(); }
      function setTool(t) { st.slice.tool = t; dropRule(); if (tools.tool) tools.tool.set(t, false); if (wl.sync) wl.sync(); paintHint(); paintTool(); kit.redraw(); }
      function setRot(on) { st.slice.rot = on ? 1 : 0; newSlice(); refresh(); }

      // ----- the controls and the result panel of the current view, built when the view changes; wl.sync puts the state into them
      function drawControls() {
        BL.clear(controls); BL.clear(rayBox); BL.clear(sliceBox);
        const w = wl = {}, onPhone = [];      // onPhone: what a phone's toolbar holds only out of sight, so its dock holds it too
        const extra = c => { onPhone.push(c); controls.appendChild(free(c)); return c; };
        w.fold = () => { for (const c of onPhone) c.hidden = !small(); };
        angle.hidden = st.mode === 'slice';
        if (st.mode === 'solid') {
          const out = h('p', { class: 'small', id: 'geom-cut-text' }), pos = free(ux.slider({ id: 'geom-cut-pos', label: 'Position of the cut plane', min: 0, max: 100, step: 0.5, value: 100 * st.cut.f, format: v => fmt.fix(v, 1), unit: '%', onChange: v => { st.cut.f = v / 100; refresh(); } }));
          const ax = extra(ux.seg({ id: 'geom-dock-cut', label: 'Cut across', size: 'small', items: [['off', 'No cut'], ['x', 'x'], ['y', 'y'], ['z', 'z']], value: st.cut.axis, onChange: a => { st.cut.axis = a; refresh(); } }));
          const fl = extra(ux.toggle({ id: 'geom-dock-flip', label: 'Keep the other side', value: st.cut.flip, onChange: on => { st.cut.flip = on; refresh(); } }));
          controls.appendChild(pos); controls.appendChild(out);
          controls.appendChild(h('p', { class: 'ui-hint', text: 'Everything on one side of the plane is removed. Cut faces are hatched; gas-filled spaces are left empty so that you can see into them. Choose the axis to cut across, and click a part to select it.' }));
          w.sync = () => { out.textContent = cutText(); pos.setDisabled(st.cut.axis === 'off'); ax.set(st.cut.axis, false); fl.set(st.cut.flip, false); };
        } else if (st.mode === 'xray') {
          w.se = free(ux.slider({ id: 'geom-energy', label: 'Photon energy', min: E_MIN, max: E_MAX, log: true, value: st.E, unit: 'MeV', format: v => fmt.sig(v, 3), onChange: v => setEnergy(v) }));
          w.sl = free(ux.slider({ id: 'geom-level', label: 'Level (transmission at mid grey)', min: 0, max: 1, step: 0.005, value: st.level, decimals: 3, onChange: v => { st.level = v; st.auto = false; if (w.cb) w.cb.set(false, false); paint(); drawInfo(); } }));
          w.sw = free(ux.slider({ id: 'geom-window', label: 'Window (range of transmission)', min: 0.005, max: 1, step: 0.005, value: st.window, decimals: 3, onChange: v => { st.window = v; st.auto = false; if (w.cb) w.cb.set(false, false); paint(); drawInfo(); } }));
          w.cb = free(ux.toggle({ id: 'geom-autowin', label: 'Auto window', value: st.auto, onChange: on => { st.auto = on; if (on) { autoWin(); paint(); } drawInfo(); } }));
          const inv = free(ux.toggle({ id: 'geom-invert', label: 'Dense parts dark', value: st.invert, onChange: on => { st.invert = on; paint(); } }));
          const setWL = (l, wd) => { st.auto = false; w.cb.set(false, false); st.level = l; st.window = wd; w.sl.set(l, false); w.sw.set(wd, false); paint(); drawInfo(); };
          for (const x of [w.se, w.sl, w.sw, w.cb, inv]) controls.appendChild(x);
          controls.appendChild(h('div', { class: 'row' }, ux.button({ id: 'geom-auto', label: 'Fit window now', size: 'small', onClick: () => { autoWin(); paint(); drawInfo(); } }), ux.button({ id: 'geom-full', label: 'Full range', size: 'small', onClick: () => setWL(0.5, 1) })));
          const note = h('p', { class: 'ui-hint', id: 'geom-standins' });
          controls.appendChild(note);
          rayBox.appendChild(ux.panel('Along one ray', [rayPred.el, h('div', { id: 'geom-ray' })], { id: 'geom-ray-panel', span: 'all' }));
          w.sync = () => {
            const si = standIns(), t = (si.length ? 'Stand-ins in this picture: ' + si.join('; ') + '. ' : 'Every material in this picture is in the engine’s NIST tables. ') + 'With auto window on, the grey range is stretched to the object (1st to 99th percentile of transmission) every time the picture is drawn; switch it off and fix the window to see how contrast is lost as the energy rises. Click the picture to list what one ray passes through.';
            if (note.textContent !== t) note.textContent = t;
            if (w.se.value !== st.E) w.se.set(st.E, false);
          };
          pinRay();
        } else if (st.mode === 'layers') {
          w.sp = free(ux.slider({ id: 'geom-peel', label: 'Peel: remove layers from the outside in', min: 0, max: C.maxLayer, step: 1, value: st.peel, decimals: 0, onChange: v => setPeel(v) }));
          w.sx = free(ux.slider({ id: 'geom-explode', label: 'Explode along the ' + AXN[C.ax] + ' axis', min: 0, max: 100, step: 1, value: 100 * st.explode, format: v => fmt.fix(v, 0), unit: '%', onChange: v => { st.explode = v / 100; refresh(); } }));
          controls.appendChild(w.sp); controls.appendChild(w.sx);
          controls.appendChild(h('p', { class: 'ui-hint', text: 'Each part has a layer number: 0 is the outermost. Peeling hides every layer below the number you set, in all four views. The switches in the parts list hide single parts.' }));
          w.sync = () => { if (w.sp.value !== st.peel) w.sp.set(st.peel, false); if (w.sx.value !== Math.round(100 * st.explode)) w.sx.set(100 * st.explode, false); };
        } else {
          const posOut = h('p', { class: 'small', id: 'geom-slice-text' });
          const ax = extra(ux.seg({ id: 'geom-dock-axis', label: 'Slice across', size: 'small', items: [['x', 'x'], ['y', 'y'], ['z', 'z']], value: st.slice.axis, onChange: setAxis }));
          const tl = extra(ux.seg({ id: 'geom-dock-tool', label: 'What a tap or a drag does', size: 'small', items: [['select', 'Measure'], ['ruler', 'Ruler'], ['pan', 'Move']], value: st.slice.tool, onChange: setTool }));
          const rt = extra(ux.toggle({ id: 'geom-dock-rot', label: 'Turn the slice by 90°', value: !!st.slice.rot, onChange: setRot }));
          controls.appendChild(free(ux.slider({ id: 'geom-slice-pos', label: 'Position of the plane', min: 0, max: 100, step: 0.25, value: 100 * st.slice.f, format: v => fmt.fix(v, 1), unit: '%', onChange: v => { st.slice.f = v / 100; st.chords = null; refresh(); } })));
          controls.appendChild(posOut);
          controls.appendChild(h('p', { class: 'ui-hint', text: 'Choose the axis to slice across. With Measure, click a part to read it across and along. With Ruler, drag or click two points to rule any distance. With Move, drag to shift the picture.' }));
          w.sync = () => { posOut.textContent = st.slice.axis + ' = ' + fmt.fix(slicePos(), 3) + ' cm'; ax.set(st.slice.axis, false); tl.set(st.slice.tool, false); rt.set(!!st.slice.rot, false); };
          const can = !!(BL.addScene && BL.views.bench), body = [h('div', { class: 'geom-keys', id: 'geom-keys' }), h('p', { class: 'small', id: 'geom-measure', text: MEASURE })];
          if (can) body.push(h('div', { class: 'row' }, ux.button({ id: 'geom-send', label: 'Send this slice to the bench', icon: 'arrow-right', kind: 'primary', size: 'small', onClick: () => sendToBench() }), h('div', { class: 'small dim grow', text: 'Turns the slice into a Monte Carlo experiment in ' + ((def.bench && def.bench.fill) || 'water') + ', with the beam entering from the left of the picture.' })));
          sliceBox.appendChild(ux.panel('Slice: dimensions and the bench', body, { id: 'geom-slice-panel', span: 'all' }));
          keysAt = null; measured();
        }
        w.fold();
      }
      let keysAt = null;
      function drawKeys() {                 // the materials in the slice
        const el = BL.$('geom-keys');
        if (!el || !sliceR) return;
        const got = {};
        for (let k = 0; k < sliceR.ids.length; k += 7) if (sliceR.ids[k] >= 0) got[C.parts[sliceR.ids[k]].mat] = 1;
        const now = Object.keys(got).join(' ');
        if (now === keysAt) return;
        keysAt = now; BL.clear(el);
        for (const key of Object.keys(got)) { const sw = h('span', { class: 'swatch' }); sw.style.background = 'rgb(' + MAT[key].col.join(',') + ')'; el.appendChild(h('span', null, sw, MAT[key].name)); }
      }
      // the pinned ray stays the same line through the object when the framing changes: a point of it is kept, and its place in
      // the picture is worked out again
      function placePin() {
        const p = st.pin; if (!p || !p.o) return;
        const V = lastV, d = [0, 1, 2].map(a => p.o[a] - V.c[a]), dot = u => d[0] * u[0] + d[1] * u[1] + d[2] * u[2];
        p.i = dot(V.u) / V.s + W / 2 - 0.5; p.j = H / 2 - 0.5 - dot(V.v) / V.s;
      }
      function dropPin() { if (st.pin) { st.pin = null; pinRay(); } }
      function pinRay(chosen) {           // chosen: by the trainee just now, so a locked prediction is judged on it
        const el = BL.$('geom-ray');
        if (!el) return;
        BL.clear(el);
        if (!st.pin || !lastV) { el.appendChild(h('p', { class: 'small dim', text: 'Click the picture to list what one ray passes through, with its path length, attenuation coefficient and μt in each part.' })); return; }
        const V = lastV, X = (st.pin.i + 0.5 - W / 2) * V.s, Y = (H / 2 - st.pin.j - 0.5) * V.s;
        const o = [0, 1, 2].map(a => V.c[a] + V.u[a] * X + V.v[a] * Y - V.w[a] * V.D), r = pathIntegral(C, o, V.w, st.E, vis());
        st.pin.o = o; st.pin.text = r.segments.length ? 'This ray: transmission ' + fmt.sig(r.T, 3) + ', μt ' + fmt.sig(r.tau, 3) : 'This ray misses the object';
        const lines = r.segments.map(s => ({ name: s.name, mat: MAT[s.mat].name, path: fmt.fix(s.length * 10, 2), mu: fmt.sig(s.mu, 3), tau: fmt.sig(s.tau, 3) }));
        el.appendChild(ux.table({ id: 'geom-ray-table', columns: [{ key: 'name', label: 'Along the ray' }, { key: 'mat', label: 'Material' }, { key: 'path', label: 'Path (mm)', num: true }, { key: 'mu', label: 'μ (cm⁻¹)', num: true }, { key: 'tau', label: 'μt', num: true }], rows: lines, empty: 'This ray misses the object.' }));
        if (chosen && rayPred.locked()) rayPred.reveal(100 * r.T);
        if (r.segments.length) {
          seen.lo = Math.min(seen.lo, r.T); if (r.T > 0.9) seen.hi = true;
          if (seen.lo < 0.5) S2.done('geom-rays', { stars: S2.stars([true, seen.lo < 0.05, seen.lo < 0.05 && seen.hi]), value: 100 * seen.lo, unit: '% transmission', note: 'lowest transmission so far' });
        }
        el.appendChild(h('p', { class: 'small', text: 'Sum of μt = ' + fmt.sig(r.tau, 3) + ', so the transmission is exp(−' + fmt.sig(r.tau, 3) + ') = ' + fmt.sig(r.T, 3) + ' at ' + fmt.energy(st.E) + '.' }));
        tell('');
      }
      function paintTool() { box.setAttribute('data-tool', st.mode === 'xray' || (st.mode === 'slice' && st.slice.tool !== 'pan') ? 'point' : 'turn'); }
      function setMode(m) { st.mode = m; seenModes.add(m); state.mode = m; st.pin = null; dropRule(); save(); viewSeg.set(m, false); buildView(); refresh(); }
      function buildView() { more.textContent = st.mode === 'xray' ? 'See the ray' : 'Read about it'; drawTools(); drawTiles(); drawControls(); paintHint(); paintTool(); nameStage(); }
      function newSlice() { st.slice.panH = st.slice.panV = 0; st.chords = null; st.ruler = null; rule = null; measured(); }
      function orient(yaw, pitch, axis) {
        if (st.mode === 'slice') { st.slice.axis = axis; st.slice.rot = 0; newSlice(); } else { st.yaw = yaw; st.pitch = pitch; dropPin(); }
        refresh(); saySoon(turnSay);
      }
      function zoomBy(f) { if (st.mode === 'slice') st.slice.zoom = Math.max(0.4, Math.min(60, st.slice.zoom * f)); else st.zoom = Math.max(0.3, Math.min(60, st.zoom * f)); refresh(true); }
      function resetView() { st.yaw = YAW; st.pitch = PITCH; st.zoom = 1; st.slice.zoom = 1; st.slice.rot = 0; dropPin(); newSlice(); refresh(); saySoon(() => turnSay() + ' ' + zoomSay()); }
      function sendToBench() {
        const scene = sliceScene(C, sliceP, vis(), def.bench || {});
        BL.addScene(scene);
        S2.done('geom-bench', { stars: S2.stars([true, !!(st.chords || st.ruler), !!(st.chords || st.ruler) && Object.keys(st.hidden).every(k => !st.hidden[k]) && st.peel === 0]), value: C.parts.length, unit: 'parts', note: def.title });
        BL.go('bench-' + scene.id);
      }

      // ----- pointer and keyboard. A place in the picture is [column, row] of the pixel buffer. rule: the first end of a ruler that
      // is being set by two clicks; mark: the marker the keys move, as fractions of the picture
      let drag = null, rule = null, mark = null, sayT = 0;
      // said once the keys or presses have come to rest, so that a held key is not a stream of words
      function saySoon(words) { clearTimeout(sayT); sayT = setTimeout(() => { const t = alive ? words() : ''; if (t) ux.announce(t); }, 450); }
      const at2 = ev => { const r = ov.getBoundingClientRect(); return [(ev.clientX - r.left) / (r.width || 1) * W, (ev.clientY - r.top) / (r.height || 1) * H]; };
      const toBuf = m => [Math.min(W - 1, m[0] * W), Math.min(H - 1, m[1] * H)];
      // where the marker first stands: on the part nearest the middle of the picture (the middle itself may be beside the object)
      function firstMark() {
        const ids = st.mode === 'slice' ? sliceR && sliceR.ids : B && B.pid;
        let best = Infinity, x = W / 2, y = H / 2;
        if (ids) for (let j = 1; j < H; j += 3) for (let i = 1; i < W; i += 3) { const d = (i - W / 2) * (i - W / 2) + (j - H / 2) * (j - H / 2); if (d < best && ids[j * W + i] >= 0) { best = d; x = i; y = j; } }
        return [x / W, y / H];
      }
      const inPlane = p => [sliceP.cx + (p[0] - W / 2) * sliceP.s, sliceP.cy + (H / 2 - p[1]) * sliceP.s];
      // a place in the slice by the object's own axes, the one across the picture first
      const placeSay = xy => { const q = planePoint(sliceP, xy[0], xy[1]); return [sliceP.eh, sliceP.ev].map(e => { const a = e.findIndex(v => v !== 0); return AXN[a] + ' ' + fmt.fix(q[a] * 10, 1) + ' mm'; }).join(', '); };
      // the sentence of the slice panel belongs to the lines on the picture: with none there it says how to measure
      function measured() {
        const note = BL.$('geom-measure'), t = rule ? 'One end of the ruler is set. Choose the other end.' : st.ruler ? ruled() : st.chords ? st.chords.said : MEASURE;
        if (note && note.textContent !== t) note.textContent = t;
      }
      const ruled = () => 'Ruler: ' + len(Math.hypot(st.ruler[1][0] - st.ruler[0][0], st.ruler[1][1] - st.ruler[0][1])) + '.';
      function dropRule() { if (rule) st.ruler = null; rule = null; measured(); }
      function hover(p) {
        const i = Math.floor(p[0]), j = Math.floor(p[1]);
        if (i < 0 || j < 0 || i >= W || j >= H) { tell(''); return; }
        if (st.mode === 'slice') {
          if (!sliceR) return;
          const q = sliceR.ids[j * W + i], xy = inPlane(p);
          if (rule) { st.ruler = [rule, xy]; kit.redraw(); tell(ruled()); return; }
          tell((q >= 0 ? C.parts[q].name + ', ' + inText(C.parts[q].M.name) + ' · ' : '') + placeSay(xy));
        } else if (st.mode === 'xray') { const t = B.tau[j * W + i]; tell('transmission ' + fmt.sig(Math.exp(-t), 3) + ' · μt ' + fmt.sig(t, 3)); }
        else { const q = B.pid[j * W + i]; tell(q >= 0 ? C.parts[q].name + ', ' + inText(C.parts[q].M.name) : ''); }
      }
      // reads what is at p, and returns it as a sentence (said when the reading was asked for by a key)
      function click(p) {
        const i = Math.floor(p[0]), j = Math.floor(p[1]);
        if (i < 0 || j < 0 || i >= W || j >= H) return '';
        if (st.mode === 'xray') { st.pin = { i: i, j: j }; pinRay(true); kit.redraw(); return st.pin.text + '.'; }
        if (st.mode === 'slice') {
          const q = sliceR ? sliceR.ids[j * W + i] : -1, xy = inPlane(p);
          if (st.slice.tool === 'ruler') {
            st.chords = null;
            if (!rule) { rule = xy; st.ruler = [xy, xy]; measured(); kit.redraw(); return 'One end of the ruler is set.'; }
            st.ruler = [rule, xy]; rule = null; measured(); kit.redraw(); return ruled();
          }
          if (st.slice.tool === 'pan') { st.slice.panH += xy[0] - sliceP.cx; st.slice.panV += xy[1] - sliceP.cy; mark = mark ? [0.5, 0.5] : null; refresh(); return 'Centred.'; }
          st.chords = null;
          let said = 'No part here.';
          if (q >= 0) {
            const pt = planePoint(sliceP, xy[0], xy[1]), v = vis(), a = chordAt(C, pt, sliceP.eh, v), b = chordAt(C, pt, sliceP.ev, v), L = 4 * C.fit.r + 10;
            st.chords = { h: a ? [[xy[0] + a.t0 - L, xy[1]], [xy[0] + a.t1 - L, xy[1]], a.length] : null, v: b ? [[xy[0], xy[1] + b.t0 - L], [xy[0], xy[1] + b.t1 - L], b.length] : null, said: '' };
            said = st.chords.said = C.parts[q].name + ' at this point: ' + (a ? len(a.length) : '–') + ' across and ' + (b ? len(b.length) : '–') + ' up the picture.';
            if (st.sel !== C.parts[q].id) { st.sel = C.parts[q].id; drawParts(); drawSelected(); }
          }
          measured(); tell(''); paint(); return said;
        }
        const q = B.pid[j * W + i];
        if (q >= 0) select(C.parts[q].id); else if (st.sel) select(st.sel);
        const s = selPart();
        return s ? s.name + ', ' + inText(s.M.name) + '. ' + s.desc : 'Nothing selected.';
      }
      const ptrs = {};
      let pinch = null;
      const pdist = () => { const k = Object.keys(ptrs); return k.length === 2 ? Math.hypot(ptrs[k[0]][0] - ptrs[k[1]][0], ptrs[k[0]][1] - ptrs[k[1]][1]) : 0; };
      ov.addEventListener('pointerdown', ev => { const p = at2(ev); ptrs[ev.pointerId] = p; if (Object.keys(ptrs).length === 2) { pinch = { d: pdist() || 1, z: st.mode === 'slice' ? st.slice.zoom : st.zoom }; drag = null; return; } drag = { p0: p, p: p, moved: false, yaw: st.yaw, pitch: st.pitch, panH: st.slice.panH, panV: st.slice.panV }; try { ov.setPointerCapture(ev.pointerId); } catch (e) { /* not fatal */ } });
      ov.addEventListener('pointermove', ev => {
        const p = at2(ev);
        if (ptrs[ev.pointerId]) ptrs[ev.pointerId] = p;
        if (pinch) { const d = pdist(); if (d > 0) { const z = Math.max(0.3, Math.min(60, pinch.z * d / pinch.d)); if (st.mode === 'slice') st.slice.zoom = z; else st.zoom = z; refresh(true); } return; }
        if (!drag) { hover(p); return; }
        const dx = p[0] - drag.p0[0], dy = p[1] - drag.p0[1];
        if (!drag.moved && Math.hypot(dx, dy) < 4) return;
        drag.moved = true;
        if (st.mode === 'slice') {
          if (st.slice.tool === 'pan') { st.slice.panH = drag.panH - dx * sliceP.s; st.slice.panV = drag.panV + dy * sliceP.s; st.chords = null; refresh(); }
          else { rule = null; st.ruler = [inPlane(drag.p0), inPlane(p)]; measured(); tell(ruled()); kit.redraw(); }
        } else { st.yaw = wrapDeg(drag.yaw - dx * 0.45 * 640 / W); st.pitch = Math.max(-90, Math.min(90, drag.pitch + dy * 0.45 * 640 / W)); dropPin(); refresh(true); }
      });
      const up = ev => { delete ptrs[ev.pointerId]; if (pinch) { if (Object.keys(ptrs).length < 2) pinch = null; return; } if (!drag) return; const d = drag; drag = null; if (!d.moved) { mark = null; click(at2(ev)); } };
      ov.addEventListener('pointerup', up);
      ov.addEventListener('pointercancel', ev => { delete ptrs[ev.pointerId]; pinch = null; drag = null; });
      ov.addEventListener('pointerleave', () => { if (!drag) tell(''); });
      ov.addEventListener('blur', () => { if (mark) { mark = null; tell(''); kit.redraw(); } });
      ov.addEventListener('wheel', ev => { if (!(ev.ctrlKey || ev.metaKey)) return; ev.preventDefault(); zoomBy(Math.exp(-ev.deltaY * 0.0015)); }, { passive: false });   // a plain wheel scrolls the page
      ov.addEventListener('keydown', ev => {
        if (ev.ctrlKey || ev.metaKey || ev.altKey) return;           // the browser's own keys (Ctrl and + zoom the page)
        const k = ev.key, d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[k];
        if (d && ev.shiftKey) {
          mark = mark || firstMark(); mark = [Math.max(0, Math.min(1, mark[0] + 0.01 * d[0])), Math.max(0, Math.min(1, mark[1] - 0.01 * d[1] * W / H))];
          hover(toBuf(mark)); kit.redraw();
          saySoon(() => (mark ? (say.classList.contains('is-said') ? probe.textContent : 'No part here.') : ''));
        } else if (d) {
          if (st.mode === 'slice') { st.slice.panH -= d[0] * 20 * sliceP.s; st.slice.panV -= d[1] * 20 * sliceP.s; } else { st.yaw = wrapDeg(st.yaw - d[0] * 6); st.pitch = Math.max(-90, Math.min(90, st.pitch + d[1] * 6)); dropPin(); }
          refresh(true); saySoon(turnSay);
        } else if (k === 'Enter' || k === ' ') { clearTimeout(sayT); if (!mark) mark = firstMark(); ux.announce(click(toBuf(mark))); kit.redraw(); }
        else if (k === 'Escape' && (mark || rule)) { mark = null; dropRule(); tell(''); kit.redraw(); }
        else if (k === '+' || k === '=') { zoomBy(1.25); saySoon(zoomSay); } else if (k === '-' || k === '_') { zoomBy(0.8); saySoon(zoomSay); } else if (k === '0') resetView(); else return;
        ev.preventDefault();
      });
      const offTier = ux.onTier ? ux.onTier(() => { if (wl.fold) wl.fold(); }) : null;
      buildParts(); buildView(); drawSelected(); refresh();
      if (st.pin) pinRay();
      BL.geom.view = { C: C, st: st, refresh: refresh, select: select, setMode: setMode, click: click, size: () => [W, H], slice: () => sliceR, buffers: () => B, view: () => lastV, studio: studio, finish() { while (job) tick(); kit.drawNow(); } };
      cleanup = () => { alive = false; job = null; state.busy = false; clearTimeout(sayT); if (studio) studio.destroy(); if (offTier) offTier(); dropRule(); endSlow(true); if (raf) cancelAnimationFrame(raf); raf = 0; if (kit) kit.destroy(); explode(C, 0); BL.geom.view = null; };
    },
    leave() { if (cleanup) { cleanup(); cleanup = null; } },
  };
  BL.addSection('physics', 'geom', 'Geometry viewer', 30);
  BL.addPresets('geom', [{ id: BUILTIN.id, title: BUILTIN.title }]);
})();
