/* Beamline Lab planning system: a teaching pseudo treatment planning system on one transverse slice.
 * The patient models are digital phantoms drawn from shapes (no patient data). Every physics setting of the dose
 * engines (src/mods/tps_calc.js, window.BL.tpscalc) is open to the trainee in an unlocked "administrator" panel.
 * This file is the user interface: phantoms, beams, the slice display, dose-area histograms, profiles, the
 * comparison of two calculations, the commissioning check and the plan summary. It holds no beam data.
 *
 * Geometry: x to the right, y down, in cm, origin at the top left of the slice. The slice is seen from the feet of a
 * supine patient (anterior at the top, the patient's left on the right of the picture). Gantry angles follow
 * IEC 61217: 0 degrees enters from the top, 90 from the right of the picture, 180 from below, 270 from the left.
 *
 * BL.tps (for tests and other files): phantoms, build(id, o), redOf(hu, curve), sample, probe, profile, dvh, stats,
 * isolines, resample, gamma, compare, engine(), state(), results(), current(), load(preset), calcNow(), status(),
 * beamItems() (beam models grouped by vendor and machine), loadMachineMlc(id) (published MLC values from BL.machines),
 * own.{calc, compare, gamma1D, sample, run, table} (the trainee's own depth doses, profiles and output factors against
 * the calculation for the same set-up). The page is built on BL.ui (workbench, stage kit, tiles, panels).
 */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), RAD = Math.PI / 180, TAU = 2 * Math.PI;
  const num = (v, d) => (v === '' || v === null || v === undefined || !isFinite(+v) ? d : +v);
  const MARK = 'Teaching model. Not for clinical use.';

  // ---------- CT number to relative electron density ----------
  // The typical curve: density follows the CT number up to water, and rises more slowly above it, because bone
  // absorbs more kilovoltage X-rays per electron than soft tissue does. CT numbers stop at 3071 (a 12-bit scale).
  const HU_MAX = 3071;
  const CT_TYPICAL = [[-1000, 0.001], [-740, 0.26], [0, 1], [100, 1.055], [1000, 1.55], [HU_MAX, 2.689]];
  function cleanCurve(c) {
    const p = Array.isArray(c) ? c : c && (c.points || c.pts);
    if (!Array.isArray(p)) return null;
    const q = p.filter(a => Array.isArray(a) && isFinite(+a[0]) && isFinite(+a[1]) && a[0] !== '' && a[1] !== '').map(a => [+a[0], Math.max(0, +a[1])]).sort((a, b) => a[0] - b[0]);
    return q.length >= 2 ? q : null;
  }
  const storedCurve = () => cleanCurve(BL.store.get('ctcal', null));
  const baseCurve = () => storedCurve() || CT_TYPICAL;
  function redOf(hu, pts) {
    const p = pts || CT_TYPICAL, n = p.length;
    if (hu <= p[0][0]) return p[0][1];
    for (let i = 0; i < n - 1; i++) if (hu <= p[i + 1][0]) { const d = p[i + 1][0] - p[i][0]; return d > 0 ? p[i][1] + (hu - p[i][0]) / d * (p[i + 1][1] - p[i][1]) : p[i + 1][1]; }
    return p[n - 1][1];
  }

  // ---------- phantoms ----------
  // shapes, painted in order: [kind ('e' ellipse, 'r' rectangle), centre x, centre y, half-width, half-height, CT number, structure id]
  // structs: [id, name, kind, colour on the screen]. The body structure holds everything inside its outline; any
  // other structure holds the cells where it was the last structure painted (so a lung does not include the tumour).
  // SC: the colours the structures are drawn in, on the slice, in the 3D view and beside their names. They are the drawing's own (like
  // the outlines of a contouring system), chosen to stay apart on a grey CT under a dose wash; everything else takes the stage's tokens.
  const SC = { body: '#8fa0bb', target: '#ff6b81', lung: '#62d2e8', lung2: '#5fa8ff', bone: '#e9dfc0', violet: '#b6a1ff', violet2: '#9d8cf0', metal: '#ffffff', yellow: '#ffd166', pink: '#f6a5c0', brown: '#d9a36a', green: '#7be0a0' };
  const PH = {}, PH_ORDER = [];
  function addPhantom(p) { if (!PH[p.id]) PH_ORDER.push(p.id); PH[p.id] = p; }
  addPhantom({ id: 'tank', name: 'Water tank', w: 44, h: 30, iso: [22, 14], target: 'target', body: 'water',
    about: 'A tank of water 34 cm wide and 24 cm deep with a flat surface. The target is only a drawn region: it is water.',
    structs: [['water', 'Water', 'body', SC.body], ['target', 'Target (drawn in water)', 'target', SC.target]],
    shapes: [['r', 22, 16, 17, 12, 0, 'water'], ['e', 22, 14, 2, 2, 0, 'target']] });
  addPhantom({ id: 'slab', name: 'Slab phantom, lung and bone inserts', w: 44, h: 30, iso: [15, 18], target: 'target', body: 'slab',
    about: 'Water-equivalent slabs 34 cm wide and 24 cm deep. A lung-equivalent insert (10 cm wide, 8 cm thick) sits on the left and a bone-equivalent insert (10 cm wide, 3 cm thick) on the right, both starting 3 cm below the surface.',
    structs: [['slab', 'Slab phantom', 'body', SC.body], ['lung', 'Lung insert', 'lung', SC.lung], ['bone', 'Bone insert', 'bone', SC.bone], ['target', 'Target behind the lung insert', 'target', SC.target], ['shadow', 'Region behind the bone insert', 'oar', SC.violet]],
    shapes: [['r', 22, 16, 17, 12, 0, 'slab'], ['r', 15, 11, 5, 4, -740, 'lung'], ['r', 29, 8.5, 5, 1.5, 1200, 'bone'], ['e', 15, 18, 1.5, 1.5, 0, 'target'], ['r', 29, 12, 2, 1, 0, 'shadow']] });
  addPhantom({ id: 'thorax', name: 'Thorax, tumour in lung', w: 44, h: 30, iso: [13.3, 14], target: 'gtv', body: 'body', letters: true,
    about: 'A chest 34 cm wide and 22 cm front to back: two lungs, heart and mediastinum, sternum, a vertebra with the spinal cord, and a 3 cm tumour in the middle of the right lung (the left of the picture).',
    structs: [['body', 'Body', 'body', SC.body], ['lungr', 'Right lung (less the tumour)', 'lung', SC.lung], ['lungl', 'Left lung', 'lung', SC.lung2], ['heart', 'Heart', 'oar', SC.pink], ['cord', 'Spinal cord', 'oar', SC.yellow], ['gtv', 'Tumour', 'target', SC.target]],
    shapes: [['e', 22, 15, 17, 11, 30, 'body'], ['e', 13.5, 14, 5.6, 7, -740, 'lungr'], ['e', 30.5, 14, 5.6, 7, -740, 'lungl'], ['e', 23, 13.2, 4.2, 4.6, 40, 'heart'],
      ['e', 22, 5.4, 2.2, 0.7, 500, null], ['e', 22, 21, 2.1, 1.9, 350, null], ['e', 22, 23.3, 0.75, 0.75, 30, 'cord'], ['e', 13.3, 14, 1.5, 1.5, 30, 'gtv']] });
  addPhantom({ id: 'pelvis', name: 'Pelvis, prostate', w: 44, h: 30, iso: [22, 15.2], target: 'prostate', body: 'body', letters: true, option: ['hip', 'Metal hip prosthesis on the patient’s left'],
    about: 'A pelvis 36 cm wide and 23 cm front to back: bladder, prostate, rectum, sacrum, and the two femoral heads in their sockets. One femoral head can be replaced by a metal prosthesis.',
    structs: [['body', 'Body', 'body', SC.body], ['femr', 'Right femoral head', 'bone', SC.violet], ['feml', 'Left femoral head', 'bone', SC.violet2], ['hip', 'Hip prosthesis (metal)', 'metal', SC.metal],
      ['bladder', 'Bladder', 'oar', SC.yellow], ['rectum', 'Rectum', 'oar', SC.brown], ['prostate', 'Prostate', 'target', SC.target]],
    shapes: [['e', 22, 15, 18, 11.5, 25, 'body'], ['e', 10.8, 15, 3.6, 3.4, 600, null], ['e', 33.2, 15, 3.6, 3.4, 600, null], ['e', 10.3, 15, 2.4, 2.4, 420, 'femr'], ['e', 33.7, 15, 2.4, 2.4, 420, 'feml'],
      ['e', 22, 22, 3.6, 1.7, 400, null], ['e', 22, 10.6, 3.6, 2.6, 5, 'bladder'], ['e', 22, 18.9, 1.6, 1.5, 10, 'rectum'], ['e', 22, 15.2, 2.2, 1.9, 35, 'prostate']] });
  addPhantom({ id: 'head', name: 'Head, target near an air sinus', w: 33, h: 22.5, iso: [19, 10], target: 'target', body: 'body', letters: true,
    about: 'A head 16 cm wide and 19 cm front to back: scalp, skull, brain, an air-filled frontal sinus, the brainstem and a 2.4 cm target.',
    structs: [['body', 'Head', 'body', SC.body], ['skull', 'Skull', 'bone', SC.bone], ['brain', 'Brain', 'oar', SC.green], ['sinus', 'Air sinus', 'lung', SC.lung], ['stem', 'Brainstem', 'oar', SC.yellow], ['target', 'Target', 'target', SC.target]],
    shapes: [['e', 16.5, 11.25, 7.9, 9.7, 20, 'body'], ['e', 16.5, 11.25, 7.4, 9.2, 1100, 'skull'], ['e', 16.5, 11.25, 6.7, 8.5, 35, 'brain'], ['e', 16.5, 3.95, 1.9, 1.1, -1000, 'sinus'],
      ['e', 16.5, 14, 1.3, 1.5, 35, 'stem'], ['e', 19, 10, 1.2, 1.2, 45, 'target']] });

  function shapesOf(ph, opts, edits) {
    const list = ph.shapes.map(s => (ph.id === 'pelvis' && opts && opts.hip && s[6] === 'feml' ? ['e', s[1], s[2], 2.3, 2.3, HU_MAX, 'hip'] : s.slice()));
    for (const s of list) { const e = edits && s[6] && edits[s[6]]; if (e) { s[1] += num(e.dx, 0); s[2] += num(e.dy, 0); const k = clamp(num(e.s, 1), 0.2, 4); s[3] *= k; s[4] *= k; } }
    return list;
  }
  // Materials for the Monte Carlo engine are assigned from density, as a planning system does.
  function matIds() { const I = BL.ID || {}, g = (k, d) => (I[k] === undefined ? d : I[k]); return { air: g('air', 1), lung: g('lung', 14), water: g('water', 2), bone: g('bone', 15), metal: g('iron', 9) }; }
  const MAT_NAME = r => (r < 0.05 ? 'air' : r < 0.6 ? 'lung' : r < 1.15 ? 'water' : r < 2.9 ? 'bone' : 'metal');
  /* Rasterise a phantom. o: { h (cell size, cm), opts, edits: { structure: { dx, dy, s } }, red: { structure: density
   * override }, curve: [[HU, density], ...] }. Returns the grid the dose engines take, plus the CT numbers and the
   * structure masks. */
  function build(id, o) {
    o = o || {};
    const ph = PH[id] || PH.tank, hh = o.h || 0.25, nx = Math.max(2, Math.round(ph.w / hh)), ny = Math.max(2, Math.round(ph.h / hh)), N = nx * ny;
    const curve = cleanCurve(o.curve) || baseCurve(), shapes = shapesOf(ph, o.opts, o.edits), red = o.red || {};
    const used = ph.structs.filter(s => shapes.some(q => q[6] === s[0]));
    const hu = new Int16Array(N).fill(-1000), top = new Uint8Array(N), body = new Uint8Array(N);
    for (const s of shapes) {
      const si = used.findIndex(q => q[0] === s[6]) + 1, isBody = s[6] === ph.body;
      const x0 = Math.max(0, Math.floor((s[1] - s[3]) / hh)), x1 = Math.min(nx, Math.ceil((s[1] + s[3]) / hh)), y0 = Math.max(0, Math.floor((s[2] - s[4]) / hh)), y1 = Math.min(ny, Math.ceil((s[2] + s[4]) / hh));
      for (let iy = y0; iy < y1; iy++) for (let ix = x0; ix < x1; ix++) {
        const dx = ((ix + 0.5) * hh - s[1]) / s[3], dy = ((iy + 0.5) * hh - s[2]) / s[4];
        if (s[0] === 'e' ? dx * dx + dy * dy > 1 : Math.abs(dx) > 1 || Math.abs(dy) > 1) continue;
        const i = iy * nx + ix;
        hu[i] = s[5];
        if (isBody) body[i] = 1; else if (si) top[i] = si;
      }
    }
    const rho = new Float32Array(N), mat = new Uint8Array(N), M = matIds(), bodyRed = num(red[ph.body], NaN);
    for (let i = 0; i < N; i++) rho[i] = body[i] && isFinite(bodyRed) ? Math.max(0, bodyRed) : redOf(hu[i], curve);
    const structs = used.map((s, k) => {
      const all = s[0] === ph.body, mask = o.masks === false ? null : new Uint8Array(N), ov = all ? bodyRed : num(red[s[0]], NaN);
      let n = 0;
      for (let i = 0; i < N; i++) if (all ? body[i] : top[i] === k + 1) { if (mask) mask[i] = 1; n++; if (!all && isFinite(ov)) rho[i] = Math.max(0, ov); }
      return { id: s[0], name: s[1], kind: s[2], col: s[3], mask: mask, cells: n, area: n * hh * hh, over: ov, red: NaN, index: k + 1, all: all };
    });
    for (const s of structs) { let sum = 0; if (s.mask) { for (let i = 0; i < N; i++) if (s.mask[i]) sum += rho[i]; s.red = s.cells ? sum / s.cells : NaN; } }
    for (let i = 0; i < N; i++) { const r = rho[i]; mat[i] = r < 0.05 ? M.air : r < 0.6 ? M.lung : r < 1.15 ? M.water : r < 2.9 ? M.bone : M.metal; }
    return { id: ph.id, ph: ph, nx: nx, ny: ny, h: hh, w: ph.w, hgt: ph.h, hu: hu, rho: rho, mat: mat, top: top, body: body, structs: structs, shapes: shapes, curve: curve };
  }

  // ---------- reading a dose grid ----------
  const cellAt = (G, x, y) => { const ix = Math.floor(x / G.h), iy = Math.floor(y / G.h); return ix < 0 || iy < 0 || ix >= G.nx || iy >= G.ny ? -1 : iy * G.nx + ix; };
  // Bilinear interpolation between cell centres (clamped at the edges of the grid).
  function sample(a, G, x, y) {
    const fx = clamp(x / G.h - 0.5, 0, G.nx - 1), fy = clamp(y / G.h - 0.5, 0, G.ny - 1), ix = Math.min(G.nx - 2, Math.floor(fx)), iy = Math.min(G.ny - 2, Math.floor(fy)), tx = fx - ix, ty = fy - iy, i = iy * G.nx + ix;
    return (a[i] * (1 - tx) + a[i + 1] * tx) * (1 - ty) + (a[i + G.nx] * (1 - tx) + a[i + G.nx + 1] * tx) * ty;
  }
  // What is under a point: the cell, its CT number, density, structure and the dose in that cell.
  function probe(G, dose, x, y) {
    const i = cellAt(G, x, y);
    if (i < 0) return null;
    const s = G.structs.filter(q => q.mask && q.mask[i]).pop();
    return { cell: i, hu: G.hu[i], red: G.rho[i], mat: MAT_NAME(G.rho[i]), struct: s ? s.name : '', dose: dose ? dose[i] : NaN, smooth: dose ? sample(dose, G, x, y) : NaN };
  }
  // Dose along a straight line from p0 to p1: [[distance from p0, value], ...].
  function profile(a, G, p0, p1, step) {
    const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), n = Math.max(2, Math.round(L / (step || G.h / 2)) + 1), out = [];
    for (let i = 0; i < n; i++) { const t = i / (n - 1); out.push([t * L, sample(a, G, p0[0] + t * (p1[0] - p0[0]), p0[1] + t * (p1[1] - p0[1]))]); }
    return out;
  }
  function sorted(dose, mask, k) {
    let n = 0;
    for (let i = 0; i < mask.length; i++) if (mask[i]) n++;
    const v = new Float32Array(n);
    for (let i = 0, j = 0; i < mask.length; i++) if (mask[i]) v[j++] = dose[i] * (k || 1);
    return v.sort();
  }
  // Statistics of the dose inside a mask. d(p): the dose that at least p% of the area receives; v(x): % of the area receiving at least x.
  function stats(dose, mask, k) {
    const v = sorted(dose, mask, k), n = v.length;
    let sum = 0;
    for (let i = 0; i < n; i++) sum += v[i];
    const atLeast = x => { let lo = 0, hi = n; while (lo < hi) { const m = (lo + hi) >> 1; if (v[m] < x) lo = m + 1; else hi = m; } return n ? 100 * (n - lo) / n : NaN; };
    return { n: n, min: n ? v[0] : NaN, max: n ? v[n - 1] : NaN, mean: n ? sum / n : NaN, v: atLeast,
      d(p) { if (!n) return NaN; const f = clamp(1 - p / 100, 0, 1) * (n - 1), i = Math.floor(f); return v[i] + (f - i) * (v[Math.min(n - 1, i + 1)] - v[i]); } };
  }
  // Cumulative dose-area histogram: [[dose, % of the structure receiving at least that dose], ...] from 0 to o.max.
  function dvh(dose, mask, o) {
    o = o || {};
    const s = stats(dose, mask, o.k), bins = o.bins || 120, top = o.max || (s.max > 0 ? s.max * 1.1 : 1), out = [];
    for (let b = 0; b <= bins; b++) { const d = b / bins * top; out.push([d, s.n ? s.v(d) : 0]); }
    return out;
  }
  // Lines of equal dose (marching squares between cell centres): [x0, y0, x1, y1, ...] in cm.
  function isolines(a, G, level) {
    const nx = G.nx, ny = G.ny, hh = G.h, out = [];
    for (let iy = 0; iy < ny - 1; iy++) for (let ix = 0; ix < nx - 1; ix++) {
      const i = iy * nx + ix, p = a[i], q = a[i + 1], r = a[i + nx + 1], s = a[i + nx];
      const k = (p > level ? 1 : 0) | (q > level ? 2 : 0) | (r > level ? 4 : 0) | (s > level ? 8 : 0);
      if (k === 0 || k === 15) continue;
      const x = (ix + 0.5) * hh, y = (iy + 0.5) * hh, f = (u, v) => (level - u) / (v - u) * hh;
      const T = () => [x + f(p, q), y], R = () => [x + hh, y + f(q, r)], B = () => [x + f(s, r), y + hh], L = () => [x, y + f(p, s)];
      const add = (m, n) => out.push(m[0], m[1], n[0], n[1]);
      if (k === 1 || k === 14) add(L(), T()); else if (k === 2 || k === 13) add(T(), R()); else if (k === 4 || k === 11) add(R(), B());
      else if (k === 8 || k === 7) add(B(), L()); else if (k === 3 || k === 12) add(L(), R()); else if (k === 6 || k === 9) add(T(), B());
      else if (k === 5) { add(L(), T()); add(R(), B()); } else { add(T(), R()); add(B(), L()); }
    }
    return out;
  }
  function resample(a, from, to) {
    const out = new Float32Array(to.nx * to.ny);
    for (let iy = 0; iy < to.ny; iy++) for (let ix = 0; ix < to.nx; ix++) out[iy * to.nx + ix] = sample(a, from, (ix + 0.5) * to.h, (iy + 0.5) * to.h);
    return out;
  }
  /* Gamma index of b (evaluated) against a (reference) on one grid. o: { dd (% of the reference maximum, or of the
   * local dose), dta (mm), local, cut (% of the maximum below which points are not scored) }. The evaluated dose is
   * interpolated on a third of the grid spacing. Returns { pass (fraction), map (NaN where not scored), n }. */
  function gamma(a, b, G, o) {
    const N = G.nx * G.ny, map = new Float32Array(N).fill(NaN), dta = Math.max(0.01, (o.dta || 3) / 10), dd = Math.max(0.01, o.dd || 3) / 100, hh = G.h, st = hh / 3;
    let max = 0, n = 0, ok = 0;
    for (let i = 0; i < N; i++) if (a[i] > max) max = a[i];
    const floor = max * (o.cut === undefined ? 10 : o.cut) / 100;
    if (!(max > 0)) return { pass: NaN, map: map, n: 0 };
    for (let iy = 0; iy < G.ny; iy++) for (let ix = 0; ix < G.nx; ix++) {
      const i = iy * G.nx + ix, ref = a[i];
      if (ref < floor || (G.body && !G.body[i])) continue;
      const tol = (o.local ? ref : max) * dd, x = (ix + 0.5) * hh, y = (iy + 0.5) * hh;
      let best = Math.pow((b[i] - ref) / tol, 2);
      if (best > 1e-4) {
        const R = Math.min(Math.sqrt(best), 3) * dta, m = Math.ceil(R / st);
        for (let oy = -m; oy <= m; oy++) for (let ox = -m; ox <= m; ox++) {
          const r2 = (ox * ox + oy * oy) * st * st / (dta * dta);
          if (r2 >= best) continue;
          const g2 = r2 + Math.pow((sample(b, G, x + ox * st, y + oy * st) - ref) / tol, 2);
          if (g2 < best) best = g2;
        }
      }
      map[i] = Math.sqrt(best); n++;
      if (best <= 1) ok++;
    }
    return { pass: n ? ok / n : NaN, map: map, n: n };
  }

  // ---------- beams on the slice ----------
  function beamAxes(b) {
    const m = BL.beams && BL.beams.get(b.beam), sad = (m && m.sad) || 100, g = b.gantry * RAD, ux = -Math.sin(g), uy = Math.cos(g);
    return { sad: sad, ux: ux, uy: uy, vx: uy, vy: -ux, sx: b.iso[0] - sad * ux, sy: b.iso[1] - sad * uy };
  }
  // Where the central axis meets the body: SSD, depth of the isocentre and the radiological depth to it.
  function beamGeom(b, G) {
    const a = beamAxes(b), step = G.h / 2;
    let ssd = NaN, rad = 0;
    for (let t = a.sad - 90; t <= a.sad; t += step) {
      const i = cellAt(G, a.sx + t * a.ux, a.sy + t * a.uy);
      if (i < 0) continue;
      if (G.body[i] && !isFinite(ssd)) ssd = t - step / 2;
      if (isFinite(ssd)) rad += G.rho[i] * step;
    }
    return { ax: a, ssd: ssd, depth: a.sad - ssd, rad: isFinite(ssd) ? rad : NaN, entry: isFinite(ssd) ? [a.sx + ssd * a.ux, a.sy + ssd * a.uy] : null };
  }

  // ---------- the dose engines ----------
  /* Stand-in, used ONLY when src/mods/tps_calc.js is not loaded (BL.tpscalc is missing): a ray-traced
   * equivalent-path-length estimate from the beam models, so that this page and its tests work on their own. It is
   * a placeholder, not a validated engine, and the page says so whenever it is in use. */
  let SI = null;
  function standIn() {
    const SET = [
      { key: 'si_hetero', group: 'Heterogeneity', label: 'Density correction', unit: '', min: 0, max: 1, step: 1, def: 1, help: 'On: depths are scaled by the density along each ray. Off: everything is treated as water.' },
      { key: 'si_source', group: 'Source', label: 'Source size', unit: 'cm', min: 0, max: 0.6, step: 0.01, def: 0.1, help: 'A larger source is partly hidden by the jaws in a small field, so the output of small fields falls.' },
      { key: 'si_contam', group: 'Build-up', label: 'Electron contamination', unit: '%', min: 0, max: 40, step: 1, def: 10, help: 'Extra dose near the surface from electrons made in the treatment head.' },
      { key: 'si_hist', group: 'Monte Carlo', label: 'Histories', unit: 'million', min: 0.2, max: 20, step: 0.2, def: 2, help: 'More histories, less noise: the uncertainty falls as one over the square root of the number.' }];
    const defaults = () => { const o = {}; for (const s of SET) o[s.key] = s.def; return o; };
    const occ = (S, fs) => BL.erf(fs / (2.83 * (0.02 + 1.5 * S.si_source)));
    function compute(job) {
      const t0 = performance.now(), G = job.grid, nx = G.nx, ny = G.ny, hh = G.h, dose = new Float32Array(nx * ny), S = Object.assign(defaults(), job.settings);
      for (const b of job.beams) {
        const m = BL.beams.get(b.beam);
        if (!m) continue;
        const a = beamAxes(b), wt = Math.tan((b.wedge || 0) * RAD) * (b.wedgeDir || 1), mu = m.kind === 'photon' ? -Math.log(m.tpr(15, 10) / m.tpr(10, 10)) / 5 : 0, bol = b.bolus || 0, out = occ(S, b.width);
        for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) {
          const i = iy * nx + ix;
          if (G.rho[i] < 0.03) continue;
          const x = (ix + 0.5) * hh, y = (iy + 0.5) * hh, rx = x - a.sx, ry = y - a.sy, along = rx * a.ux + ry * a.uy, dist = Math.hypot(rx, ry);
          const lat = (rx * a.vx + ry * a.vy) * a.sad / along - (b.offset || 0);          // from the field centre, at the isocentre distance
          if (Math.abs(lat) > b.width / 2 + 5) continue;
          const dx = -rx / dist * hh, dy = -ry / dist * hh;                              // walk back towards the source
          let px = x, py = y, dg = hh / 2, dr = G.rho[i] * hh / 2, t = hh / 2;
          for (;;) {
            px += dx; py += dy; t += hh;
            const cx = Math.floor(px / hh), cy = Math.floor(py / hh);
            if (cx < 0 || cy < 0 || cx >= nx || cy >= ny) break;
            const r = G.rho[cy * nx + cx];
            if (r >= 0.03) dg = t;
            dr += r * hh;
          }
          const dgeo = dg + bol, drad = (S.si_hetero ? dr : dg) + bol, ssd = Math.max(20, along - dgeo);
          let d = m.dose(lat * (ssd + drad) / a.sad, 0, drad, { fx: b.width, fy: b.width, ssd: ssd }) * Math.pow((ssd + drad) / (ssd + dgeo), 2);
          d *= out * (1 + (S.si_contam - 10) / 100 * Math.exp(-drad / 0.6));
          if (wt) d *= Math.exp(-mu * lat * wt) * (1 - 0.3 * Math.min(1, Math.abs(wt)));
          dose[i] += d * b.mu;
        }
      }
      return { dose: dose, unc: 0, ms: performance.now() - t0, notes: ['Stand-in estimate: the dose engines file is not loaded. All four algorithm names give the same ray-traced answer.'] };
    }
    function mcStart(job) {
      const base = compute(job).dose, N = base.length, acc = new Float32Array(N), dose = new Float32Array(N), unc = new Float32Array(N), S = Object.assign(defaults(), job.settings), target = S.si_hist * 1e6;
      let n = 0, max = 0, stopped = false;
      for (let i = 0; i < N; i++) if (base[i] > max) max = base[i];
      const gauss = () => { let u = 0; for (let k = 0; k < 6; k++) u += Math.random(); return (u - 3) * 1.414; };
      return {
        step(ms) {
          if (stopped || n >= target) return { done: true, histories: n, dose: dose, unc: unc };
          const dn = Math.min(target - n, 4000 * Math.max(1, ms || 12)), sq = Math.sqrt(dn);
          n += dn;
          for (let i = 0; i < N; i++) {
            if (!(base[i] > 0)) continue;
            acc[i] += gauss() * sq;
            const rel = 25 / Math.sqrt(Math.max(0.02, base[i] / max));
            dose[i] = Math.max(0, base[i] * (1 + rel * acc[i] / n)); unc[i] = rel / Math.sqrt(n);
          }
          return { done: n >= target, histories: n, dose: dose, unc: unc };
        },
        stop() { stopped = true; },
      };
    }
    function commission(beamId, settings) {
      const m = BL.beams.get(beamId), S = Object.assign(defaults(), settings), rows = [];
      if (!m) return rows;
      const row = (test, where, measured, calculated, unit, tol, rel) => { const diff = rel ? 100 * (calculated / measured - 1) : calculated - measured; rows.push({ test: test, where: where, measured: measured, calculated: calculated, diff: diff, unit: unit, tol: tol, pass: Math.abs(diff) <= tol }); };
      for (const d of [0.5, 1.5, 5, 10, 20]) { const meas = m.pdd(d, 10, m.ssd0); row('Depth dose, 10 cm field', d + ' cm', meas, meas * (1 + (S.si_contam - 10) / 100 * Math.exp(-d / 0.6)), '%', 2, false); }
      for (const fs of [1, 2, 3, 5, 10, 20]) { const meas = m.scp(fs); row('Output factor', fs + ' cm', meas, meas * occ(S, fs) / occ(defaults(), fs), '', 2, true); }
      return rows;
    }
    return { standIn: true, ALGOS: [{ id: 'epl', name: 'Equivalent path length', note: 'Stand-in.' }, { id: 'pbc', name: 'Pencil beam', note: 'Stand-in.' }, { id: 'ccc', name: 'Superposition', note: 'Stand-in.' }, { id: 'mc', name: 'Monte Carlo', note: 'Stand-in: the ray-traced answer with artificial noise.' }],
      SETTINGS: SET, defaults: defaults, compute: compute, mcStart: mcStart, commission: commission, gamma: gamma, dvh: (dose, mask, bins) => dvh(dose, mask, { bins: bins }) };
  }
  const eng = () => BL.tpscalc || SI || (SI = standIn());
  const isStandIn = () => !BL.tpscalc;
  const settingsList = () => (eng().SETTINGS || []).filter(s => s && s.key);
  const algoList = () => (eng().ALGOS || []).filter(a => a && a.id);
  const algoName = id => { const a = algoList().find(q => q.id === id); return a ? a.name : id; };
  const same = (a, b) => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b)) : a === b);
  function commissioned(beamId) {
    let o = null;
    try { o = eng().defaults(beamId); } catch (e) { o = null; }
    const out = Object.assign({}, o || {});
    for (const s of settingsList()) if (out[s.key] === undefined) out[s.key] = s.def;
    return out;
  }
  // a setting found by what it is called, so that scenarios can point at it without this file keeping a list of its own
  function findSetting(re) { return settingsList().find(s => re.test(s.key)) || settingsList().find(s => re.test(s.label || '')) || null; }

  // ---------- saved state ----------
  const firstBeam = () => { const l = (BL.beams && BL.beams.list()) || []; return (l.find(m => m.id === 'x6') || l.find(m => m.kind === 'photon') || l[0] || { id: 'x6' }).id; };
  const newBeam = o => Object.assign({ beam: firstBeam(), gantry: 0, iso: [22, 14], width: 10, offset: 0, wedge: 0, wedgeDir: 1, mu: 100, bolus: 0 }, o);
  function fresh(phId) {
    const ph = PH[phId] || PH.thorax, c = ph.iso;
    return { v: 2, preset: '', phantom: ph.id, opts: {}, edits: {}, red: {}, grid: 0.25, ct: null, beams: [newBeam({ iso: c.slice(), width: 6 })], sel: 0, linkIso: true, algo: 'ccc', over: {},
      rx: { dose: 200, mode: 'point', struct: ph.target, pt: c.slice() }, show: { wash: true, iso: true, structs: true, beams: true, voxels: false, pct: true }, wl: 'soft',
      levels: [105, 100, 95, 90, 80, 50, 20], tool: 'move', prof: [c[0] - 10, c[1], c[0] + 10, c[1]], tab: 'plan', dvh: null, focus: [],
      cmp: { a: 0, b: 0, dd: 3, dta: 3, local: false, cut: 10, map: 'diff', range: 10, mu: 'same' } };
  }
  function tidy(s) {
    const d = fresh(PH[s.phantom] ? s.phantom : 'thorax'), ph = PH[d.phantom];
    for (const k of Object.keys(d)) if (s[k] === undefined || (s[k] === null && k !== 'ct' && k !== 'dvh')) s[k] = d[k];
    for (const k of ['rx', 'show', 'cmp']) s[k] = Object.assign({}, d[k], s[k] && typeof s[k] === 'object' ? s[k] : {});
    for (const k of ['opts', 'edits', 'red', 'over']) if (!s[k] || typeof s[k] !== 'object' || Array.isArray(s[k])) s[k] = {};
    s.phantom = d.phantom;
    const pt = (p, def) => (Array.isArray(p) && p.length >= 2 ? [clamp(num(p[0], def[0]), 0, ph.w), clamp(num(p[1], def[1]), 0, ph.h)] : def.slice());
    s.beams = (Array.isArray(s.beams) ? s.beams : []).filter(b => b && typeof b === 'object').slice(0, 8).map(b => {
      const n = newBeam(b);
      n.iso = pt(b.iso, ph.iso); n.gantry = ((Math.round(num(b.gantry, 0) * 10) / 10) % 360 + 360) % 360; n.width = clamp(num(b.width, 10), 0.5, 40); n.offset = clamp(num(b.offset, 0), -15, 15);
      n.wedge = clamp(num(b.wedge, 0), 0, 60); n.wedgeDir = num(b.wedgeDir, 1) < 0 ? -1 : 1; n.mu = clamp(num(b.mu, 100), 0, 5000); n.bolus = clamp(num(b.bolus, 0), 0, 3);
      if (BL.beams && !BL.beams.get(n.beam)) n.beam = firstBeam();
      return n;
    });
    if (!s.beams.length) s.beams = d.beams;
    s.sel = clamp(num(s.sel, 0) | 0, 0, s.beams.length - 1);
    s.grid = clamp(num(s.grid, 0.25), 0.1, 1);
    s.rx.dose = clamp(num(s.rx.dose, 200), 1, 10000); s.rx.pt = pt(s.rx.pt, ph.iso);
    if (['none', 'point', 'min', 'mean'].indexOf(s.rx.mode) < 0) s.rx.mode = 'point';
    s.prof = Array.isArray(s.prof) && s.prof.length === 4 ? pt(s.prof, d.prof).concat(pt(s.prof.slice(2), d.prof.slice(2))) : d.prof;
    s.levels = (Array.isArray(s.levels) ? s.levels : d.levels).map(Number).filter(v => v > 0 && v < 1000).sort((a, b) => b - a).slice(0, 8);
    if (!s.levels.length) s.levels = d.levels;
    if (!algoList().some(a => a.id === s.algo)) s.algo = (algoList().find(a => a.id === 'ccc') || algoList()[0] || { id: 'ccc' }).id;
    if (s.ct !== null && !cleanCurve(s.ct)) s.ct = null;
    const keys = settingsList().map(q => q.key);
    for (const k of Object.keys(s.over)) if (keys.indexOf(k) < 0) delete s.over[k];
    if (!Array.isArray(s.focus)) s.focus = [];
    return s;
  }
  let st = null, sigNow = '';
  function loadState() { const s = BL.store.get('tps', null); st = tidy(s && typeof s === 'object' && s.v === 2 ? JSON.parse(JSON.stringify(s)) : fresh('thorax')); sigNow = jobSig(); }

  // ---------- scenarios ----------
  // over: [[what the setting is called, value or function of the commissioned value]]; focus: settings shown beside the task.
  const B1 = (ph, o) => newBeam(Object.assign({ iso: PH[ph].iso.slice() }, o));
  const PRESETS = [
    { id: 'lung', title: 'Small tumour in lung: pencil beam, superposition, Monte Carlo',
      task: ['A 4 cm field treats a 2.4 cm tumour surrounded by lung. Calculate it with the pencil beam, then superposition, then Monte Carlo; every calculation is kept for comparison.',
        'In Compare, with the monitor units held the same, read the change in the tumour’s minimum dose and in the penumbra in lung. Which algorithm misses the loss of lateral electron equilibrium?'],
      make: () => ({ phantom: 'thorax', edits: { gtv: { s: 0.8 } }, algo: 'pbc', beams: [B1('thorax', { gantry: 320, width: 4 })], prof: [7.3, 14, 19.3, 14], dvh: ['gtv', 'lungr'], focus: ['hetero'] }) },
    { id: 'hip', title: 'A metal hip prosthesis in the beam',
      task: ['The left lateral beam passes through a metal hip. CT numbers stop at 3071, so the calibration curve gives the metal a density near 2.7 when a steel-like alloy is about 6.6. Calculate as it is.',
        'Then type the true density beside the prosthesis in the structure list, calculate again and compare: how much does the dose behind the metal fall, and what do the algorithms do at its surfaces?'],
      make: () => ({ phantom: 'pelvis', opts: { hip: true }, algo: 'ccc', beams: [B1('pelvis', { gantry: 90, width: 8, beam: BL.beams.get('x10') ? 'x10' : firstBeam() }), B1('pelvis', { gantry: 270, width: 8, beam: BL.beams.get('x10') ? 'x10' : firstBeam() })], prof: [6, 15.2, 40, 15.2], dvh: ['prostate', 'rectum', 'bladder'] }) },
    { id: 'grid', title: 'Calculation grid: penumbra and the histogram',
      task: ['Calculate this 5 cm field on a 2 mm grid, then on 5 mm and 10 mm (Patient model, calculation grid). The profile card measures the penumbra each time.',
        'Compare the fine and the coarse result: what happens to the 80% to 20% penumbra, to the minimum dose in the target and to its histogram? Which would matter most for a small target?'],
      make: () => ({ phantom: 'tank', grid: 0.2, algo: 'ccc', beams: [B1('tank', { width: 5 })], prof: [15, 14, 29, 14], dvh: ['target'], focus: ['grid|resol|voxel'] }) },
    { id: 'contamination', title: 'Electron contamination and the surface dose',
      task: ['The profile runs down the beam axis, so it is a depth-dose curve. Electrons from the treatment head add dose in the first centimetre or two: change the electron contamination settings and calculate again.',
        'Compare the two results near the surface, then run the Commissioning check to see which depth-dose points now fail. Finally add 1 cm of bolus: what does it do that the setting cannot?'],
      make: () => ({ phantom: 'tank', grid: 0.2, algo: 'ccc', beams: [B1('tank', { width: 10 })], prof: [22, 4, 22, 27], rx: { mode: 'none', dose: 100 }, dvh: ['target'], focus: ['contam|surface|build'] }) },
    { id: 'ctcal', title: 'A wrong CT calibration curve',
      task: ['This plan uses a CT calibration curve that was entered wrongly: lung comes out about 40% too dense and bone too dense as well. Calculate, then reset the CT calibration under Physics settings and calculate again.',
        'Compare the two with the monitor units held the same. How large is the dose error at the tumour, and which check at commissioning (or which routine test) would have caught the wrong curve?'],
      make: () => ({ phantom: 'thorax', algo: 'ccc', ct: [[-1000, 0.001], [-740, 0.37], [0, 1], [100, 1.07], [1000, 1.75], [HU_MAX, 3.3]], beams: [B1('thorax', { gantry: 320, width: 6 }), B1('thorax', { gantry: 250, width: 6 })], prof: [7.3, 14, 19.3, 14], dvh: ['gtv', 'lungr', 'cord'] }) },
    { id: 'medium', title: 'Dose to medium and dose to water in bone',
      task: ['The beam crosses a 3 cm bone insert and the profile runs down its axis. An engine can report the dose to the bone itself (dose to medium) or to a small volume of water at the same place (dose to water).',
        'Find the setting that chooses between them under Physics settings, calculate both ways and compare the profile through the bone. Where do the two reports differ, where must they agree, and which does each algorithm produce naturally?'],
      make: () => ({ phantom: 'slab', algo: 'mc', beams: [newBeam({ iso: [29, 12], width: 8 })], rx: { mode: 'point', pt: [29, 12], dose: 200 }, prof: [29, 4, 29, 22], dvh: ['bone', 'shadow'], focus: ['medium|report|dose.?to'] }) },
    { id: 'sourcesize', title: 'Source size and small-field output',
      task: ['Calculate this 2 cm field and note the dose at the isocentre for 100 MU; set the width to 1 cm and then 10 cm and do the same. The ratios to the 10 cm value are output factors.',
        'Now double the source size under Physics settings and repeat. Which field loses output, and why? The Commissioning check shows the validation tests that the change breaks.'],
      make: () => ({ phantom: 'tank', grid: 0.2, algo: 'ccc', beams: [B1('tank', { width: 2 })], rx: { mode: 'none', dose: 100 }, show: { pct: false }, prof: [17, 14, 27, 14], dvh: ['target'], focus: ['source size|spot|focal'] }) },
    { id: 'wedge', title: 'A wedged field',
      task: ['A 30° wedge tilts the isodose lines. Calculate, then read the profile across the field at 10 cm depth: how much does the dose change from the thin side to the thick side, and how many more monitor units does the wedge cost?',
        'Then choose the wedged pair under Arrangement and see how two wedges at right angles even out the dose where the beams overlap.'],
      make: () => ({ phantom: 'tank', algo: 'ccc', beams: [B1('tank', { width: 10, wedge: 30 })], prof: [14, 14, 30, 14], dvh: ['target'], focus: ['wedge'] }) },
    { id: 'opposed', title: 'Opposed pair and four-field box: hot spots',
      task: ['Two opposed 6 MV fields cross 23 cm of pelvis. Calculate and read the maximum dose as a percentage of the prescription: where are the hot spots?',
        'Change both beams to the highest photon energy and calculate again; then choose the four-field box under Arrangement. Explain each improvement in terms of depth dose.'],
      make: () => ({ phantom: 'pelvis', algo: 'ccc', beams: [B1('pelvis', { gantry: 0, width: 9 }), B1('pelvis', { gantry: 180, width: 9 })], prof: [22, 3, 22, 27], dvh: ['prostate', 'rectum', 'bladder'] }) },
    { id: 'mcnoise', title: 'Monte Carlo statistics and the histogram',
      task: ['Start the Monte Carlo calculation and watch the tumour’s histogram while histories accumulate. Stop it early: that result is kept. Then start again and let it finish.',
        'Compare the noisy and the finished result. Noise lowers the minimum and raises the maximum, so a steep histogram looks shallow: which plan statistics can you trust at 5% noise, and which need 1%?'],
      make: () => ({ phantom: 'thorax', algo: 'mc', beams: [B1('thorax', { gantry: 320, width: 5 }), B1('thorax', { gantry: 270, width: 5 })], prof: [7.3, 14, 19.3, 14], dvh: ['gtv', 'lungr', 'heart'], focus: ['hist|statist|uncert|noise'] }) },
  ];
  function applyPreset(id) {
    const p = PRESETS.find(q => q.id === id);
    if (!p) return false;
    const patch = p.make(), s = fresh(patch.phantom);
    for (const k of Object.keys(patch)) s[k] = patch[k] && typeof patch[k] === 'object' && !Array.isArray(patch[k]) && s[k] && typeof s[k] === 'object' && !Array.isArray(s[k]) ? Object.assign(s[k], patch[k]) : patch[k];
    s.preset = id;
    if (!patch.rx || !patch.rx.pt) s.rx.pt = s.beams[0].iso.slice();
    stopMC(); RES.list.length = 0; RES.cur = null;
    st = tidy(s); sigNow = jobSig();
    return true;
  }

  // ---------- calculations (kept in memory, not saved) ----------
  const RES = { list: [], seq: 0, cur: null };
  let mc = null, pending = false, gridCache = null, dispCache = null;
  const curveNow = () => cleanCurve(st.ct) || baseCurve();
  const curveEdited = () => !!cleanCurve(st.ct) && JSON.stringify(cleanCurve(st.ct)) !== JSON.stringify(baseCurve());
  function calcGrid() {
    const key = JSON.stringify([st.phantom, st.opts, st.edits, st.red, st.grid, curveNow()]);
    if (!gridCache || gridCache.key !== key) gridCache = { key: key, G: build(st.phantom, { h: st.grid, opts: st.opts, edits: st.edits, red: st.red, curve: curveNow() }) };
    return gridCache.G;
  }
  function dispGrid() {                                    // 1 mm cells, for the picture and for the SSD read-out
    const key = JSON.stringify([st.phantom, st.opts, st.edits, st.red, curveNow()]);
    if (!dispCache || dispCache.key !== key) dispCache = { key: key, G: build(st.phantom, { h: 0.1, opts: st.opts, edits: st.edits, red: st.red, curve: curveNow(), masks: false }) };
    return dispCache.G;
  }
  const selBeam = () => st.beams[st.sel];
  function effective(beamId) { const o = commissioned(beamId); for (const k of Object.keys(st.over)) o[k] = st.over[k]; return o; }
  function changes(beamId) {
    if (!Object.keys(st.over).length) return [];             // nothing changed: no need to have the beam's commissioning built yet
    const c = commissioned(beamId || selBeam().beam), out = [];
    for (const s of settingsList()) if (st.over[s.key] !== undefined && !same(st.over[s.key], c[s.key])) out.push({ s: s, from: c[s.key], to: st.over[s.key] });
    return out;
  }
  // all that a set-up fixes, for the kit's "changed" mark: the job, the prescription and the linked isocentre. An option that is off and a
  // structure that stands where it stood are as good as not there; of the CT calibration only a curve edited in the plan counts, as the
  // CT section may store another one
  function planSig() {
    const e = st.edits || {}, moved = k => e[k] && (e[k].dx || e[k].dy || (e[k].s !== undefined && e[k].s !== 1));
    return JSON.stringify([st.phantom, Object.entries(st.opts || {}).filter(x => x[1] !== false && x[1] !== null).sort(), Object.keys(e).filter(moved).sort().map(k => [k, e[k].dx || 0, e[k].dy || 0, e[k].s === undefined ? 1 : e[k].s]),
      st.red, st.grid, cleanCurve(st.ct), st.beams, st.algo, st.over, st.rx, st.linkIso]);
  }
  function jobSig() { return JSON.stringify([st.phantom, st.opts, st.edits, st.red, st.grid, curveNow(), st.beams, st.algo, st.over, isStandIn()]); }
  function jobs(G) {
    const groups = {};
    for (const b of st.beams) (groups[b.beam] = groups[b.beam] || []).push(b);
    return Object.keys(groups).map(id => ({ grid: { nx: G.nx, ny: G.ny, h: G.h, rho: G.rho, mat: G.mat }, algo: st.algo, settings: effective(id),
      beams: groups[id].map(b => ({ beam: b.beam, gantry: b.gantry, iso: [b.iso[0], b.iso[1]], width: b.width, offset: b.offset, wedge: b.wedge, wedgeDir: b.wedgeDir, mu: b.mu, bolus: b.bolus })) }));
  }
  const valText = (s, v) => (typeof v === 'number' ? fmt.sig(v, 4) : String(v)) + (s && s.unit ? ' ' + s.unit : '');
  function newResult(G) {
    const ch = changes().map(c => c.s.label + ': ' + valText(c.s, c.from) + ' → ' + valText(c.s, c.to));
    const r = { id: ++RES.seq, algo: st.algo, name: algoName(st.algo), grid: G, dose: new Float32Array(G.nx * G.ny), unc: 0, histories: 0, ms: 0, notes: [], sig: jobSig(), ver: 0, running: false, done: false, stopped: false, error: '',
      beams: JSON.parse(JSON.stringify(st.beams)), changes: ch, ct: curveEdited(), standIn: isStandIn() };
    r.label = '#' + r.id + ' ' + r.name + ', ' + fmt.sig(G.h * 10, 3) + ' mm' + (ch.length || r.ct ? ', model changed' : '');
    RES.list.push(r);
    while (RES.list.length > 8) { const i = RES.list.findIndex(q => q !== r && q.id !== st.cmp.a && q.id !== st.cmp.b); RES.list.splice(i < 0 ? 0 : i, 1); }
    RES.cur = r;
    if (RES.list.length >= 2 && !RES.list.some(q => q.id === st.cmp.a)) st.cmp.a = RES.list[RES.list.length - 2].id;
    st.cmp.b = r.id;
    if (st.cmp.a === st.cmp.b && RES.list.length >= 2) st.cmp.a = RES.list[RES.list.length - 2].id;
    return r;
  }
  function runAnalytic() {
    const E = eng(), G = calcGrid(), r = newResult(G), t0 = performance.now();
    try {
      for (const job of jobs(G)) {
        const o = E.compute(job);
        if (!o || !o.dose || o.dose.length !== r.dose.length) throw new Error('The engine returned no dose for this grid.');
        for (let i = 0; i < r.dose.length; i++) r.dose[i] += o.dose[i];
        r.notes = r.notes.concat(o.notes || []); r.unc = o.unc || 0;
      }
      r.done = true;
    } catch (e) { r.error = (e && e.message) || String(e); }
    r.ms = performance.now() - t0; r.ver++;
    return r;
  }
  function startMC() {
    const E = eng(), G = calcGrid(), r = newResult(G);
    try { mc = { r: r, t0: performance.now(), parts: jobs(G).map(j => ({ h: E.mcStart(j), out: null, done: false })) }; r.running = true; }
    catch (e) { r.error = (e && e.message) || String(e); mc = null; }
    r.ver++;
    return r;
  }
  function gather(final) {
    const r = mc.r, parts = mc.parts.filter(p => p.out && p.out.dose), N = r.grid.nx * r.grid.ny;
    if (!parts.length) return;
    if (parts.length === 1) { r.dose = final ? Float32Array.from(parts[0].out.dose) : parts[0].out.dose; const u = parts[0].out.unc; r.unc = final && u && u.length ? Float32Array.from(u) : u || 0; }
    else {
      const d = new Float32Array(N), q = new Float32Array(N);
      let arrays = true;
      for (const p of parts) { const u = p.out.unc; if (!(u && u.length === N)) arrays = false; for (let i = 0; i < N; i++) { d[i] += p.out.dose[i]; if (u && u.length === N) q[i] += Math.pow(u[i] * p.out.dose[i], 2); } }
      if (arrays) for (let i = 0; i < N; i++) q[i] = d[i] > 0 ? Math.sqrt(q[i]) / d[i] : 0;
      r.dose = d; r.unc = arrays ? q : Math.max.apply(null, parts.map(p => (typeof p.out.unc === 'number' ? p.out.unc : 0)));
    }
    r.notes = []; for (const p of parts) r.notes = r.notes.concat(p.out.notes || []);
  }
  function stepMC() {
    if (!mc) return false;
    const r = mc.r, n = mc.parts.length;
    let all = true, hist = 0;
    try {
      for (const p of mc.parts) { if (!p.done) { p.out = p.h.step(Math.max(3, 12 / n)) || p.out; p.done = !!(p.out && p.out.done); } if (!p.done) all = false; if (p.out) hist += p.out.histories || 0; }
      gather(all);
    } catch (e) { r.error = (e && e.message) || String(e); all = true; }
    r.histories = hist; r.ms = performance.now() - mc.t0; r.ver++;
    if (all) { r.running = false; r.done = !r.error; mc = null; }
    return true;
  }
  function stopMC() {
    if (!mc) return;
    const r = mc.r;
    for (const p of mc.parts) { try { if (p.h && p.h.stop) p.h.stop(); } catch (e) { /* the run is over either way */ } }
    try { gather(true); } catch (e) { r.error = (e && e.message) || String(e); }
    r.running = false; r.stopped = true; r.done = !r.error && r.histories > 0; r.ver++;
    if (r.done) r.label += ', stopped at ' + fmt.count(r.histories);
    mc = null;
  }
  function status() {
    const r = RES.cur;
    if (pending) return 'calculating';
    if (!r) return 'none';
    if (r.running) return 'running';
    if (r.error) return 'error';
    return r.sig === sigNow ? 'current' : 'stale';
  }
  // The factor that takes the calculated dose (for the weights as entered) to the prescription.
  function normK(r) {
    const rx = st.rx;
    if (!r || rx.mode === 'none') return 1;
    const key = r.ver + '|' + JSON.stringify(rx);
    if (r.kKey === key) return r.k;
    let ref = NaN;
    if (rx.mode === 'point') ref = sample(r.dose, r.grid, rx.pt[0], rx.pt[1]);
    else { const s = r.grid.structs.find(q => q.id === rx.struct) || r.grid.structs.find(q => q.kind === 'target'); if (s) { const t = stats(r.dose, s.mask); ref = rx.mode === 'mean' ? t.mean : t.min; } }
    r.kKey = key; r.k = ref > 0 ? rx.dose / ref : 1;
    return r.k;
  }
  // relative uncertainty (one standard deviation) of a Monte Carlo result: in a cell, or the mean over the high-dose cells
  function uncAt(r, i) { const u = r.unc; return u && u.length ? u[i] : typeof u === 'number' ? u : NaN; }
  function uncMean(r) {
    const u = r.unc;
    if (typeof u === 'number') return u;
    if (!u || !u.length) return NaN;
    let max = 0, s = 0, n = 0;
    for (let i = 0; i < r.dose.length; i++) if (r.dose[i] > max) max = r.dose[i];
    for (let i = 0; i < r.dose.length; i++) if (r.dose[i] > 0.5 * max && isFinite(u[i])) { s += u[i]; n++; }
    return n ? s / n : NaN;
  }
  /* Two calculations on the grid of the first: B is resampled when the grids differ. A, B: { dose, grid, k }.
   * o: { dd, dta, local, cut }. Returns both doses, B - A, their statistics and the gamma index of B against A. */
  function compare(A, B, o) {
    o = o || {};
    const G = A.grid, N = G.nx * G.ny, kA = A.k || 1, kB = B.k || 1, sameGrid = B.grid.nx === G.nx && B.grid.ny === G.ny && Math.abs(B.grid.h - G.h) < 1e-9;
    const b0 = sameGrid ? B.dose : resample(B.dose, B.grid, G), a = new Float32Array(N), b = new Float32Array(N), d = new Float32Array(N);
    let max = 0, big = 0, at = -1, sum = 0, n = 0;
    for (let i = 0; i < N; i++) { a[i] = A.dose[i] * kA; b[i] = b0[i] * kB; d[i] = b[i] - a[i]; if (a[i] > max) max = a[i]; }
    for (let i = 0; i < N; i++) if (G.body[i]) { n++; sum += d[i]; if (Math.abs(d[i]) > big) { big = Math.abs(d[i]); at = i; } }
    const opt = { dd: o.dd || 3, dta: o.dta || 3, local: !!o.local, cut: o.cut === undefined ? 10 : o.cut };
    let g = null;
    if (BL.tpscalc && BL.tpscalc.gamma && !o.ownGamma) { try { const q = BL.tpscalc.gamma(a, b, G, opt); if (q && isFinite(q.pass)) { const m = q.map ? Float32Array.from(q.map, v => (v < 0 ? NaN : v)) : null; g = { pass: q.pass / 100, map: m, n: q.n }; } } catch (e) { g = null; } }
    if (!g) g = gamma(a, b, G, opt);
    return { grid: G, a: a, b: b, diff: d, max: max, maxDiff: at >= 0 ? d[at] : 0, maxAt: at >= 0 ? [(at % G.nx + 0.5) * G.h, (((at / G.nx) | 0) + 0.5) * G.h] : null, meanDiff: n ? sum / n : 0, gamma: g, resampled: !sameGrid };
  }

  // ======================= the page =======================
  const ui = BL.ui;
  const WL = { soft: [400, 40, 'Soft tissue'], lung: [1500, -600, 'Lung'], bone: [2000, 300, 'Bone'], wide: [4000, 1000, 'Wide'] };
  // V: what stands on the page now. parts: the blocks of the dock that are built again on their own (redo), each with its sync list
  const V = { root: null, wb: null, sync: [], parts: {}, tick: 0, hover: null, drag: null, charts: {}, tabCharts: [], off: [] };
  const ensure = () => { if (!st) loadState(); return st; };
  const phOf = () => PH[st.phantom] || PH.thorax;
  const resById = id => RES.list.find(r => r.id === id) || null;
  const hasDose = r => !!(r && r.dose && r.dose.length && (r.done || r.running || r.stopped));
  const wlOf = () => (st.wl === 'custom' && Array.isArray(st.wlc) ? [st.wlc[0], st.wlc[1]] : (WL[st.wl] || WL.soft).slice(0, 2));
  const fx1 = (v, d) => (isFinite(v) ? fmt.fix(v, d === undefined ? 1 : d) : '–');
  const maxOf = a => { let m = 0; for (let i = 0; i < a.length; i++) if (a[i] > m) m = a[i]; return m; };
  function scaled(r, k) { const o = new Float32Array(r.dose.length), kk = k === undefined ? normK(r) : k; for (let i = 0; i < o.length; i++) o[i] = r.dose[i] * kk; return o; }

  // the two results of the comparison, or null while there are not two that hold a dose
  const pairOf = () => { const A = resById(st.cmp.a), B = resById(st.cmp.b); return hasDose(A) && hasDose(B) ? [A, B] : null; };
  const NEED_TWO = 'Compare needs two calculations. Calculate, change something, then calculate again.';
  let cmpCache = null;
  function cmpResult(A, B) {
    const c = st.cmp, norm = c.mu === 'norm', kA = norm ? normK(A) : 1, kB = norm ? normK(B) : 1, live = A.running || B.running;
    const key = [A.id, live ? Math.floor(A.ver / 12) : A.ver, B.id, live ? Math.floor(B.ver / 12) : B.ver, kA, kB, c.dd, c.dta, c.local, c.cut].join('|');
    if (!cmpCache || cmpCache.key !== key) cmpCache = { key: key, c: compare({ dose: A.dose, grid: A.grid, k: kA }, { dose: B.dose, grid: B.grid, k: kB }, c) };
    return cmpCache.c;
  }
  // What the stage shows now: the current result, or while Compare is on the chosen view of two results. Kept until one of its
  // parts changes, with the isodose lines found in it, so moving the pointer costs no new search.
  let shownKey = '', shownNow = null;
  function shown() {
    const two = compareOn() ? pairOf() : null, on = !!two, A = on ? two[0] : null, B = on ? two[1] : null, r = RES.cur;
    const c = on ? cmpResult(A, B) : null, key = on ? [cmpCache.key, st.cmp.map].join('|') : r ? [r.id, r.ver, hasDose(r), normK(r), st.rx.mode, st.rx.dose].join('|') : 'none';
    if (shownNow && shownKey === key) return shownNow;
    shownKey = key;
    if (on) {
      const m = st.cmp.map;
      if (m === 'gamma') shownNow = { kind: 'gamma', arr: c.gamma.map, grid: c.grid, ref: c.max, c: c, name: 'Gamma index, B against A' };
      else if (m === 'diff') shownNow = { kind: 'diff', arr: c.diff, grid: c.grid, ref: c.max, c: c, name: 'B minus A' };
      else shownNow = { kind: 'dose', arr: m === 'b' ? c.b : c.a, grid: c.grid, ref: c.max, c: c, r: m === 'b' ? B : A, name: m === 'b' ? 'B: ' + B.label : 'A: ' + A.label };
    } else if (!hasDose(r)) shownNow = { kind: 'none' };
    else { const arr = scaled(r); shownNow = { kind: 'dose', arr: arr, grid: r.grid, ref: st.rx.mode === 'none' ? maxOf(arr) : st.rx.dose, r: r, name: r.label }; }
    shownNow.lines = {}; shownNow.order = {};
    return shownNow;
  }

  // ---------- drawing ----------
  function imageCanvas() {
    const G = dispGrid(), w = wlOf(), key = dispCache.key + '|' + w.join(',');
    if (V.img && V.img.key === key) return V.img.cv;
    const cv = V.img ? V.img.cv : document.createElement('canvas');
    cv.width = G.nx; cv.height = G.ny;
    const cx = cv.getContext('2d'), im = cx.createImageData(G.nx, G.ny), d = im.data, lo = w[1] - w[0] / 2;
    for (let i = 0; i < G.hu.length; i++) { const v = Math.round(clamp((G.hu[i] - lo) / w[0], 0, 1) * 255); d[4 * i] = v; d[4 * i + 1] = v; d[4 * i + 2] = v; d[4 * i + 3] = 255; }
    cx.putImageData(im, 0, 0);
    V.img = { key: key, cv: cv };
    return cv;
  }
  function washCanvas(arr, G, kind, ref) {
    const cv = V.wash || (V.wash = document.createElement('canvas'));
    if (cv.width !== G.nx || cv.height !== G.ny) { cv.width = G.nx; cv.height = G.ny; }
    const cx = cv.getContext('2d'), im = cx.createImageData(G.nx, G.ny), d = im.data, N = G.nx * G.ny, R = Math.max(1e-9, st.cmp.range / 100 * ref);
    const lut = BL.ui.colormap(kind === 'diff' ? 'diff' : 'dose').lut, top = DOSE_TOP * ref;
    // gamma: green passes, amber is up to 1.5, red above it (the legend names them)
    for (let i = 0; i < N; i++) {
      const v = arr[i];
      if (!(v === v)) continue;
      let q = -1, a = 0;
      if (kind === 'dose') { const f = clamp(v / top, 0, 1); if (f >= 0.02) { q = Math.round(255 * f); a = Math.min(0.85, f * 1.6) * 255; } }
      else if (kind === 'diff') { const t = clamp(v / R, -1, 1); if (Math.abs(t) > 0.04) { q = Math.round(255 * (t + 1) / 2); a = 40 + 190 * Math.abs(t); } }
      else if (kind === 'gamma') { const c = v <= 1 ? [60, 200, 120] : v <= 1.5 ? [255, 210, 60] : [255, 60, 60]; d[4 * i] = c[0]; d[4 * i + 1] = c[1]; d[4 * i + 2] = c[2]; d[4 * i + 3] = v <= 1 ? 70 : 170; continue; }
      if (q >= 0) { d[4 * i] = lut[3 * q]; d[4 * i + 1] = lut[3 * q + 1]; d[4 * i + 2] = lut[3 * q + 2]; d[4 * i + 3] = a; }
    }
    cx.putImageData(im, 0, 0);
    return cv;
  }
  function contoursOf(G) { if (!G.cont) G.cont = G.structs.map(s => (s.mask ? isolines(s.mask, G, 0.5) : [])); return G.cont; }
  function strokeSegs(g, segs, S) { g.beginPath(); for (let i = 0; i < segs.length; i += 4) { const a = S.toScreen(segs[i], segs[i + 1]), b = S.toScreen(segs[i + 2], segs[i + 3]); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); } g.stroke(); }
  const handlePos = b => { const a = beamAxes(b), ph = phOf(); let R = 9; for (; R > 2; R -= 0.5) { const x = b.iso[0] - a.ux * R, y = b.iso[1] - a.uy * R; if (x > 0.8 && y > 0.8 && x < ph.w - 0.8 && y < ph.h - 0.8) break; } return [b.iso[0] - a.ux * R, b.iso[1] - a.uy * R]; };
  const DOSE_TOP = 1.1;                                      // the colour scale runs from 0 to 110% of the reference
  const LV = l => ui.isoColor(l, 100);

  // the boxes [x, y, w, h] on the slice that an isodose label keeps clear of: the ends of the profile line, the beam handles with their
  // angle, the prescription point, the four letters of the orientation and the scale bar
  function keepClear(S, v) {
    const px = n => ui.px(n), at = p => S.toScreen(p[0], p[1]), disc = (q, r) => [q[0] - r, q[1] - r, 2 * r, 2 * r], out = [], t = px(12), xm = (v[0] + v[1]) / 2, ym = (v[2] + v[3]) / 2 + px(26);
    out.push(disc(at(st.prof), px(8) + 2), disc(at(st.prof.slice(2)), px(8) + 2));
    if (st.show.beams) st.beams.forEach((b, i) => { const q = at(handlePos(b)), r = px(i === st.sel ? 9 : 8) + 5; out.push(disc(q, r), [q[0] - px(18), q[1] - r - 4 - t > v[2] ? q[1] - r - 4 - t : q[1] + r, px(36), t + 6]); });
    if (st.rx.mode === 'point') out.push(disc(at(st.rx.pt), 11));
    out.push([xm - t / 2, v[2], t, t + 6], [xm - t / 2, v[3] - t - 8, t, t + 8], [v[0] + 6, ym - t, t, t + 4], [v[1] - t - 8, ym - t, t + 2, t + 4], [v[0] + 8, v[3] - 20 - t, 100, t + 20]);
    return out;
  }

  // the slice: CT, dose wash with the 'dose' colour map, structures, labelled isodose lines, beams, probe, colour bar. Lettering is
  // 12 px times the text size (the kit's S.text), and the discs that hold a letter grow with it
  function draw() {
    V.dirty = false;
    if (V.st) V.st.drawNow();
    renderProbe();
  }
  function drawStage(g, S) {
    if (!V.ready) return;                                     // the frame paints first, the patient model a moment later
    const ph = phOf(), G = calcGrid(), sh = shown(), tok = n => BL.css(n), px = v => ui.px(v);
    const INK = tok('--screen-ink'), DIM = tok('--screen-dim'), LINE = tok('--screen-line'), DATUM = tok('--screen-datum'), LAMP = tok('--lamp'), PICK = tok('--screen-accent'), DARK = tok('--screen');
    const p0 = S.toScreen(0, 0), p1 = S.toScreen(ph.w, ph.h), pw = p1[0] - p0[0], phh = p1[1] - p0[1];
    const L0 = Math.max(p0[0], 0), R0 = Math.min(p1[0], S.w), T0 = Math.max(p0[1], 0), B0 = Math.min(p1[1], S.h);     // the part of the image in view
    const seg = (x0, y0, x1, y1) => { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
    g.save(); g.beginPath(); g.rect(p0[0], p0[1], pw, phh); g.clip();      // nothing of the slice leaves its own frame
    g.imageSmoothingEnabled = true; g.drawImage(imageCanvas(), p0[0], p0[1], pw, phh);
    if (sh.arr && st.show.wash) { g.imageSmoothingEnabled = !st.show.voxels; g.drawImage(washCanvas(sh.arr, sh.grid, sh.kind, sh.ref), p0[0], p0[1], pw, phh); g.imageSmoothingEnabled = true; }
    if (st.show.structs) { g.lineWidth = 1.4; G.structs.forEach((s, i) => { g.strokeStyle = s.col; g.globalAlpha = s.all ? 0.55 : 0.95; strokeSegs(g, contoursOf(G)[i], S); }); g.globalAlpha = 1; }
    if (sh.arr && st.show.iso && sh.kind === 'dose') {
      const taken = keepClear(S, [L0, R0, T0, B0]), up = px(12), tall = up + 2;
      st.levels.forEach(l => {
        const segs = sh.lines[l] || (sh.lines[l] = isolines(sh.arr, sh.grid, l * sh.ref / 100)), col = LV(l), rx = st.rx.mode !== 'none' && l === 100;
        g.strokeStyle = col; g.lineWidth = rx ? 2 : 1.5; strokeSegs(g, segs, S);
        // the label stands at the line's right-hand end. When that place is taken or outside the picture, the next place along the line
        // is tried, and a line with no free place is read in the caption
        const order = sh.order[l] || (sh.order[l] = Array.from({ length: segs.length / 4 }, (z, i) => 4 * i).sort((i, j) => segs[j] - segs[i])), step = Math.max(1, Math.ceil(order.length / 90));
        const t = st.show.pct ? l + '%' : fx1(l * sh.ref / 100, 0), w = S.textWidth ? S.textWidth(t, { size: 12, mono: true }) : px(8) * t.length;
        for (let k = 0; k < order.length; k += step) {
          const q = S.toScreen(segs[order[k]], segs[order[k] + 1]), x = q[0] + 5, y0 = q[1] + 4, y = clamp(y0, T0 + up + 2, B0 - 4), top = y - up;
          if (Math.abs(y - y0) > tall || x < L0 + 2 || x + w > R0 - 2 || taken.some(b => x < b[0] + b[2] && x + w > b[0] && top < b[1] + b[3] && top + tall > b[1])) continue;
          taken.push([x, top, w, tall]); S.text(t, x, y, { size: 12, color: col, mono: true });
          break;
        }
      });
    }
    if (st.show.voxels) { g.strokeStyle = DATUM; g.globalAlpha = 0.12; g.lineWidth = 1; g.beginPath(); for (let x = 0; x <= ph.w + 1e-9; x += G.h) { const a = S.toScreen(x, 0), b = S.toScreen(x, ph.h); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); } for (let y = 0; y <= ph.h + 1e-9; y += G.h) { const a = S.toScreen(0, y), b = S.toScreen(ph.w, y); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); } g.stroke(); g.globalAlpha = 1; }
    // beam rays: every beam is lit in the lamp's colour; the selected one is drawn in full and its handle carries the accent ring
    if (st.show.beams) st.beams.forEach((b, i) => {
      const a = beamAxes(b), sel = i === st.sel, P = (t, l) => S.toScreen(a.sx + a.ux * t + a.vx * l * t / a.sad, a.sy + a.uy * t + a.vy * l * t / a.sad), R = px(sel ? 9 : 8);
      g.strokeStyle = LAMP; g.lineWidth = sel ? 1.6 : 1; g.globalAlpha = sel ? 1 : 0.6; g.setLineDash([]);
      for (const l of [b.offset - b.width / 2, b.offset + b.width / 2]) { const p = P(a.sad - 45, l), q = P(a.sad + 35, l); seg(p[0], p[1], q[0], q[1]); }
      g.setLineDash([5, 4]); { const p = P(a.sad - 45, 0), q = P(a.sad + 35, 0); seg(p[0], p[1], q[0], q[1]); } g.setLineDash([]);
      if (b.wedge) { const p = P(a.sad - 20, b.offset - b.width / 2), q = P(a.sad - 20, b.offset + b.width / 2); g.lineWidth = 3; seg(p[0], p[1], q[0], q[1]); }
      g.globalAlpha = 1;
      const hp = S.toScreen(handlePos(b)[0], handlePos(b)[1]); g.fillStyle = LAMP; g.beginPath(); g.arc(hp[0], hp[1], R, 0, TAU); g.fill();
      if (sel) { g.strokeStyle = DARK; g.lineWidth = 5; g.beginPath(); g.arc(hp[0], hp[1], R + 3, 0, TAU); g.stroke(); g.strokeStyle = PICK; g.lineWidth = 2; g.beginPath(); g.arc(hp[0], hp[1], R + 3, 0, TAU); g.stroke(); }
      S.text(String(i + 1), hp[0], hp[1] + 0.5, { size: 12, color: DARK, align: 'center', baseline: 'middle', halo: false, weight: 700 });
      const up = hp[1] - R - 9 - px(12) > p0[1];
      S.text(fmt.fix(b.gantry, b.gantry % 1 ? 1 : 0) + '°', hp[0], up ? hp[1] - R - 8 : hp[1] + R + 6 + px(12), { size: 12, color: LAMP, align: 'center', mono: true });
      const q = S.toScreen(b.iso[0], b.iso[1]); g.lineWidth = 1.5; g.strokeStyle = LAMP; seg(q[0] - 6, q[1], q[0] + 6, q[1]); seg(q[0], q[1] - 6, q[0], q[1] + 6);
    });
    // profile line, prescription point and probe
    const pr = st.prof, a0 = S.toScreen(pr[0], pr[1]), a1 = S.toScreen(pr[2], pr[3]);
    g.setLineDash([6, 4]); g.strokeStyle = DATUM; g.lineWidth = 1.2; seg(a0[0], a0[1], a1[0], a1[1]); g.setLineDash([]);
    [[a0, 'A'], [a1, 'B']].forEach(p => { g.beginPath(); g.arc(p[0][0], p[0][1], px(8), 0, TAU); g.fillStyle = tok('--screen-3'); g.fill(); g.strokeStyle = DATUM; g.lineWidth = 1.2; g.stroke(); S.text(p[1], p[0][0], p[0][1] + 0.5, { size: 12, color: INK, align: 'center', baseline: 'middle', halo: false, weight: 700 }); });
    if (st.rx.mode === 'point') { const q = S.toScreen(st.rx.pt[0], st.rx.pt[1]); g.strokeStyle = SC.target; g.lineWidth = 1.6; g.beginPath(); g.arc(q[0], q[1], 6, 0, TAU); g.moveTo(q[0] - 10, q[1]); g.lineTo(q[0] + 10, q[1]); g.moveTo(q[0], q[1] - 10); g.lineTo(q[0], q[1] + 10); g.stroke(); }
    if (V.hover) { const q = S.toScreen(V.hover[0], V.hover[1]); g.strokeStyle = DATUM; g.globalAlpha = 0.75; g.lineWidth = 1; seg(q[0] - 8, q[1], q[0] + 8, q[1]); seg(q[0], q[1] - 8, q[0], q[1] + 8); g.globalAlpha = 1; }
    // orientation and scale bar
    S.text('A', (L0 + R0) / 2, T0 + px(12) + 2, { size: 12, align: 'center', color: INK }); S.text('P', (L0 + R0) / 2, B0 - 6, { size: 12, align: 'center', color: INK });
    S.text('R', L0 + 8, (T0 + B0) / 2 + px(26), { size: 12, color: INK }); S.text('L', R0 - 8, (T0 + B0) / 2 + px(26), { size: 12, align: 'right', color: INK });
    S.scaleBar({ x: L0 + 12, y: B0 - 14, maxPx: 90 });
    g.restore();
    // the image ends in a one-pixel edge, so its black does not run into the stage
    g.strokeStyle = LINE; g.lineWidth = 1; g.strokeRect(Math.round(p0[0]) + 0.5, Math.round(p0[1]) + 0.5, Math.round(pw) - 1, Math.round(phh) - 1);
    // the colour bar: beside the image, else lying in the free band under or over it; on a plate over the image only when the picture is
    // zoomed in and no part of the stage is free
    if (sh.kind !== 'none' && st.show.wash && (sh.kind === 'dose' || sh.kind === 'diff')) {
      const none = st.rx.mode === 'none', pct = st.show.pct, Rg = st.cmp.range / 100 * sh.ref;
      const B = sh.kind === 'diff' ? { map: 'diff', a: 'B − A', b: 'cGy', min: -Rg, max: Rg, ticks: [-Rg, 0, Rg].map(v => +v.toPrecision(3)) }
        : pct ? { map: 'dose', a: 'Dose', b: none ? '% max' : '% Rx', min: 0, max: DOSE_TOP * 100, ticks: [0, 25, 50, 75, 100] }
          : { map: 'dose', a: 'Dose', b: 'cGy', min: 0, max: DOSE_TOP * sh.ref, ticks: [0, 0.25, 0.5, 0.75, 1].map(f => +(f * sh.ref).toPrecision(3)) };
      const need = barSide(), band = barBand(), side = S.w - p1[0] >= need - 1, under = S.h - B0 >= band - 1, over = T0 >= band - 1;
      if (!side && (under || over)) {
        const y = under ? B0 + 9 : T0 - px(12) - 22, x0 = L0 + S.text(B.a + ', ' + B.b, L0, y + 5, { size: 12, halo: false, color: INK, baseline: 'middle' }) + px(16), w = R0 - px(16) - x0;
        S.colorBar(ui.colormap(B.map), { vertical: false, x: x0, y: y, w: w, h: 10, min: B.min, max: B.max, ticks: [] });
        B.ticks.forEach(v => S.text(fmt.sig(v, 3), x0 + w * (v - B.min) / (B.max - B.min), y + 12 + px(12), { size: 12, align: 'center', mono: true, halo: false, color: DIM }));
      } else {
        const bh = Math.max(56, Math.min(170, B0 - T0 - 2 * px(12) - 40)), by = T0 + 2 * px(12) + 16, right = side ? S.w - 4 : R0 - 6, bx = right - need + 8;
        if (!side) { g.fillStyle = tok('--screen-2'); g.fillRect(bx - 8, T0 + 6, need, bh + 2 * px(12) + 20); g.strokeStyle = LINE; g.strokeRect(bx - 7.5, T0 + 6.5, need - 1, bh + 2 * px(12) + 19); }
        S.text(B.a, bx, T0 + 8 + px(12), { size: 12, halo: false, color: INK }); S.text(B.b, bx, T0 + 9 + 2 * px(12), { size: 12, halo: false, color: DIM });
        S.colorBar(ui.colormap(B.map), { x: bx, y: by, w: 12, h: bh, min: B.min, max: B.max, ticks: B.ticks });
      }
    }
  }
  const barSide = () => ui.px(12) * 3.2 + 30, barBand = () => Math.round(ui.px(40));     // what the colour bar needs beside the image, and under or over it
  // the state of the picture in one sentence (its description, for speech)
  function describeSlice() {
    if (!V.ready) return 'The patient model is being drawn.';
    const r = RES.cur;
    if (!hasDose(r)) return 'Transverse slice of ' + phOf().name + ' with ' + st.beams.length + (st.beams.length === 1 ? ' beam' : ' beams') + ' and no dose yet.';
    const n = numbers(), t = n.t, sh = shown();
    return 'Transverse slice of ' + phOf().name + ' with the dose from ' + st.beams.length + (st.beams.length === 1 ? ' beam' : ' beams') + '. Maximum dose ' + fx1(n.max) + ' cGy' + (t ? ', target mean ' + fx1(t.mean) + ' cGy' : '') + '. Beam ' + (st.sel + 1) + ' is selected, gantry ' + fx1(selBeam().gantry, 0) + ' degrees.' + (sh.c ? ' Comparing: ' + sh.name + '.' : '');
  }
  function renderProbe() {
    if (!V.probe) return;
    const p = V.hover;
    V.probe.parentNode.classList.toggle('is-probing', !!p);
    if (!p) { V.probe.textContent = ''; return; }
    const G = calcGrid(), sh = shown(), pr = probe(G, sh.kind === 'dose' && sh.arr && sh.grid === G ? sh.arr : null, p[0], p[1]);
    if (!pr) { V.probe.textContent = 'Outside the phantom'; return; }
    const D = dispGrid(), j = cellAt(D, p[0], p[1]), hu = j >= 0 ? D.hu[j] : pr.hu;
    let t = '';
    if (sh.kind !== 'none' && sh.arr && !compareOn()) {
      const v = sample(sh.arr, sh.grid, p[0], p[1]);
      t = 'dose ' + fx1(v) + ' cGy' + (st.rx.mode !== 'none' ? ' (' + fx1(100 * v / st.rx.dose) + '% of Rx)' : '') + '  |  ';
    } else if (sh.kind !== 'none' && sh.arr) t = (sh.kind === 'gamma' ? 'gamma ' + fmt.sig(sample(sh.arr, sh.grid, p[0], p[1]), 3) : (sh.kind === 'diff' ? 'B minus A ' : 'dose ') + fx1(sample(sh.arr, sh.grid, p[0], p[1])) + ' cGy') + '  |  ';
    V.probe.textContent = t + 'x ' + fx1(p[0]) + ', y ' + fx1(p[1]) + ' cm  |  CT ' + hu + ' HU  |  density ' + fmt.fix(pr.red, 2) + ' (' + pr.mat + ')' + (pr.struct ? '  |  ' + pr.struct : '');
  }

  // ---------- pointer and keyboard on the slice (the kit's stage gives world positions in cm and takes a drag on true) ----------
  const inSlice = w => { const ph = phOf(); return [clamp(w[0], 0, ph.w), clamp(w[1], 0, ph.h)]; };
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  function segDist(p, a, b) { const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy, t = L ? clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L, 0, 1) : 0; return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); }
  // what lies under the pointer; reach: at least so many screen pixels (as cm), so a small picture can still be taken hold of
  function pick(p) {
    const cm = n => { const one = V.st && V.st.len ? V.st.len(1) : 0; return one > 0 ? n / one : 0; }, near = (q, r, n) => dist(p, q) < Math.max(r, cm(n));
    for (let k = 0; k < st.beams.length; k++) { const i = (st.sel + k) % st.beams.length; if (near(handlePos(st.beams[i]), 0.9, 14)) return { kind: 'gantry', i: i }; }
    if (near(st.prof.slice(0, 2), 0.7, 12)) return { kind: 'p0' };
    if (near(st.prof.slice(2), 0.7, 12)) return { kind: 'p1' };
    if (near(selBeam().iso, 0.7, 12)) return { kind: 'iso' };
    if (st.rx.mode === 'point' && near(st.rx.pt, 0.7, 12)) return { kind: 'rx' };
    if (segDist(p, st.prof.slice(0, 2), st.prof.slice(2)) < Math.max(0.35, cm(6))) return { kind: 'pline', from: p.slice(), orig: st.prof.slice() };
    return null;
  }
  function setGantryFromPoint(i, p) {
    const b = st.beams[i], dx = p[0] - b.iso[0], dy = p[1] - b.iso[1];
    if (Math.hypot(dx, dy) < 0.3) return;
    let g = Math.atan2(dx, -dy) / RAD;
    g = V.shift ? Math.round(g / 5) * 5 : Math.round(g);
    b.gantry = ((g % 360) + 360) % 360;
  }
  function pointer(kind, w, ev) {
    ensure();
    if (!V.ready) return false;
    if (kind === 'leave') { V.hover = null; V.dirty = true; schedule(); return false; }
    const p = inSlice(w); V.hover = p; V.shift = !!ev.shiftKey; V.dirty = true;
    if (kind === 'down') return pointerDown(p, ev);
    if (kind === 'move' && V.drag) pointerDrag(p, ev);
    if (kind === 'up') { const d = V.drag; V.drag = null; if (d) { BL.store.set('tps', st); if (d.kind === 'edit') redo('structs'); } }
    schedule();
    return false;
  }
  function pointerDown(p, ev) {
    if (V.cv.focus) { try { V.cv.focus({ preventScroll: true }); } catch (e) { /* the drag still works */ } }
    V.drag = null; schedule();
    if (st.tool === 'wl') { V.drag = { kind: 'wl', x: ev.clientX || 0, y: ev.clientY || 0, w: wlOf() }; return true; }
    if (st.tool === 'point') { st.rx.pt = p.map(v => Math.round(v * 20) / 20); if (st.rx.mode === 'none') st.rx.mode = 'point'; changed(); redo('rx'); return true; }
    if (st.tool === 'edit') {
      const pr = probe(calcGrid(), null, p[0], p[1]), s = pr && calcGrid().structs.find(q => q.name === pr.struct);
      if (s && !s.all && phOf().shapes.some(q => q[6] === s.id)) { V.drag = { kind: 'edit', id: s.id, from: p.slice(), e0: Object.assign({ dx: 0, dy: 0, s: 1 }, st.edits[s.id]) }; return true; }
      return empty(ev);
    }
    const hit = pick(p);
    if (hit) { V.drag = hit; if (hit.kind === 'gantry') { const other = st.sel !== hit.i; st.sel = hit.i; setGantryFromPoint(hit.i, p); changed(); if (other) redo('beam'); syncAll(); } return true; }
    return empty(ev);
  }
  const zoomedIn = () => !!(V.st && V.st.zoomed && V.st.zoomed());
  // an empty place moves the picture once it is zoomed in. On a phone the page has to scroll over the picture, so the kit's own pan is off
  // there and the drag is taken here
  function empty(ev) {
    if (!zoomedIn()) return true;
    if (V.pans) return false;
    V.drag = { kind: 'view', x: ev.clientX || 0, y: ev.clientY || 0, vx: V.st.view.x, vy: V.st.view.y };
    return true;
  }
  function pointerDrag(p, ev) {
    const d = V.drag, ph = phOf();
    if (d.kind === 'view') { V.st.view.x = d.vx + (ev.clientX || 0) - d.x; V.st.view.y = d.vy + (ev.clientY || 0) - d.y; V.st.redraw(); return; }
    if (d.kind === 'gantry') setGantryFromPoint(d.i, p);
    else if (d.kind === 'iso') { const b = selBeam(), dx = p[0] - b.iso[0], dy = p[1] - b.iso[1]; for (const q of st.beams) if (q === b || st.linkIso) { q.iso = [clamp(q.iso[0] + dx, 1, ph.w - 1), clamp(q.iso[1] + dy, 1, ph.h - 1)]; } }
    else if (d.kind === 'p0') { st.prof[0] = p[0]; st.prof[1] = p[1]; }
    else if (d.kind === 'p1') { st.prof[2] = p[0]; st.prof[3] = p[1]; }
    else if (d.kind === 'pline') { const dx = p[0] - d.from[0], dy = p[1] - d.from[1], o = d.orig; st.prof = [clamp(o[0] + dx, 0, ph.w), clamp(o[1] + dy, 0, ph.h), clamp(o[2] + dx, 0, ph.w), clamp(o[3] + dy, 0, ph.h)]; }
    else if (d.kind === 'rx') st.rx.pt = [p[0], p[1]];
    else if (d.kind === 'edit') { st.edits[d.id] = Object.assign({}, d.e0, { dx: d.e0.dx + p[0] - d.from[0], dy: d.e0.dy + p[1] - d.from[1] }); }
    else if (d.kind === 'wl') { st.wl = 'custom'; st.wlc = [clamp(d.w[0] + ((ev.clientX || 0) - d.x) * 6, 20, 6000), clamp(d.w[1] - ((ev.clientY || 0) - d.y) * 6, -1000, 3000)]; }
    changed(); syncAll();
  }
  function turnBeam(by) { const b = selBeam(); b.gantry = (((b.gantry + by) % 360) + 360) % 360; changed(); syncAll(); }
  function stageKey(ev) {
    ensure();
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return false;   // Ctrl and Enter is the page's own Calculate (the kit's primary)
    // magnified, the plain arrows move the picture and Shift with an arrow turns the beam
    if (/^Arrow/.test(ev.key) && !ev.shiftKey && V.st.view.k > 1.0001) {
      if (V.pans) return false;                                // the kit moves it
      const v = V.st.view, d = { ArrowLeft: [24, 0], ArrowRight: [-24, 0], ArrowUp: [0, 24], ArrowDown: [0, -24] }[ev.key];
      v.x += d[0]; v.y += d[1]; V.st.redraw(); return true;
    }
    if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') { turnBeam((ev.key === 'ArrowLeft' ? -1 : 1) * (ev.shiftKey ? 5 : 1)); return true; }
    if (ev.key === 'Enter') { doCalc(); return true; }
    return false;
  }

  // ---------- running a calculation from the page ----------
  // The frame is shown first: a run line starts, two frames pass (one when motion is reduced) and only then the work begins.
  function afterPaint(fn) {
    const root = V.root, go = () => { if (V.root === root && root) fn(); };
    if (ui.reduced()) requestAnimationFrame(go); else requestAnimationFrame(() => requestAnimationFrame(go));
  }
  function doCalc() {
    ensure();
    if (mc || pending || V.job || !V.wb) return;
    const isMC = st.algo === 'mc';
    pending = true; V.stopped = false;
    V.wb.busy(true, { label: isMC ? 'Monte Carlo calculation' : 'Calculation', lamp: 'Calculating' });
    renderStatus();
    afterPaint(() => {
      if (!pending) return;
      if (isMC) { pending = false; startMC(); if (mc) { renderStatus(); V.dirty = true; schedule(); return; } }
      else { try { runAnalytic(); } finally { pending = false; } }
      finish();
    });
  }
  function doStop() { if (pending) { pending = false; V.wb.busy(false, { done: false }); renderStatus(); return; } V.stopped = true; stopMC(); if (RES.cur && !RES.cur.error && !(RES.cur.histories > 0)) dropEmpty(); else finish(); }
  // stopped before the first history: there is no result to keep
  function dropEmpty() { const i = RES.list.indexOf(RES.cur); if (i >= 0) RES.list.splice(i, 1); RES.cur = null; V.num = null; if (document.activeElement === V.stopBtn && V.calcBtn.focus) V.calcBtn.focus(); V.wb.busy(false, { done: false }); ui.announce('Stopped before the first history: no dose to show.'); updateNumbers(); draw(); updateCharts(); renderStatus(); renderLegend(); }
  // the run is over: the numbers and the pictures first, then one sentence (the kit says it), then the parts that show results
  function finish() {
    renderBanner(); updateNumbers(); draw(); updateCharts();
    const r = RES.cur, ok = hasDose(r) && !r.error, say = ok ? resultSentence(r) : 'The calculation failed: ' + ((r && r.error) || 'no dose was returned') + '.';
    V.wb.words(ok ? say : null);
    if (document.activeElement === V.stopBtn && V.calcBtn.focus) V.calcBtn.focus();
    V.wb.busy(false, ok ? { say: say } : { done: false });
    if (!ok) ui.announce(say);
    renderStatus(); renderLegend(); redo('rx');
    if (V.wtab === 'compare' || V.wtab === 'summary') renderWork();
    V.dirty3d = true; schedule();
  }
  function resultSentence(r) {
    const n = numbers(), G = r.grid, tgt = n.tgt, t = n.t, rx = st.rx.mode !== 'none' ? st.rx.dose : NaN, pc = v => ' (' + fx1(100 * v / rx) + '% of the prescription)', mx = n.max;
    return (r.stopped ? 'Stopped at ' + fmt.count(r.histories) + ' histories. ' : '') + 'Maximum dose ' + fmt.sig(mx, 4) + ' cGy' + (isFinite(rx) ? pc(mx) : '') + (t ? '; ' + tgt.name.replace(/ \(.*$/, '').toLowerCase() + ' D95 ' + fmt.sig(t.d(95), 4) + ' cGy' + (isFinite(rx) ? pc(t.d(95)) : '') : '') + '. ' + algoName(r.algo).replace(/ \(.*$/, '') + ' on a ' + fmt.sig(G.h * 10, 3) + ' mm grid' + (r.algo === 'mc' && uncMean(r) > 0 ? ', ' + fmt.fix(100 * uncMean(r), 1) + '% noise' : '') + '.';
  }
  function schedule() { if (V.root && !V.raf) V.raf = requestAnimationFrame(frame); }
  // the Monte Carlo is the trainee's own run, not motion: its steps go on while motion is paused or reduced
  function frame() {
    V.raf = 0;
    if (!V.root || !V.ready) return;
    let more = false;
    if (mc) {
      const target = effective(st.beams[0].beam), all = mc.parts.length * target.mcHist;
      stepMC(); V.dirty = true; V.tick++; more = true;
      if (!mc) { finish(); more = false; }
      else {
        const r = mc.r, u = uncMean(r);                      // the run ends at the histories or at the noise asked for, whichever comes first
        V.wb.busy(true, { value: 100 * clamp(Math.max(r.histories / all, u > 0 ? Math.pow(target.mcUnc / 100 / u, 2) : 0), 0, 1), max: 100 });
        renderStatus(); if (V.tick % 6 === 0) V.chartsDirty = true;
      }
    }
    if (V.dirty) draw();
    if (V.chartsDirty) { V.chartsDirty = false; updateNumbers(); updateCharts(); V.dirty3d = true; }
    if (V.dirty3d) { V.dirty3d = false; if (V.v3d) { try { V.v3d.update(); } catch (e) { console.error(e); } } }
    if (more) schedule();
  }
  // everything that follows a change of the plan, the phantom or the model (while a drag goes on the plan is saved at its end)
  function changed() {
    if (!V.drag) BL.store.set('tps', st);
    sigNow = jobSig();
    if (!V.root) return;
    renderBanner(); renderStatus(); renderLegend(); updateBeamList();
    if (status() === 'stale') V.wb.words(null);
    V.dirty = true; V.chartsDirty = true; schedule();
  }
  const runAll = list => { for (const f of list || []) { try { f(); } catch (e) { /* a field that is no longer on the page */ } } };
  function syncAll() { for (const k of Object.keys(V.parts)) runAll(V.parts[k].sync); runAll(V.syncW); runAll(V.syncT); }

  // ---------- the dock's blocks: built one by one, and built again one by one with the focus kept ----------
  function withSync(list, fn) { const prev = V.sync; V.sync = list; try { return fn(); } finally { V.sync = prev; } }
  function part(name, build) { const p = V.parts[name] = { body: h('div', { class: 'stack', id: 'tps-part-' + name }), sync: [], build: build }; return p.body; }
  function redo() {
    const names = Array.from(arguments);
    if (!V.root || !V.ready) return;
    ui.keepFocus(() => { for (const n of names) { const p = V.parts[n]; if (!p) continue; BL.clear(p.body); p.sync = []; const kids = withSync(p.sync, p.build); for (const k of Array.isArray(kids) ? kids : [kids]) if (k) p.body.appendChild(k); } });
  }
  const DOCK = ['beams', 'beam', 'rx', 'patient', 'structs', 'display', 'lines'];
  function redoAll() { renderTask(); redo.apply(null, DOCK); renderWork(); }

  // ---------- small widgets (kit controls that follow the state) ----------
  const follow = (el, get) => { V.sync.push(() => { if (el.input && document.activeElement === el.input) return; el.set(get()); }); return el; };
  function numField(id, label, unit, get, set, o) {
    o = o || {};
    return follow(ui.number({ id: id, label: o.bare ? null : label, ariaLabel: o.bare ? label : null, unit: unit, value: get(), min: o.min, max: o.max, step: o.step || 1, empty: o.empty, help: o.help, format: o.format, onChange: v => set(v) }), get);
  }
  const tick = (id, label, get, set, help) => follow(ui.toggle({ id: id, label: label, check: true, value: !!get(), help: help, onChange: v => set(v) }), () => !!get());
  const selectOf = (id, items, get, set, label) => follow(ui.select({ id: id, label: label, items: items, value: String(get()), onChange: v => set(String(v)) }), () => String(get()));
  const segOf = (id, items, get, set, label) => follow(ui.seg({ id: id, label: label, items: items, value: get(), size: 'small', onChange: v => set(v) }), get);
  const swatch = col => { const i = h('i', { class: 'tps-sw', 'aria-hidden': 'true' }); i.style.setProperty('--c', col); return i; };      // a colour of the drawing: data, set once as --c
  const named = s => h('span', { class: 'tps-name' }, swatch(s.col), h('span', { text: s.name }));
  const small = (text, id) => h('p', { class: 'small muted', id: id || null, text: text });
  const two = kids => h('div', { class: 'tps-two' }, kids);
  const btn = (id, label, onClick, o) => ui.button(Object.assign({ id: id, label: label, size: 'small', onClick: onClick }, o));

  // ---------- banners, status and legend ----------
  // the state of the result: a chip once there is a result; without one, and during a run, the workbench's own lamp speaks
  function statusInfo() {
    const s = status(), M = { current: ['Up to date', 'good'], stale: ['Out of date: settings changed', 'warn'], error: ['Calculation failed', 'bad'] };
    return { s: s, chip: M[s] ? { text: M[s][0], kind: M[s][1] } : null };
  }
  // the button that calculates: on a phone it is the Run of the bottom bar
  const runWord = () => (ui.tier && ['compact', 'medium'].indexOf(ui.tier()) >= 0 ? 'Run' : 'Calculate');
  // the status line under the pictures: what was calculated, or what lies under the pointer, and the state of the result as a chip
  function renderStatus() {
    if (!V.root) return;
    const si = statusInfo(), r = RES.cur, busy = si.s === 'running' || si.s === 'calculating', key = si.chip ? si.chip.text : '';
    if (V.chipKey !== key) {
      V.chipKey = key;
      const line = V.wb.status(V.line, { chip: si.chip }), chip = si.chip && line.querySelector('.chip'); if (chip) chip.id = 'tps-status';
    }
    const mcOn = si.s === 'running' || (si.s === 'calculating' && st.algo === 'mc');
    if (V.stopBtn.hidden === mcOn) V.stopBtn.hidden = !mcOn;
    // the first part is always shown; on a phone the second is left to the tiles, so the picture keeps its height
    let first = '', more = '', hint = '';
    if (si.s === 'running') first = 'Monte Carlo: ' + fmt.count(r.histories) + ' histories' + (uncMean(r) > 0 ? ', ' + fmt.fix(100 * uncMean(r), 1) + '% noise' : '');
    else if (busy) first = '';
    else if (r && r.error) first = r.error;
    else if (compareOn()) { const p = pairOf(); if (p) { first = 'A: ' + p[0].label + '  |  B: ' + p[1].label; more = st.cmp.mu === 'norm' ? 'each normalised' : 'monitor units as entered'; } else first = NEED_TWO; }
    else if (hasDose(r)) {
      first = r.label;
      const m = [];
      if (r.algo === 'mc') m.push((/stopped at/.test(r.label) ? '' : fmt.count(r.histories) + ' histories, ') + (uncMean(r) > 0 ? fmt.fix(100 * uncMean(r), 1) + '% noise' : 'noise not known'));
      if (st.rx.mode !== 'none') m.push('normalised ×' + fmt.sig(normK(r), 4));
      more = m.join('  |  '); hint = 'Point at the slice to read it.';
    } else first = 'No dose yet. Press ' + runWord() + '.';
    const all = [first, more, hint].join('\n');
    if (V.infoKey === all) return;
    V.infoKey = all; BL.clear(V.sInfo);
    if (first) V.sInfo.appendChild(document.createTextNode(first));
    if (more) V.sInfo.appendChild(h('span', { class: 'tps-more', text: '  |  ' + more }));
    if (hint) V.sInfo.appendChild(h('span', { class: 'tps-hint', text: '  |  ' + hint }));
  }
  function renderLegend() {
    if (!V.legend) return;
    BL.clear(V.legend);
    const sh = V.ready ? shown() : { kind: 'none' }, say = t => V.legend.appendChild(h('span', { text: t }));
    if (sh.kind === 'diff') { say('Red: B higher than A. Blue: B lower. Full colour at ±' + st.cmp.range + '% of the maximum of A.'); return; }
    if (sh.kind === 'gamma') { say('Green: gamma at most 1 (passes). Yellow: up to 1.5. Red: above 1.5. Not shown: below the threshold.'); return; }
    if (sh.kind === 'none') { say('Isodose levels: ' + st.levels.join(', ') + '% of ' + (st.rx.mode === 'none' ? 'the maximum' : 'the prescription')); return; }
    const ref = sh.ref, pct = st.show.pct;
    st.levels.forEach(l => { const i = swatch(LV(l)); V.legend.appendChild(h('span', { class: 'tps-lv' }, i, pct ? l + '%' : fx1(l * ref / 100, 0))); });
    say(pct ? '100% = ' + fx1(ref, 0) + ' cGy' + (st.rx.mode === 'none' ? ' (the maximum)' : '') : 'cGy, absolute dose');
  }
  function renderBanner() {
    if (!V.banner) return;
    const ch = changes(), ct = curveEdited(), nred = Object.keys(st.red).length, key = JSON.stringify([isStandIn(), ch.map(c => [c.s.key, c.from, c.to]), ct, nred]);
    if (V.bannerKey === key) return;
    V.bannerKey = key;
    BL.clear(V.banner);
    if (isStandIn()) V.banner.appendChild(ui.callout('warn', 'The dose engines file is not loaded, so a simple ray-traced estimate is used and all four algorithms give the same answer.', { id: 'tps-standin', title: 'Stand-in engine.' }));
    if (ch.length || ct) {
      const names = ch.slice(0, 4).map(c => c.s.label + ' ' + valText(c.s, c.from) + ' → ' + valText(c.s, c.to));
      V.banner.appendChild(ui.callout('warn', [h('p', { text: (ch.length ? ch.length + (ch.length === 1 ? ' setting' : ' settings') : '') + (ch.length && ct ? ' and ' : '') + (ct ? 'the CT calibration curve' : '') + ' changed. Results are not those of the commissioned system.' }),
        names.length ? h('p', { class: 'small', text: names.join('; ') + (ch.length > 4 ? '; and ' + (ch.length - 4) + ' more' : '') }) : null,
        h('div', { class: 'row' }, btn('tps-banner-open', 'Open physics settings', () => showTab('admin')), btn('tps-banner-reset', 'Reset all to commissioned', resetAll))], { id: 'tps-modelbanner', title: 'Physics model differs from the commissioned model.' }));
    }
    if (nred) V.banner.appendChild(ui.callout('note', nred + (nred === 1 ? ' structure has' : ' structures have') + ' a density overridden under Structures and density.', { id: 'tps-redbanner' }));
    V.banner.hidden = !V.banner.firstChild;
  }
  function resetAll() {
    const a = document.activeElement, mine = a && a.id === 'tps-banner-reset';
    st.over = {}; st.ct = null; changed(); if (!V.root) return;
    syncAll(); if (V.wtab === 'admin') renderWork();
    if (mine && V.cv) V.cv.focus();
    ui.announce('Physics settings reset to the commissioned model.');
  }

  // ---------- the dock: beams ----------
  const beamText = (b, i) => (i + 1) + ': ' + b.beam + ', ' + fmt.fix(b.gantry, b.gantry % 1 ? 1 : 0) + '°, ' + fmt.sig(b.width, 3) + ' cm, ' + fmt.sig(b.mu, 4) + ' MU' + (b.wedge ? ', ' + b.wedge + '° wedge' : '');
  function selectBeam(i) { if (st.sel === i) return; st.sel = i; changed(); redo('beam'); if (V.wtab !== 'summary') renderWork(); }
  function updateBeamList() {
    const L = V.beamList; if (!L) return;
    if (L.children.length !== st.beams.length) {
      BL.clear(L);
      st.beams.forEach((b, i) => L.appendChild(h('div', { class: 'tps-beamrow' },
        ui.button({ id: 'tps-beam-' + i, label: ' ', size: 'small', pressed: false, class: 'tps-beampick', onClick: () => selectBeam(i) }),
        ui.button({ id: 'tps-beam-rm-' + i, label: 'Remove', size: 'small', kind: 'quiet', onClick: () => removeBeam(i) }))));
    }
    Array.from(L.children).forEach((row, i) => {
      const b = row.children[0], rm = row.children[1], t = beamText(st.beams[i], i);
      if (b.textContent !== t) b.setLabel(t);
      b.setPressed(i === st.sel); rm.setAttribute('aria-label', 'Remove beam ' + (i + 1)); rm.hidden = st.beams.length < 2;
    });
  }
  function plan(focusId) { changed(); redo('beams', 'beam'); renderWork(); if (focusId) { const e = BL.$(focusId); if (e && e.focus) e.focus(); } }
  function addBeam() {
    if (st.beams.length >= 8) { BL.toast('A plan can hold up to 8 beams here.'); return; }
    const b = selBeam(), n = newBeam(JSON.parse(JSON.stringify(b)));
    n.gantry = (b.gantry + 90) % 360; st.beams.push(n); st.sel = st.beams.length - 1; plan();
  }
  function removeBeam(i) { if (st.beams.length < 2) return; st.beams.splice(i, 1); st.sel = clamp(st.sel > i ? st.sel - 1 : st.sel, 0, st.beams.length - 1); plan('tps-beam-' + st.sel); }
  function arrange(kind) {
    const b = selBeam(), mk = (g, o) => newBeam(Object.assign(JSON.parse(JSON.stringify(b)), { gantry: g, wedge: 0, wedgeDir: 1 }, o || {}));
    let list;
    if (kind === 'single') list = [mk(b.gantry)];
    else if (kind === 'opposed') list = [mk(0), mk(180)];
    else if (kind === 'box') list = [mk(0), mk(90), mk(180), mk(270)];
    else if (kind === 'wedged') { const w = b.wedge || 45; list = [mk(315, { wedge: w, wedgeDir: 1 }), mk(45, { wedge: w, wedgeDir: -1 })]; }
    else return;
    st.beams = list; st.sel = 0; plan();
  }
  function setIso(axis, v) { for (const q of st.beams) if (q === selBeam() || st.linkIso) q.iso[axis] = clamp(v, 0, phOf()[axis ? 'h' : 'w']); changed(); }

  // beam models grouped by vendor and machine (Generic, Varian, Elekta), from BL.machines; beams that belong to no machine come last
  function beamItems() {
    const models = ((BL.beams && BL.beams.list()) || []).filter(m => m.kind === 'photon'), used = {}, groups = [];
    const M = (BL.machines && BL.machines.list()) || [], order = { Generic: 0, Varian: 1, Elekta: 2 };
    M.slice().sort((a, b) => (order[a.vendor] === undefined ? 9 : order[a.vendor]) - (order[b.vendor] === undefined ? 9 : order[b.vendor])).forEach(mc => {
      const items = models.filter(m => (mc.beams || []).indexOf(m.id) >= 0).map(m => [m.id, m.name + ' (' + m.id + ')']);
      items.forEach(i => { used[i[0]] = true; });
      if (items.length) groups.push({ group: (mc.vendor === 'Generic' ? 'Generic' : mc.vendor) + ' · ' + mc.model, items: items });
    });
    const rest = models.filter(m => !used[m.id]).map(m => [m.id, m.name + ' (' + m.id + ')']);
    if (rest.length) groups.push(groups.length ? { group: 'Other models', items: rest } : null);
    return groups.length ? groups.filter(Boolean) : rest;
  }
  const hasNamed = () => !!(BL.machines && BL.machines.list().some(m => m.vendor !== 'Generic' && (m.beams || []).length));
  // One longer piece of work behind the run line (a fit, the commissioning check, a comparison with own data): the frame is
  // painted first, then work() runs, then after(result, error) shows it.
  function job(label, by, work, after) {
    if (mc || pending || V.job || !V.wb) return false;
    V.job = label; V.wb.busy(true, { label: label, by: by || undefined });
    renderStatus();
    afterPaint(() => {
      let r = null, err = null;
      try { r = work(); } catch (e) { err = e; }
      V.job = null; after(r, err); renderStatus();
    });
    return true;
  }
  // the first use of a beam builds its commissioning (a fit of the model to the beam data): it is done here, where the page says so
  const isFitted = id => !eng().fitted || eng().fitted(id);
  let fitting = null;
  function setBeamModel(v) {
    const apply = () => { fitting = null; for (const q of st.beams) if (q === selBeam() || st.linkIso) q.beam = v; changed(); syncAll(); if (V.wtab === 'admin' || V.wtab === 'comm') renderWork(); };
    if (isFitted(v) || isStandIn()) { apply(); return; }
    fitting = { id: v };
    const on = job('Commissioning ' + v, V.calcBtn, () => { eng().defaults(v); }, () => {
      const mine = fitting && fitting.id === v;
      V.wb.busy(false, { done: false });
      if (mine) { apply(); ui.announce('The dose model is fitted to the data of ' + v + '.'); }
    });
    if (!on) apply();
  }

  function beamsPart() {
    V.beamList = h('div', { class: 'stack tps-beamlist', id: 'tps-beamlist' }); updateBeamList();
    return [V.beamList, ui.button({ id: 'tps-beam-add', label: 'Add beam', size: 'small', onClick: addBeam }),
      selectOf('tps-arr', [['', 'Choose'], ['single', 'Single beam'], ['opposed', 'Opposed pair'], ['box', 'Four-field box'], ['wedged', 'Wedged pair at right angles']], () => '', v => { if (v) arrange(v); }, 'Arrangement')];
  }
  function beamPart() {
    const b = () => selBeam();
    return [selectOf('tps-b-model', beamItems(), () => (fitting ? fitting.id : b().beam), v => setBeamModel(v), 'Beam model'),
      follow(ui.slider({ id: 'tps-b-gantry', label: 'Gantry angle', unit: 'deg', min: 0, max: 359, step: 1, value: Math.round(b().gantry) % 360, help: 'IEC 61217: 0 degrees enters from the top of the picture, 90 from the right, 180 from below and 270 from the left. Drag the numbered handle on the picture, or use the arrow keys with the picture selected.', onChange: v => { b().gantry = ((v % 360) + 360) % 360; changed(); syncAll(); } }), () => Math.round(b().gantry) % 360),
      two([numField('tps-b-isox', 'Isocentre x', 'cm', () => b().iso[0], v => setIso(0, v), { step: 0.1 }),
        numField('tps-b-isoy', 'Isocentre y', 'cm', () => b().iso[1], v => setIso(1, v), { step: 0.1 }),
        numField('tps-b-width', 'Field width', 'cm', () => b().width, v => { b().width = clamp(v, 0.5, 40); changed(); }, { step: 0.5, min: 0.5, max: 40 }),
        numField('tps-b-off', 'Asymmetric offset', 'cm', () => b().offset, v => { b().offset = clamp(v, -15, 15); changed(); }, { step: 0.5, min: -15, max: 15 }),
        numField('tps-b-mu', 'Monitor units', 'MU', () => b().mu, v => { b().mu = clamp(v, 0, 5000); changed(); }, { step: 1, min: 0, max: 5000 }),
        numField('tps-b-bolus', 'Bolus', 'cm', () => b().bolus, v => { b().bolus = clamp(v, 0, 3); changed(); }, { step: 0.5, min: 0, max: 3 })]),
      selectOf('tps-b-wedge', [[0, 'Open'], [15, '15°'], [30, '30°'], [45, '45°'], [60, '60°']], () => b().wedge, v => { const had = !!b().wedge; b().wedge = +v; changed(); if (had !== !!b().wedge) redo('beam'); }, 'Wedge'),
      b().wedge ? segOf('tps-b-wdir', [[1, 'Higher angles', 'Towards higher gantry angles'], [-1, 'Lower angles', 'Towards lower gantry angles']], () => b().wedgeDir, v => { b().wedgeDir = +v; changed(); }, 'Thick end of the wedge') : null,
      tick('tps-linkiso', 'One isocentre for all beams', () => st.linkIso, v => { st.linkIso = v; if (v) for (const q of st.beams) q.iso = b().iso.slice(); changed(); })];
  }
  function rxPart() {
    const m = st.rx.mode, kOut = small('', 'tps-rx-note');
    const upd = () => { const r = RES.cur; kOut.textContent = st.rx.mode === 'none' ? 'Doses are shown as calculated for the monitor units entered.' : (hasDose(r) ? 'The picture and histograms are scaled by ×' + fmt.sig(normK(r), 4) + ' so that the chosen reference receives ' + fmt.fix(st.rx.dose, 0) + ' cGy. The monitor units are not changed unless you apply it.' : 'Calculate to see the normalisation factor.'); };
    upd(); V.sync.push(upd);
    return [numField('tps-rx-dose', 'Prescription dose', 'cGy', () => st.rx.dose, v => { st.rx.dose = clamp(v, 1, 10000); changed(); upd(); }, { step: 10, min: 1, max: 10000 }),
      selectOf('tps-rx-mode', [['none', 'Nothing (dose as calculated)'], ['point', 'A point'], ['min', 'Minimum of a structure'], ['mean', 'Mean of a structure']], () => st.rx.mode, v => { st.rx.mode = v; changed(); redo('rx'); }, 'Normalise to'),
      m === 'point' ? two([numField('tps-rx-x', 'Point x', 'cm', () => st.rx.pt[0], v => { st.rx.pt[0] = clamp(v, 0, phOf().w); changed(); upd(); }, { step: 0.1 }),
        numField('tps-rx-y', 'Point y', 'cm', () => st.rx.pt[1], v => { st.rx.pt[1] = clamp(v, 0, phOf().h); changed(); upd(); }, { step: 0.1 })]) : null,
      m === 'point' ? btn('tps-rx-iso', 'Use isocentre', () => { st.rx.pt = selBeam().iso.slice(); changed(); syncAll(); }) : null,
      m === 'min' || m === 'mean' ? selectOf('tps-rx-struct', calcGrid().structs.filter(s => !s.all).map(s => [s.id, s.name]), () => st.rx.struct, v => { st.rx.struct = v; changed(); upd(); }, 'Structure') : null,
      kOut,
      btn('tps-rx-apply', 'Scale monitor units to the prescription', () => { const r = RES.cur; if (st.rx.mode === 'none' || !hasDose(r)) { BL.toast('Calculate with a normalisation first.'); return; } const k = normK(r); for (const b of st.beams) b.mu = Math.round(b.mu * k * 10) / 10; changed(); syncAll(); })];
  }
  function displayPart() {
    const show = (k, label) => tick('tps-show-' + k, label, () => st.show[k], v => { st.show[k] = v; changed(); });
    // eight boxes, one for each level that can be drawn; an empty one is not used. While they are typed in, each box keeps its own number
    // (slots, never sorted): the levels are the sorted list of what the boxes hold. The boxes are put in order when the focus leaves them
    let slots = null, made = '';
    const boxes = () => { if (!slots || made !== st.levels.join()) { slots = Array.from({ length: 8 }, (z, i) => (st.levels[i] === undefined ? null : st.levels[i])); made = st.levels.join(); } return slots; };
    const setLevel = (i, v) => {
      boxes()[i] = v;
      const q = Array.from(new Set(slots.filter(x => x !== null && isFinite(x) && x > 0 && x < 1000))).sort((x, y) => y - x);
      if (q.length) st.levels = q;
      made = st.levels.join(); changed(); if (V.v3d) V.dirty3d = true;
    };
    const levels = h('div', { class: 'tps-four' }, [0, 1, 2, 3, 4, 5, 6, 7].map(i => numField('tps-level-' + (i + 1), 'Isodose level ' + (i + 1), '', () => boxes()[i], v => setLevel(i, v), { bare: true, step: 5, min: 1, max: 999, empty: true })));
    levels.addEventListener('focusout', ev => { if (ev.relatedTarget && levels.contains(ev.relatedTarget)) return; slots = null; setTimeout(() => { if (levels.isConnected) syncAll(); }, 0); });
    const wl = small('', 'tps-wl-now'), upd = () => { wl.textContent = 'Window ' + fmt.fix(wlOf()[0], 0) + ', level ' + fmt.fix(wlOf()[1], 0); };
    upd(); V.sync.push(upd);
    return [segOf('tps-units', [[true, '% of prescription'], [false, 'cGy']], () => st.show.pct, v => { st.show.pct = (v === true || v === 'true'); changed(); }, 'Legend units'),
      h('div', { class: 'stack tps-ticks' }, show('wash', 'Colour wash'), show('iso', 'Isodose lines'), show('structs', 'Structures'), show('beams', 'Beams'), show('voxels', 'Calculation grid')),
      h('div', { class: 'stack', id: 'tps-levels', role: 'group', 'aria-labelledby': 'tps-levels-label' }, h('p', { class: 'small', id: 'tps-levels-label', text: 'Isodose levels (% of the prescription, or of the maximum when there is no normalisation)' }),
        levels),
      segOf('tps-wl', Object.keys(WL).map(k => [k, WL[k][2]]), () => st.wl, v => { st.wl = v; changed(); upd(); }, 'CT display window'), wl];
  }
  // the histogram's structures (up to four) and the line of the profile
  function linesPart() {
    const box = h('div', { class: 'stack tps-ticks', role: 'group', 'aria-labelledby': 'tps-dvhpick-label', id: 'tps-dvhpick' }, h('p', { class: 'small', id: 'tps-dvhpick-label', text: 'Structures in the histogram, up to four' }));
    calcGrid().structs.filter(s => !s.all).forEach(s => box.appendChild(tick('tps-dvh-' + s.id, named(s), () => dvhIds().indexOf(s.id) >= 0, on => {
      let cur = dvhIds(); cur = on ? cur.concat([s.id]) : cur.filter(q => q !== s.id);
      if (cur.length > 4) cur = cur.slice(-4); if (!cur.length) cur = [s.id];
      st.dvh = cur; BL.store.set('tps', st); syncAll(); V.chartsDirty = true; schedule(); if (V.wtab === 'compare') renderWork();
    })));
    const end = (i, id, label) => numField(id, label, 'cm', () => +st.prof[i].toFixed(2), v => { st.prof[i] = clamp(v, 0, i % 2 ? phOf().h : phOf().w); changed(); }, { step: 0.5 });
    return [box, h('p', { class: 'small', text: 'Profile line, from A to B' }), two([end(0, 'tps-pa-x', 'A, x'), end(1, 'tps-pa-y', 'A, y'), end(2, 'tps-pb-x', 'B, x'), end(3, 'tps-pb-y', 'B, y')]),
      h('div', { class: 'row' }, btn('tps-line-axis', 'Along the beam axis', () => lineTo('axis')), btn('tps-line-across', 'Across the field', () => lineTo('across')))];
  }
  // the profile line set to the selected beam: down its axis from 2 cm above the surface, or across the field at the isocentre
  function lineTo(kind) {
    const b = selBeam(), a = beamAxes(b), ph = phOf(), inside = p => p[0] >= 0.5 && p[1] >= 0.5 && p[0] <= ph.w - 0.5 && p[1] <= ph.h - 0.5, round = v => Math.round(v * 20) / 20;
    const reach = (ux, uy, most) => { let d = 0; while (d + 0.1 <= most && inside([b.iso[0] + ux * (d + 0.1), b.iso[1] + uy * (d + 0.1)])) d += 0.1; return d; };
    let ux = a.ux, uy = a.uy, d0, d1;
    if (kind === 'axis') { const g = beamGeom(b, dispGrid()); d0 = reach(-ux, -uy, isFinite(g.depth) && g.depth > 0 ? g.depth + 2 : 60); d1 = reach(ux, uy, 60); }
    else { ux = a.vx; uy = a.vy; d0 = reach(-ux, -uy, b.width / 2 - b.offset + 4); d1 = reach(ux, uy, b.width / 2 + b.offset + 4); }
    const A = [b.iso[0] - ux * d0, b.iso[1] - uy * d0], B = [b.iso[0] + ux * d1, b.iso[1] + uy * d1];
    st.prof = (kind === 'across' && A[0] > B[0] ? B.concat(A) : A.concat(B)).map(round);
    changed(); syncAll();
  }

  // ---------- the dock: patient model ----------
  function setPhantom(id) {
    const d = fresh(id);
    stopMC(); RES.list.length = 0; RES.cur = null;
    Object.assign(st, { phantom: id, opts: {}, edits: {}, red: {}, beams: d.beams, sel: 0, rx: d.rx, prof: d.prof, dvh: null, preset: '', focus: [] });
    changed(); if (V.st) V.st.setWorld({ x1: phOf().w, y1: phOf().h }); redoAll();
  }
  function patientPart() {
    const ph = phOf(), sv = storedCurve();
    return [selectOf('tps-phantom', PH_ORDER.map(k => [k, PH[k].name]), () => st.phantom, v => setPhantom(v), 'Patient model'),
      small(ph.about, 'tps-about'),
      ph.option ? tick('tps-opt-' + ph.option[0], ph.option[1], () => !!st.opts[ph.option[0]], v => { st.opts[ph.option[0]] = v; changed(); redo('structs', 'lines', 'rx'); }) : null,
      selectOf('tps-calcgrid', [[0.1, '1 mm'], [0.2, '2 mm'], [0.25, '2.5 mm'], [0.5, '5 mm'], [1, '10 mm']], () => st.grid, v => { st.grid = +v; changed(); syncAll(); }, 'Calculation grid'),
      small('CT number to density: ' + (curveEdited() ? 'edited in the physics settings.' : sv ? 'the calibration saved by the CT simulator section.' : 'a typical curve (no calibration saved yet).'), 'tps-ctsrc')];
  }
  // one block for each structure: its area and density, a density typed over the one from the CT, and its place and size
  function structsPart() {
    const ph = phOf(), G = calcGrid();
    return [small('Move a structure with the Edit phantom tool or the offsets here (cm, picture axes), resize it with the size factor, or type a relative electron density to replace the density from the CT numbers (leave empty to use the CT).'),
      h('div', { class: 'stack', id: 'tps-structs' }, G.structs.map(s0 => {
        const id = s0.id, now = () => calcGrid().structs.find(q => q.id === id) || s0, shape = !s0.all && ph.shapes.some(q => q[6] === id), touched = () => !!st.edits[id] || st.red[id] !== undefined;
        const line = h('p', { class: 'small muted', id: 'tps-struct-now-' + id });
        const reset = btn('tps-reset-' + id, 'Reset', () => { delete st.edits[id]; delete st.red[id]; changed(); syncAll(); }, { kind: 'quiet' });
        const upd = () => { const s = now(); line.textContent = 'Area ' + fx1(s.area, 1) + ' cm², density ' + fmt.fix(s.red, 2) + (st.red[id] !== undefined ? ' (typed)' : ' (from the CT numbers)'); reset.hidden = !touched(); };
        reset.setAttribute('aria-label', 'Reset ' + s0.name);
        const ed = (key, label, unit, def, step, min, max) => numField('tps-' + (key === 's' ? 'sz' : key) + '-' + id, label, unit, () => (st.edits[id] && st.edits[id][key] !== undefined ? +(+st.edits[id][key]).toFixed(3) : def), v => { st.edits[id] = Object.assign({}, st.edits[id], { [key]: v }); changed(); syncAll(); }, { step: step, min: min, max: max });
        upd(); V.sync.push(upd);
        return ui.disclosure(named(s0), [line, two([numField('tps-red-' + id, 'Density, typed', '', () => (st.red[id] === undefined ? null : +st.red[id]), v => { if (v === null || !isFinite(v)) delete st.red[id]; else st.red[id] = clamp(v, 0, 5); changed(); syncAll(); }, { step: 0.01, min: 0, max: 5, empty: true }),
          shape ? ed('s', 'Size factor', '', 1, 0.05, 0.2, 4) : null, shape ? ed('dx', 'Move x', 'cm', 0, 0.1, -20, 20) : null, shape ? ed('dy', 'Move y', 'cm', 0, 0.1, -20, 20) : null]), reset],
        { id: 'tps-struct-' + id, open: touched() || id === ph.target });
      }))];
  }

  // ---------- analysis: physics settings (administrator) ----------
  function setOver(s, v) {
    if (!isFinite(v)) return;
    v = clamp(v, s.min, s.max);
    if (s.options || s.step >= 1) v = s.min + Math.round((v - s.min) / s.step) * s.step;
    v = +v.toPrecision(10);
    if (same(v, commissioned(selBeam().beam)[s.key])) delete st.over[s.key]; else st.over[s.key] = v;
    changed(); syncAll();
  }
  function groupsOf() {
    const E = eng(), list = settingsList(), order = [], titles = {};
    (E.GROUPS || []).forEach(g => { titles[g[0]] = g[1]; order.push(g[0]); });
    for (const s of list) if (order.indexOf(s.group) < 0) order.push(s.group);
    return order.map(k => ({ key: k, title: titles[k] || k, items: list.filter(s => s.group === k) })).filter(g => g.items.length);
  }
  function settingRow(s, pfx) {
    const cur = () => (st.over[s.key] !== undefined ? st.over[s.key] : commissioned(selBeam().beam)[s.key]), com = () => commissioned(selBeam().beam)[s.key];
    const row = h('div', { class: 'tps-set', id: pfx + 'row-' + s.key }), flag = h('span', { class: 'chip warn', text: 'changed', hidden: true }), unused = h('span', { class: 'chip', hidden: true });
    const comTxt = h('span', { class: 'small muted', id: pfx + 'com-' + s.key });
    const reset = ui.button({ id: pfx + 'r-' + s.key, label: 'Reset', kind: 'quiet', size: 'small', onClick: () => { delete st.over[s.key]; changed(); syncAll(); if (ctl.input && ctl.input.focus) ctl.input.focus(); } });
    reset.setAttribute('aria-label', 'Reset ' + s.label);
    const label = s.label + (s.unit && !s.options ? ' (' + s.unit + ')' : '');
    let ctl;
    if (s.options) ctl = ui.select({ id: pfx + 's-' + s.key, label: s.label, help: s.help, items: s.options.map(o => [o[0], o[1]]), value: String(cur()), onChange: v => setOver(s, +v) });
    else ctl = ui.slider({ id: pfx + 's-' + s.key, label: label, help: s.help, min: s.min, max: s.max, value: cur(), log: s.max / Math.max(s.min, 1e-9) >= 100 && s.min > 0, format: v => String(+(+v).toPrecision(5)), onChange: v => setOver(s, v) });
    const upd = () => {
      const c = cur(), m = com(), diff = !same(c, m);
      if (!(ctl.input && document.activeElement === ctl.input)) ctl.set(s.options ? String(c) : c);
      flag.hidden = !diff; reset.hidden = !diff;
      row.classList.toggle('changed', diff);
      const opt = s.options && s.options.find(o => same(o[0], m));
      comTxt.textContent = 'Commissioned: ' + (opt ? opt[1] : valText(s, m));
      const off = s.algos && s.algos.indexOf(st.algo) < 0;
      unused.hidden = !off; unused.textContent = off ? 'Not used by ' + algoName(st.algo) : '';
    };
    upd(); V.sync.push(upd);
    row.appendChild(ctl);
    row.appendChild(h('div', { class: 'row tps-set-foot' }, comTxt, flag, unused, reset));
    return row;
  }
  function ctEditor() {
    const box = h('div', { class: 'stack' }), body = h('div', { class: 'stack' });
    const setCurve = arr => { const c = arr.map(p => [+p[0], Math.max(0, +p[1])]).sort((a, b) => a[0] - b[0]); st.ct = JSON.stringify(c) === JSON.stringify(baseCurve()) ? null : c; changed(); redo('patient'); syncAll(); build(); };
    const edit = fn => { const q = curveNow().map(a => a.slice()); fn(q); setCurve(q); };
    function build() {
      ui.keepFocus(() => {
        BL.clear(body);
        const pts = curveNow();
        pts.forEach((p, i) => {
          const rm = ui.button({ id: 'tps-ct-rm-' + i, label: 'Remove', kind: 'quiet', size: 'small', onClick: () => edit(q => { q.splice(i, 1); }) });
          rm.setAttribute('aria-label', 'Remove point ' + (i + 1)); rm.hidden = pts.length < 3;
          body.appendChild(h('div', { class: 'row tps-ctrow' },
            ui.number({ id: 'tps-ct-hu-' + i, ariaLabel: 'CT number of point ' + (i + 1), unit: 'HU', value: p[0], step: 10, min: -1024, max: HU_MAX, onChange: v => edit(q => { q[i][0] = v; }) }),
            ui.number({ id: 'tps-ct-red-' + i, ariaLabel: 'Relative electron density of point ' + (i + 1), unit: 'rel. density', value: p[1], step: 0.01, min: 0, onChange: v => edit(q => { q[i][1] = v; }) }), rm));
        });
      });
    }
    V.ctBuild = build; build();
    box.appendChild(small('Each CT number is turned into a relative electron density by straight lines between these points. The saved calibration from the CT simulator section is used when there is one. A curve that is wrong in lung or bone changes every dose behind it.'));
    box.appendChild(body);
    box.appendChild(h('div', { class: 'row' }, btn('tps-ct-add', 'Add a point', () => edit(q => { const n = q.length, a = q[n - 2], b = q[n - 1]; q.splice(n - 1, 0, [(a[0] + b[0]) / 2, redOf((a[0] + b[0]) / 2, q)]); })),
      btn('tps-ct-reset', 'Reset the curve', () => { st.ct = null; changed(); redo('patient'); syncAll(); build(); })));
    return box;
  }
  // The published MLC values of a named machine (BL.machines), loaded into the two collimation settings the engines have.
  // Leaf width has no setting in this strip model: it is shown, not applied.
  function machineMlc(id) {
    const m = BL.machines && BL.machines.get(id), c = m && m.mlc;
    return c ? { machine: m, mlc: c } : null;
  }
  function loadMachineMlc(id) {
    ensure();
    const mm = machineMlc(id);
    if (!mm) return { applied: [], skipped: ['no MLC record for this machine'] };
    const applied = [], skipped = [], c = mm.mlc, T = settingsList().find(q => q.key === 'mlcT'), D = settingsList().find(q => q.key === 'dlg');
    if (T && typeof c.transmission === 'number') { setOver(T, c.transmission); applied.push('MLC transmission ' + c.transmission + ' %'); } else skipped.push('MLC transmission (not published for this machine)');
    if (D && typeof c.dlg === 'number') { setOver(D, c.dlg); applied.push('leaf-end offset ' + c.dlg + ' mm'); } else skipped.push('leaf-end offset (no value was read for this machine; the commissioned fit stays)');
    return { applied: applied, skipped: skipped, widthAtIso: c.widthAtIso, machine: mm.machine };
  }
  function machineBlock() {
    const list = ((BL.machines && BL.machines.list()) || []).filter(m => m.mlc), box = h('div', { class: 'stack', id: 'tps-machine-mlc' });
    if (!list.length) return null;
    const own = BL.machines.forBeam(selBeam().beam);
    const items = ['Generic', 'Varian', 'Elekta'].map(v => ({ group: v, items: list.filter(m => m.vendor === v).map(m => [m.id, m.vendor === 'Generic' ? m.model : m.model + ' (' + m.mlc.model + ')']) })).filter(g => g.items.length);
    if (!V.mm || !BL.machines.get(V.mm)) V.mm = own && own.mlc ? own.id : list[0].id;
    const out = h('div', { class: 'stack', id: 'tps-machine-out' });
    const show = () => {
      BL.clear(out);
      const m = BL.machines.get(V.mm), c = m && m.mlc; if (!c) return;
      const row = (k, v, unit) => ({ k: k, v: v === null || v === undefined ? 'not published' : v, u: v === null || v === undefined ? '' : unit });
      const rows = [row('MLC', c.model, ''), row('Leaf width at the isocentre', c.widthAtIso, 'cm'), row('Transmission', c.transmission, '%'), row('Leaf-end offset or dosimetric leaf gap', c.dlg, 'mm')];
      out.appendChild(ui.table({ id: 'tps-machine-table', caption: 'Published MLC values of ' + m.model, columns: [{ key: 'k', label: 'Published value', rowHeader: true }, { key: 'v', label: 'Value', num: true }, { key: 'u', label: 'Unit' }], rows: rows }));
      if (c.dlgNote) out.appendChild(small(c.dlgNote));
      out.appendChild(small('Leaf width is shown for reference: this strip model has no leaf-width setting. Sources: ' + (c.source || []).map(k => (BL.REFS && BL.REFS[k] && BL.REFS[k].cite ? BL.REFS[k].cite.split('.')[0] : k)).join('; ') + '.'));
    };
    box.appendChild(ui.select({ id: 'tps-mm-pick', label: 'Machine', items: items, value: V.mm, onChange: v => { V.mm = v; show(); } }));
    box.appendChild(h('div', { class: 'row' }, ui.button({ id: 'tps-mm-load', label: 'Load published MLC values', icon: 'download', size: 'small', onClick: () => { const r = loadMachineMlc(V.mm); BL.toast(r.applied.length ? 'Loaded: ' + r.applied.join(', ') + '.' : 'Nothing to load: ' + r.skipped.join('; ') + '.'); changed(); syncAll(); } })));
    box.appendChild(out); show();
    return box;
  }
  function adminTab() {
    const mb = machineBlock(), body = h('div', { class: 'stack tps-admin-body' },
      h('div', { class: 'row' }, ui.button({ id: 'tps-reset-all', label: 'Reset all to commissioned', size: 'small', onClick: resetAll }),
        h('span', { class: 'small muted', text: 'Commissioned values are for ' + selBeam().beam + '. Settings marked "not used" do not affect the algorithm chosen.' })));
    const cols = h('div', { class: 'tps-flow' }); body.appendChild(cols);
    if (mb) cols.appendChild(ui.group('Machine MLC values', mb, { collapsible: true, open: false, id: 'tps-group-machine' }));
    groupsOf().forEach((g, gi) => cols.appendChild(ui.group(g.title, g.items.map(s => settingRow(s, 'tps-')), { collapsible: true, open: gi < 2 || g.items.some(s => st.over[s.key] !== undefined), id: 'tps-group-' + g.key })));
    cols.appendChild(ui.group('CT calibration curve', ctEditor(), { collapsible: true, open: true, id: 'tps-group-ct' }));
    return h('div', { class: 'tps-admin', id: 'tps-admin' }, h('div', { class: 'tps-admin-bar' }, ui.icon('lock', { size: 18 }),
      h('b', { text: 'Administrator area: unlocked' }), h('span', { class: 'small', text: 'These settings are normally locked behind administrator rights. Change one and calculate again to see what it does.' })), body);
  }

  const sub = (title, body) => h('section', { class: 'tps-sub' }, h('h4', { text: title }), body);

  // ---------- your own measurements in the commissioning check ----------
  // A trainee brings measured depth doses, profiles or output factors for a beam (a table), and this page runs the
  // planning system's own calculation for the same set-up (a water phantom, the algorithm and the settings chosen
  // here) and compares them: differences, a one-dimensional gamma, and a pass or fail against this program's stated
  // teaching tolerances. Pure functions come first (they are on BL.tps.own for tests); the panel follows.
  const OWN_KINDS = [['dd', 'Depth dose'], ['prof', 'Profile'], ['of', 'Output factors']];
  const OWN_COLS = [{ id: 'pos', label: 'Depth, position or field size', match: /depth|pos|dist|off|field|size|^x|^y|^z/i, index: 0, units: [['cm', 1], ['mm', 0.1]] }, { id: 'dose', label: 'Reading (dose, signal or ratio)', match: /dose|signal|read|ion|rel|ratio|factor|value|%/i, index: 1 }];
  const OWN_TOL = { dd: 'Depth dose: 2% of the local dose from the depth of maximum, 10% in the build-up region. Profile: 2% of the axis dose in the field (3% shallower than 3 cm) and 3% outside it, with a 2 mm distance allowance in the penumbra. Output factors: 2% (5% where the calculation strip is under 1.5 cm wide, 7% under 1 cm; each square is calculated as the strip that has its dose at 10 cm depth, BM-GEOM-002).' };
  function ownInterp(pts, x) {
    const n = pts.length;
    if (!n || !(x >= pts[0][0] - 1e-9) || !(x <= pts[n - 1][0] + 1e-9)) return NaN;
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (pts[m][0] <= x) lo = m; else hi = m; }
    if (n === 1) return pts[0][1];
    const a = pts[lo], b = pts[hi];
    return b[0] === a[0] ? a[1] : a[1] + (x - a[0]) / (b[0] - a[0]) * (b[1] - a[1]);
  }
  // gamma of one reference point against an evaluated curve; dd in the units of y (already an absolute difference), dta in mm
  function gammaAt(x, y, evl, dd, dta) {
    const d = dta / 10; let best = Infinity;
    for (let k = -40; k <= 40; k++) {
      const dx = k * d / 20, ye = ownInterp(evl, x + dx);
      if (!(ye === ye)) continue;
      const g2 = (dx * 10 / dta) * (dx * 10 / dta) + ((ye - y) / dd) * ((ye - y) / dd);
      if (g2 < best) best = g2;
    }
    return Math.sqrt(best);
  }
  // gamma1D(ref, evl, { dd (% of norm), dta (mm), local, norm, cut (% of norm) }): one gamma per reference point (NaN where not evaluated)
  function gamma1D(ref, evl, o) {
    o = Object.assign({ dd: 3, dta: 2, local: false, cut: 0 }, o || {});
    let norm = o.norm; if (!(norm > 0)) { norm = 0; for (const p of ref) if (p[1] > norm) norm = p[1]; }
    return ref.map(p => {
      if (!(p[1] >= o.cut / 100 * norm)) return NaN;
      const dd = o.dd / 100 * (o.local ? Math.max(p[1], 1e-9) : norm), g = gammaAt(p[0], p[1], evl, dd, o.dta);
      return isFinite(g) ? g : NaN;
    });
  }
  function ownTable(res) {
    if (!res || res.kind !== 'table') throw new Error('Choose a table with a column of depth, position or field size and a column of readings.');
    let xs, ys;
    if (res.map && res.map.pos && res.map.dose) { xs = res.map.pos.values; ys = res.map.dose.values; }
    else { const unit = String(res.columns && res.columns[0] && res.columns[0].unit || '').toLowerCase(), f = unit === 'mm' ? 0.1 : 1; xs = (res.rows || []).map(r => +r[0] * f); ys = (res.rows || []).map(r => +r[1]); }
    const pts = [];
    for (let i = 0; i < xs.length; i++) { const x = +xs[i], y = +ys[i]; if (isFinite(x) && isFinite(y)) pts.push([x, y]); }
    pts.sort((a, b) => a[0] - b[0]);
    const out = []; for (const p of pts) { const q = out[out.length - 1]; if (q && Math.abs(q[0] - p[0]) < 1e-9) q[1] = (q[1] + p[1]) / 2; else out.push(p.slice()); }
    if (out.length < 4) throw new Error('At least four readings are needed; ' + out.length + ' were found.');
    return out;
  }
  // the strip (cm) with the dose of the square of this side at 10 cm depth, for this beam (the engines work on strips)
  function stripFor(side, beamId, ssd) { const E = eng(); if (!E.stripWidth) throw new Error('The dose engines file is not loaded, so this comparison is not available.'); return +E.stripWidth(side, beamId, ssd).toFixed(3); }
  function ownWater(beamId, width, ssd, algo, zmax) {
    const E = eng();
    if (isStandIn() || !E.waterJob) throw new Error('The dose engines file is not loaded, so this comparison is not available.');
    const eff = effective(beamId), S = Object.assign({}, eff, { doseTo: 1 }, algo === 'mc' ? { mcHist: Math.min(eff.mcHist, 250000), mcUnc: 1 } : null);
    const job = E.waterJob(beamId, width, ssd, { algo: algo, settings: S, depth: Math.max(35, Math.ceil(zmax + 3)) }), r = E.compute(job);
    return { d: r.dose, nx: job.grid.nx, h: job.grid.h, ny: job.grid.ny };
  }
  function colAt(r, depth, x) {
    const fx = (r.nx * r.h / 2 + x) / r.h - 0.5, fy = depth / r.h - 0.5, ix = Math.floor(fx), iy = Math.max(0, Math.floor(fy)), ax = fx - ix, ay = clamp(fy - iy, 0, 1), d = r.d, nx = r.nx;
    return (d[iy * nx + ix] * (1 - ax) + d[iy * nx + ix + 1] * ax) * (1 - ay) + (d[(iy + 1) * nx + ix] * (1 - ax) + d[(iy + 1) * nx + ix + 1] * ax) * ay;
  }
  // ownCalc(kind, beamId, { fs (side at the isocentre plane, cm), ssd (cm), depth (cm), ref (cm), xs (what was measured), algo }) -> [[x, value]] from the planning system
  function ownCalc(kind, beamId, o) {
    o = Object.assign({ fs: 10, ssd: 100, depth: 10, ref: 10, algo: st.algo }, o || {});
    const mc = o.algo === 'mc', xa = mc ? [-0.375, -0.125, 0.125, 0.375] : [-0.125, 0.125], axis = (r, z) => xa.reduce((q, x) => q + colAt(r, z, x), 0) / xa.length;
    if (kind === 'dd') {
      const zmax = Math.max(5, Math.min(34, Math.max.apply(null, (o.xs || [30]).concat([5])))), r = ownWater(beamId, stripFor(o.fs, beamId, o.ssd), o.ssd, o.algo, zmax), c = [];
      for (let z = 0.2; z <= zmax + 1e-9; z += 0.1) c.push([+z.toFixed(2), axis(r, z)]);
      return c;
    }
    if (kind === 'prof') {
      const r = ownWater(beamId, stripFor(o.fs, beamId, o.ssd), o.ssd, o.algo, o.depth + 1), lim = r.nx * r.h / 2 - 1, c = [];
      for (let x = -lim; x <= lim + 1e-9; x += 0.05) c.push([+x.toFixed(2), colAt(r, o.depth, x)]);
      return c;
    }
    const sizes = (o.xs || []).concat([o.ref]).filter((v, i, a) => a.indexOf(v) === i).sort((a, b) => a - b), c = [];
    for (const s of sizes) c.push([s, axis(ownWater(beamId, stripFor(s, beamId, o.ssd), o.ssd, o.algo, o.depth + 1), o.depth)]);
    return c;
  }
  // ownCompare(kind, meas, calc, { dd, dta, local, depth, ref }): normalise both, difference and tolerance per point, gamma, verdict
  function ownCompare(kind, meas, calc, o) {
    o = Object.assign({ dd: 2, dta: 2, local: false, depth: 10, ref: 10 }, o || {});
    let mN, cN, how;
    if (kind === 'dd') { mN = Math.max.apply(null, meas.map(p => p[1])); cN = Math.max.apply(null, calc.map(p => p[1])); how = 'Both curves are scaled so that their own maximum is 100%.'; }
    else if (kind === 'prof') { mN = ownInterp(meas, 0); cN = ownInterp(calc, 0); how = 'Both profiles are scaled to their value on the central axis (x = 0), and positions are taken as measured, with no re-centring.'; if (!(mN > 0)) throw new Error('A profile must include readings on both sides of the central axis (x = 0).'); }
    else { mN = ownInterp(meas, o.ref); cN = ownInterp(calc, o.ref); how = 'Both sets are scaled to the reference field of ' + o.ref + ' cm, as output factors (reference = 1).'; if (!(mN > 0)) throw new Error('The reference field of ' + o.ref + ' cm is outside the sizes you measured.'); }
    const M = meas.map(p => [p[0], 100 * p[1] / mN]), C = calc.map(p => [p[0], 100 * p[1] / cN]);
    let xmax = 0, ymax = -1; for (const p of C) if (p[1] > ymax) { ymax = p[1]; xmax = p[0]; }
    let half = NaN;
    if (kind === 'prof') { const pc = C.filter(p => p[0] >= 0), t50 = pc.find(p => p[1] < 50); half = t50 ? t50[0] : NaN; }
    const rows = [];
    for (const p of M) {
      const c = ownInterp(C, p[0]);
      if (!(c === c)) continue;
      let diff, tol, region = '';
      if (kind === 'dd') { diff = 100 * (c - p[1]) / p[1]; tol = p[0] < xmax - 1e-9 ? 10 : 2; region = p[0] < xmax - 1e-9 ? 'build-up' : 'beyond the maximum'; }
      else if (kind === 'prof') {
        diff = c - p[1]; const a = Math.abs(p[0]); region = a <= 0.8 * half ? 'in the field' : a <= 1.2 * half ? 'penumbra' : 'outside'; tol = region === 'in the field' ? (o.depth < 3 ? 3 : 2) : 3;
      } else { diff = 100 * (c - p[1]) / p[1]; { const w = stripFor(p[0], o.beam || selBeam().beam, o.ssd); tol = w < 1 ? 7 : w < 1.5 ? 5 : 2; } region = 'field size'; }
      const gTol = kind === 'prof' ? gammaAt(p[0], p[1], C, tol, 2) : null;
      rows.push({ x: p[0], meas: p[1], calc: c, diff: diff, tol: tol, region: region, pass: Math.abs(diff) <= tol + 1e-9 || (gTol !== null && gTol <= 1) });
    }
    if (!rows.length) throw new Error('None of your readings lies inside the range the calculation covers.');
    const norm = kind === 'dd' || kind === 'prof' ? 100 : 100, g = gamma1D(rows.map(r => [r.x, r.meas]), C, { dd: o.dd, dta: o.dta, local: o.local, norm: norm, cut: kind === 'prof' ? 10 : 0 });
    rows.forEach((r, i) => { r.gamma = g[i]; });
    const ev = g.filter(v => v === v), gp = ev.length ? 100 * ev.filter(v => v <= 1).length / ev.length : NaN, np = rows.filter(r => r.pass).length;
    let mx = 0; for (const r of rows) if (Math.abs(r.diff) > Math.abs(mx)) mx = r.diff;
    return { kind: kind, rows: rows, n: rows.length, nPass: np, allPass: np === rows.length, gammaPass: gp, nGamma: ev.length, maxDiff: mx, meas: M, calc: C, how: how, tol: OWN_TOL.dd, o: o };
  }
  // a synthetic "measurement" for trainees without data: the beam model for the set-up, with a small reproducible scatter
  function ownSample(kind, beamId, o) {
    o = Object.assign({ fs: 10, ssd: 100, depth: 10, ref: 10 }, o || {});
    const E = eng(), w = stripFor(o.fs, beamId, o.ssd), sc = i => 1 + 0.004 * Math.sin(12.9898 * (i + 1) + 1.7), rows = [];
    if (kind === 'dd') [0.5, 1, 1.5, 2, 3, 4, 5, 7.5, 10, 12.5, 15, 20, 25, 30].forEach((z, i) => rows.push([z, +(100 * E.reference(beamId, 0, z, w, o.ssd) * sc(i)).toFixed(3)]));
    else if (kind === 'prof') { for (let x = -9, i = 0; x <= 9.001; x += 1, i++) rows.push([x, +(100 * E.reference(beamId, x, o.depth, w, o.ssd) * sc(i)).toFixed(3)]); for (const x of [-5.5, -4.5, 4.5, 5.5]) rows.push([x, +(100 * E.reference(beamId, x, o.depth, w, o.ssd) * sc(3)).toFixed(3)]); rows.sort((a, b) => a[0] - b[0]); }
    else { const ref = E.reference(beamId, 0, o.depth, stripFor(o.ref, beamId, o.ssd), o.ssd); [2, 3, 4, 6, 8, 10, 12, 15, 20].forEach((s, i) => rows.push([s, +(E.reference(beamId, 0, o.depth, stripFor(s, beamId, o.ssd), o.ssd) / ref * sc(i)).toFixed(4)])); }
    const names = { dd: ['Depth', 'Reading'], prof: ['Position', 'Reading'], of: ['Field size', 'Output factor'] }[kind];
    return { kind: 'table', name: 'sample ' + kind, columns: [{ name: names[0], unit: 'cm' }, { name: names[1], unit: '' }], rows: rows, fromSample: true };
  }
  const OWNST = { kind: 'dd', fs: 10, ssd: 100, depth: 10, ref: 10, dd: 2, dta: 2, local: false, keep: false, beam: null, out: null, err: '' };
  const ownKey = k => 'tps-own-' + k;
  const ownRecall = k => { try { return BL.importer.recall(ownKey(k)); } catch (e) { return null; } };
  const ownKept = () => BL.importer && BL.importer.kept ? BL.importer.kept().map(r => r.key) : [];
  function ownKeep(v) {
    OWNST.keep = !!v;
    // One control covers all three measurement tables, including tables loaded earlier.
    for (const k of OWN_KINDS) {
      const r = ownRecall(k[0]);
      if (r) BL.importer.remember(ownKey(k[0]), r, OWNST.keep);
    }
  }
  function ownLeave() {
    const kept = ownKept();
    for (const k of OWN_KINDS) if (!kept.includes(ownKey(k[0]))) BL.importer.forget(ownKey(k[0]));
    OWNST.out = null; OWNST.err = '';
    OWNST.keep = OWN_KINDS.some(k => kept.includes(ownKey(k[0])));
  }
  function ownRun(kind, res, o) {
    const beam = (o && o.beam) || OWNST.beam || selBeam().beam, setup = Object.assign({ fs: OWNST.fs, ssd: OWNST.ssd, depth: OWNST.depth, ref: OWNST.ref, algo: st.algo, dd: OWNST.dd, dta: OWNST.dta, local: OWNST.local }, o || {});
    const meas = ownTable(res); setup.xs = meas.map(p => p[0]); setup.beam = beam;
    const calc = ownCalc(kind, beam, setup), out = ownCompare(kind, meas, calc, setup);
    out.beam = beam; out.algo = setup.algo; out.setup = setup; out.name = res.name || 'your table';
    return out;
  }
  function ownBlock() {
    const box = h('div', { class: 'stack', id: 'tps-own' }), res = h('div', { class: 'stack', id: 'tps-own-out' });
    if (!OWNST.beam || !BL.beams.get(OWNST.beam)) OWNST.beam = selBeam().beam;
    box.appendChild(small('Bring depth doses, profiles or output factors you measured for a beam (a table of position and reading) and this page calculates the same set-up in water with the algorithm and settings chosen here, then compares the two. Use phantom or commissioning data only.'));
    box.appendChild(ui.seg({ id: 'tps-own-kind', label: 'What you measured', items: OWN_KINDS, value: OWNST.kind, onChange: v => { OWNST.kind = v; OWNST.out = null; V.ownRender(); } }));
    const f = (id, label, unit, key, o2) => ui.number(Object.assign({ id: id, label: label, unit: unit, value: OWNST[key], step: 1, onChange: v => { OWNST[key] = v; } }, o2));
    box.appendChild(h('div', { class: 'tps-own-grid' },
      ui.select({ id: 'tps-own-beam', label: 'Beam', items: beamItems(), value: OWNST.beam, onChange: v => { OWNST.beam = String(v); OWNST.out = null; } }),
      f('tps-own-fs', 'Field side at the isocentre plane', 'cm', 'fs', { min: 1, max: 40, help: 'The side of the square field, measured at the isocentre distance. With the surface at the isocentre (SSD 100 cm on a 100 cm machine) this is also the side at the surface.' }),
      f('tps-own-ssd', 'Source to surface distance', 'cm', 'ssd', { min: 60, max: 130 }),
      f('tps-own-depth', 'Depth (profiles and output factors)', 'cm', 'depth', { min: 0.5, max: 30, step: 0.5 }),
      f('tps-own-ref', 'Reference field (output factors)', 'cm', 'ref', { min: 1, max: 40 }),
      f('tps-own-dd', 'Gamma dose criterion', '%', 'dd', { min: 0.5, max: 10, step: 0.5 }),
      f('tps-own-dta', 'Gamma distance criterion', 'mm', 'dta', { min: 0.5, max: 10, step: 0.5 })));
    box.appendChild(ui.toggle({ id: 'tps-own-local', label: 'Local gamma (default is global, to the normalisation value)', check: true, value: OWNST.local, onChange: v => { OWNST.local = v; } }));
    const keepControl = ui.toggle({ id: 'tps-own-keep', label: 'Keep my data on this device', check: true, value: OWNST.keep, help: 'Off: the tables stay in this browser tab until you leave or reload. On: copies of all three kinds of table are kept in this browser only. Nothing is uploaded.', onChange: ownKeep });
    box.appendChild(keepControl);
    const have = () => !!ownRecall(OWNST.kind);
    const runBtn = ui.button({ id: 'tps-own-run', label: 'Compare with the calculation', icon: 'play', size: 'small', onClick: () => compareOwn() });
    const compareOwn = () => {
      const r = ownRecall(OWNST.kind);
      if (!r) { BL.toast('Load a table first, or use a sample.'); return; }
      job('Comparison with your measurements', runBtn, () => ownRun(OWNST.kind, r), (o, err) => {
        OWNST.out = err ? null : o; OWNST.err = err ? (err && err.message) || String(err) : '';
        if (V.wtab === 'comm') V.ownRender();
        if (err) { V.wb.busy(false, { done: false }); ui.announce('The comparison failed: ' + OWNST.err); }
        else V.wb.busy(false, { say: o.nPass + ' of ' + o.n + ' points within tolerance' + (isFinite(o.gammaPass) ? ', gamma pass rate ' + fx1(o.gammaPass) + '%' : '') + '.' });
      });
    };
    const open = () => BL.importer.open({ accept: ['table'], title: 'Load my measurements', columns: OWN_COLS, help: 'A depth dose (depth and reading), a profile (position from the central axis and reading) or output factors (field side and ratio), as a table. Say whether lengths are in mm or cm.',
      sample: () => ownSample(OWNST.kind, OWNST.beam, OWNST),
      onData: r => { try { ownTable(r); } catch (e) { BL.toast(e); return; } try { if (r.keep) { ownKeep(true); keepControl.input.checked = true; } BL.importer.remember(ownKey(OWNST.kind), r, OWNST.keep); } catch (e) { /* the page works without storage */ } compareOwn(); } });
    box.appendChild(h('div', { class: 'row' }, ui.button({ id: 'tps-own-load', label: 'Load my measurements', icon: 'download', size: 'small', onClick: open }), runBtn,
      BL.importer.clearButton(ownKey('all'), () => { for (const k of OWN_KINDS) BL.importer.forget(ownKey(k[0])); OWNST.out = null; OWNST.err = ''; V.ownRender(); })));
    box.appendChild(BL.importer.privacyNote());
    box.appendChild(res);
    V.ownRender = () => {
      BL.clear(res);
      for (const c of V.ownCharts || []) dropChart(c);
      V.ownCharts = [];
      if (OWNST.err) { res.appendChild(ui.callout('warn', OWNST.err, { id: 'tps-own-err' })); return; }
      const o = OWNST.out;
      if (!o) { res.appendChild(small(have() ? 'Press "Compare with the calculation".' : 'No data loaded for this kind of measurement yet. "Load my measurements" has a sample for trainees without data.', 'tps-own-none')); return; }
      const gst = isFinite(o.gammaPass) ? (o.gammaPass >= 95 ? 'good' : o.gammaPass >= 90 ? 'warn' : 'bad') : '';
      res.appendChild(ui.tiles([tl('tps-own-pass', 'Points within tolerance', o.nPass + ' of ' + o.n, '', { state: o.allPass ? 'good' : o.nPass / o.n >= 0.9 ? 'warn' : 'bad', stateLabel: o.allPass ? 'All pass' : 'Not all', help: 'Each reading against this program\'s teaching tolerance for its region.' }),
        tl('tps-own-gamma', 'Gamma pass rate', isFinite(o.gammaPass) ? fx1(o.gammaPass) : '–', '%', { state: gst, sub: (o.o.local ? 'local ' : 'global ') + o.o.dd + '% / ' + o.o.dta + ' mm, ' + o.nGamma + ' points', help: 'The share of evaluated readings with a one-dimensional gamma of at most 1. The teaching level here is 95%; it is not a protocol requirement.' }),
        tl('tps-own-maxdiff', 'Largest difference', (o.maxDiff > 0 ? '+' : '') + fx1(o.maxDiff, 2), o.kind === 'prof' ? '% of axis dose' : '%', { sub: 'calculated minus measured' })], { dense: true }));
      const xl = { dd: 'Depth (cm)', prof: 'Position (cm)', of: 'Field side (cm)' }[o.kind], yl = { dd: 'Dose (% of maximum)', prof: 'Dose (% of axis)', of: 'Output factor (% of reference)' }[o.kind];
      const cb = h('div'), ch = new BL.Chart(cb, { aspect: 0.5, maxH: 300, minH: 180 }); V.ownCharts.push(ch); V.tabCharts.push(ch);
      ch.set({ x: { label: xl, min: o.kind === 'prof' ? undefined : 0 }, y: { label: yl, min: 0 }, series: [{ name: 'Calculated: ' + algoName(o.algo), color: '--s1', pts: o.kind === 'of' ? o.calc : o.calc.filter((p, i) => i % 2 === 0) }, { name: 'Your measurement', color: '--s2', dash: [5, 3], markers: 'circle', pts: o.meas }], label: 'Calculated and measured ' + OWN_KINDS.find(k => k[0] === o.kind)[1].toLowerCase() });
      const db = h('div'), cd = new BL.Chart(db, { aspect: 0.4, maxH: 220, minH: 150 }); V.ownCharts.push(cd); V.tabCharts.push(cd);
      cd.set({ x: { label: xl }, y: { label: 'Difference, calculated minus measured (' + (o.kind === 'prof' ? '% of axis' : '%') + ')' }, series: [{ name: 'Difference', color: '--s1', markers: 'circle', pts: o.rows.map(r => [r.x, r.diff]) }, { name: 'Tolerance', color: '--s2', dash: [4, 3], pts: o.rows.map(r => [r.x, r.tol]) }, { name: 'Tolerance (lower)', color: '--s2', dash: [4, 3], pts: o.rows.map(r => [r.x, -r.tol]) }], label: 'Difference against the tolerance' });
      res.appendChild(cb); res.appendChild(db);
      res.appendChild(ui.table({ id: 'tps-own-table', dense: true, caption: 'Your readings against the calculation', columns: [{ key: 'x', label: xl, num: true, rowHeader: true }, { key: 'm', label: 'Measured', num: true }, { key: 'c', label: 'Calculated', num: true }, { key: 'd', label: 'Difference', num: true }, { key: 't', label: 'Tolerance', num: true }, { key: 'g', label: 'Gamma', num: true }, { key: 'r', label: 'Region' }, { key: 'p', label: 'Result' }],
        rows: o.rows.map(r => ({ x: fmt.sig(r.x, 3), m: fx1(r.meas, 2), c: fx1(r.calc, 2), d: (r.diff > 0 ? '+' : '') + fx1(r.diff, 2), t: '±' + r.tol, g: isFinite(r.gamma) ? fmt.sig(r.gamma, 2) : '–', r: r.region, p: r.pass ? 'Pass' : 'Fail' })) }));
      res.appendChild(ui.disclosure('What this comparison assumes', h('ul', { class: 'small' },
        h('li', { text: 'The calculation is a water phantom with a strip field (the engines are two-dimensional), set to a square of the same equivalent side, for ' + o.beam + ', ' + algoName(o.algo) + ', and the physics settings as they are now' + (changes(o.beam).length ? ' (changed from commissioned: ' + changes(o.beam).length + ')' : ' (as commissioned)') + '.' }),
        h('li', { text: o.how }), h('li', { text: 'Your readings are taken as relative values: no absolute dose, no detector correction, no re-centring and no smoothing. Lengths are in cm; a column in mm was converted.' }),
        h('li', { text: 'The set-up is SSD ' + o.setup.ssd + ' cm, a square of ' + o.setup.fs + ' cm at the isocentre plane' + (o.kind === 'dd' ? '' : ', depth ' + o.setup.depth + ' cm') + '. A difference in your real set-up shows up as a difference here.' }),
        h('li', { text: (o.o.local ? 'Gamma is local: the dose criterion is a share of each measured value.' : 'Gamma is global: the dose criterion is a share of the normalisation value (100%).') + ' The measurement is the reference and the calculation is evaluated by linear interpolation.' }),
        h('li', { text: OWN_TOL.dd }))));
    };
    V.ownRender();
    return box;
  }

  // ---------- analysis: commissioning check ----------
  let COMM = null;
  function commSig(beam) { return JSON.stringify([beam, st.algo, effective(beam)]); }
  function commTab() {
    const used = []; for (const b of st.beams) if (used.indexOf(b.beam) < 0) used.push(b.beam);
    const beam = COMM && used.indexOf(COMM.beam) >= 0 ? COMM.beam : selBeam().beam, out = h('div', { class: 'stack', id: 'tps-cm-out' });
    if (COMM && COMM.pickBeam && used.indexOf(COMM.pickBeam) < 0) COMM.pickBeam = beam;
    const bsel = selectOf('tps-cm-beam', used.map(id => [id, id]), () => (COMM && COMM.pickBeam) || beam, v => { if (!COMM) COMM = { pickBeam: v }; COMM.pickBeam = v; }, 'Beam');
    const base = ui.toggle({ id: 'tps-cm-base', label: 'Also run the commissioned model', check: true, value: V.cmBase !== false, onChange: v => { V.cmBase = v; } });
    const runBtn = ui.button({ id: 'tps-cm-run', label: 'Run commissioning check', icon: 'play', onClick: () => runComm(bsel.value || beam, base.value, runBtn) });
    if (COMM && COMM.rows || COMM && COMM.error) showComm(out);
    return [small('Commissioning checks compare the calculated dose in a water phantom with the beam model\'s measured-style data, as a physicist does after building a beam model. Change a source, kernel or collimator setting, run the check, and see which tests break.'),
      h('div', { class: 'tps-cm-set' }, bsel, base, runBtn), out, sub('Compare with your own measurements', ownBlock())];
  }
  function runComm(beam, withBase, by) {
    const keep = COMM && COMM.pickBeam;
    job('Commissioning check, ' + algoName(st.algo) + (st.algo === 'mc' ? ' (Monte Carlo, this takes longer)' : ''), by, () => {
      const t0 = performance.now(), rows = eng().commission(beam, effective(beam), st.algo);
      const diff = changes(beam).length > 0;
      const base = withBase && diff ? eng().commission(beam, commissioned(beam), st.algo) : null;
      return { beam: beam, algo: st.algo, sig: commSig(beam), rows: rows, base: base, ms: performance.now() - t0, pickBeam: keep || beam };
    }, (r, err) => {
      COMM = r || { beam: beam, error: (err && err.message) || String(err), pickBeam: keep || beam };
      if (V.wtab === 'comm') renderWork();
      if (err) { V.wb.busy(false, { done: false }); ui.announce('The check failed: ' + COMM.error); }
      else V.wb.busy(false, { say: 'Commissioning check: ' + r.rows.filter(q => q.pass).length + ' of ' + r.rows.length + ' tests pass.' });
    });
  }
  function parseNum(s) { const m = /([-+]?\d*\.?\d+)/.exec(s || ''); return m ? +m[1] : NaN; }
  function showComm(out) {
    if (COMM.error) { out.appendChild(ui.callout('warn', 'The check failed: ' + COMM.error)); return; }
    const rows = COMM.rows, pass = rows.filter(r => r.pass).length, stale = COMM.sig !== commSig(COMM.beam), sign = v => (v > 0 ? '+' : '') + fmt.fix(v, 2);
    out.appendChild(h('div', { class: 'row' }, ui.badge(pass + ' of ' + rows.length + ' tests pass', pass === rows.length ? 'good' : 'bad', { id: 'tps-cm-summary' }),
      COMM.base ? ui.badge('Commissioned model: ' + COMM.base.filter(r => r.pass).length + ' of ' + COMM.base.length, COMM.base.every(r => r.pass) ? 'good' : 'warn', { id: 'tps-cm-base-summary' }) : null,
      stale ? ui.badge('Settings changed since this run', 'warn') : null, h('span', { class: 'small muted', text: COMM.beam + ', ' + algoName(COMM.algo) + ', ' + fmt.fix(COMM.ms / 1000, 1) + ' s' })));
    const list = []; let last = '';
    rows.forEach((r, i) => {
      if (r.test !== last) { list.push({ group: r.test }); last = r.test; }
      const b = COMM.base && COMM.base[i];
      list.push({ w: r.where, m: fmt.sig(r.measured, 4), c: fmt.sig(r.calculated, 4), d: sign(r.diff), t: '±' + r.tol, b: b ? sign(b.diff) : '', u: r.unit, r: ui.badge(r.pass ? 'Pass' : 'Fail', r.pass ? 'good' : 'bad') });
    });
    out.appendChild(ui.table({ id: 'tps-cm-table', caption: 'Commissioning check of ' + COMM.beam + ', ' + algoName(COMM.algo), dense: true, rows: list, columns: [{ key: 'w', label: 'Where', rowHeader: true }, { key: 'm', label: 'Measured', num: true }, { key: 'c', label: 'Calculated', num: true }, { key: 'd', label: 'Difference', num: true }, { key: 't', label: 'Tolerance', num: true }]
      .concat(COMM.base ? [{ key: 'b', label: 'Difference, commissioned', num: true }] : [], [{ key: 'u', label: 'Unit' }, { key: 'r', label: 'Result' }]) }));
    if (eng().TOLERANCES) out.appendChild(small(eng().TOLERANCES));
    // overlay charts: depth dose and output factors; deviation against tolerance
    const dd = {}, ofs = [], cols = h('div', { class: 'tps-cols' });
    rows.forEach((r, i) => {
      if (/^Depth dose/.test(r.test) && /^depth/.test(r.where)) { (dd[r.test] = dd[r.test] || []).push({ x: parseNum(r.where), m: r.measured, c: r.calculated, b: COMM.base && COMM.base[i] ? COMM.base[i].calculated : null }); }
      if (/^Output factor/.test(r.test)) ofs.push({ x: parseNum(r.where), m: r.measured, c: r.calculated, b: COMM.base && COMM.base[i] ? COMM.base[i].calculated : null });
    });
    out.appendChild(cols);
    const names = Object.keys(dd), mkChart = (title, pts, xl, yl, o) => {
      const cb = h('div'), ch = new BL.Chart(cb, { aspect: 0.5, maxH: 260, minH: 170 });
      V.tabCharts.push(ch);
      const ser = [{ name: 'Measured', color: '--s1', pts: pts.map(p => [p.x, p.m]) }, { name: 'Calculated', color: '--s2', pts: pts.map(p => [p.x, p.c]), dash: [5, 3] }];
      if (COMM.base) ser.push({ name: 'Commissioned model', color: '--s3', pts: pts.map(p => [p.x, p.b]), dash: [2, 3] });
      cols.appendChild(sub(title, cb));
      ch.set(Object.assign({ x: { label: xl, min: 0 }, y: { label: yl, min: 0 }, series: ser, label: title }, o || {}));
    };
    if (names.length) { const pts = dd[names[Math.min(names.length - 1, 1)]]; mkChart('Depth dose: ' + names[Math.min(names.length - 1, 1)], pts, 'depth, cm', 'cGy per 100 MU'); }
    if (ofs.length) mkChart('Output factors', ofs, 'field size, cm', 'relative to the reference field', { x: { label: 'field size (square equivalent), cm', min: 0 }, y: { label: 'output ratio', min: 0 } });
    const cbar = h('div'), cc = new BL.Chart(cbar, { aspect: 0.45, maxH: 230, minH: 150 });
    V.tabCharts.push(cc); cols.appendChild(sub('Deviation as a share of the tolerance (above 1 fails)', cbar));
    cc.set({ x: { label: 'test number', min: 0 }, y: { label: '|difference| / tolerance', min: 0 }, series: [{ name: 'Deviation', color: '--s2', type: 'bars', pts: rows.map((r, i) => [i + 1, Math.abs(r.diff) / (r.tol || 1)]) }], marks: [], label: 'Deviation over tolerance for each test' });
  }

  // ---------- analysis: compare ----------
  function structTable(c, ids) {
    const G = c.grid, rows = [], pair = (a, b) => fx1(a) + ' / ' + fx1(b);
    for (const id of ids) {
      const s = G.structs.find(q => q.id === id);
      if (!s || !s.mask) continue;
      const a = stats(c.a, s.mask), b = stats(c.b, s.mask);
      rows.push({ s: named(s), mean: pair(a.mean, b.mean), dm: fx1(100 * (b.mean / a.mean - 1), 1) + '%', min: pair(a.min, b.min), max: pair(a.max, b.max), d95: pair(a.d(95), b.d(95)) });
    }
    return ui.table({ id: 'tps-cmp-structs', caption: 'Dose in each structure, A and B', rows: rows, columns: [{ key: 's', label: 'Structure', rowHeader: true }, { key: 'mean', label: 'Mean A / B, cGy', num: true }, { key: 'dm', label: 'Mean change', num: true }, { key: 'min', label: 'Min A / B', num: true }, { key: 'max', label: 'Max A / B', num: true }, { key: 'd95', label: 'D95 A / B', num: true }] });
  }
  function compareTab() {
    const list = RES.list, c = st.cmp, out = [];
    if (list.length < 2) return [ui.callout('note', 'Compare mode needs two calculations. Calculate, then change the algorithm, a setting, a beam or the grid and calculate again: every result is kept (the last eight) and can be set against any other.', { id: 'tps-cmp-none' })];
    const opts = list.map(r => [r.id, r.label + (r.running ? ' (running)' : '')]), again = () => { changed(); renderWork(); };
    const A = resById(c.a) || list[0], B = resById(c.b) || list[list.length - 1];
    out.push(h('div', { class: 'tps-own-grid' },
      selectOf('tps-cmp-a', opts, () => A.id, v => { c.a = +v; again(); }, 'A (reference)'),
      selectOf('tps-cmp-b', opts, () => B.id, v => { c.b = +v; again(); }, 'B (compared)')));
    out.push(h('div', { class: 'row tps-cmp-row' }, ui.seg({ id: 'tps-cmp-map', label: 'On the slice', items: [['a', 'Show A'], ['b', 'Show B'], ['diff', 'B minus A'], ['gamma', 'Gamma']], value: c.map, size: 'small', onChange: v => { c.map = v; changed(); } }),
      ui.seg({ id: 'tps-cmp-mu', label: 'Monitor units', items: [['same', 'As entered for each'], ['norm', 'Each normalised to the prescription']], value: c.mu, size: 'small', onChange: v => { c.mu = v; again(); } }),
      btn('tps-cmp-swap', 'Swap A and B', () => { const t = c.a; c.a = c.b; c.b = t; again(); })));
    out.push(h('div', { class: 'tps-own-grid' },
      numField('tps-cmp-dd', 'Dose criterion', '%', () => c.dd, v => { c.dd = clamp(v, 0.1, 20); again(); }, { step: 0.5, min: 0.1, max: 20 }),
      numField('tps-cmp-dta', 'Distance criterion', 'mm', () => c.dta, v => { c.dta = clamp(v, 0.1, 20); again(); }, { step: 0.5, min: 0.1, max: 20 }),
      numField('tps-cmp-cut', 'Lower threshold', '% of max', () => c.cut, v => { c.cut = clamp(v, 0, 90); again(); }, { step: 1, min: 0, max: 90 }),
      numField('tps-cmp-range', 'Difference map range', '% of max', () => c.range, v => { c.range = clamp(v, 0.5, 100); changed(); }, { step: 1, min: 0.5, max: 100 })));
    out.push(tick('tps-cmp-local', 'Local dose difference (default is global)', () => c.local, v => { c.local = v; again(); }));
    if (!hasDose(A) || !hasDose(B)) { out.push(ui.callout('warn', 'One of the results holds no dose.')); return out; }
    const r = cmpResult(A, B), norm = c.mu === 'norm', gp = isFinite(r.gamma.pass) ? 100 * r.gamma.pass : NaN;
    out.push(ui.tiles([tl('tps-cmp-gamma', 'Gamma pass rate', isFinite(gp) ? fx1(gp) : '–', '%', { state: isFinite(gp) ? (gp >= 95 ? 'good' : gp >= 90 ? 'warn' : 'bad') : '', help: 'The share of points above the lower threshold with gamma at most 1. State: the teaching level of 95% used by this program (not a protocol).' }),
      tl('tps-cmp-maxdiff', 'Largest difference', fx1(r.maxDiff), 'cGy'), tl('tps-cmp-meandiff', 'Mean difference in the body', fmt.fix(r.meanDiff, 2), 'cGy'),
      tl('tps-cmp-crit', 'Criteria', (c.local ? 'local ' : 'global ') + c.dd + '% / ' + c.dta + ' mm', '')], { dense: true }));
    if (r.resampled) out.push(small('The two results use different grids: B was interpolated onto the grid of A.'));
    if (!norm) out.push(small('Doses are compared for the monitor units entered, so a change in a setting that changes the output shows directly.'));
    // point differences
    const pts = [['Isocentre of beam 1', st.beams[0].iso.slice()]];
    if (st.rx.mode === 'point') pts.push(['Prescription point', st.rx.pt.slice()]);
    if (V.hover) pts.push(['Probe position', V.hover.slice()]);
    if (r.maxAt) pts.push(['Largest difference', r.maxAt.slice()]);
    const cols = h('div', { class: 'tps-cols' }); out.push(cols);
    cols.appendChild(sub('Points: A and B', ui.table({ id: 'tps-cmp-points', caption: 'Dose at a few points, A and B', columns: [{ key: 'p', label: 'Point', rowHeader: true }, { key: 'xy', label: 'x, y (cm)', num: true }, { key: 'a', label: 'A, cGy', num: true }, { key: 'b', label: 'B, cGy', num: true }, { key: 'd', label: 'B minus A', num: true }, { key: 'r', label: 'of A', num: true }],
      rows: pts.map(p => { const va = sample(r.a, r.grid, p[1][0], p[1][1]), vb = sample(r.b, r.grid, p[1][0], p[1][1]); return { p: p[0], xy: fx1(p[1][0]) + ', ' + fx1(p[1][1]), a: fx1(va), b: fx1(vb), d: (vb - va > 0 ? '+' : '') + fx1(vb - va), r: va > 0 ? fx1(100 * (vb - va) / va) + '%' : '–' }; }) })));
    const ids = dvhIds();
    const both = sub('Structures: A and B', structTable(r, ids)); both.classList.add('tps-wide'); cols.appendChild(both);
    // difference of the histograms
    const cb = h('div'), ch = new BL.Chart(cb, { aspect: 0.55, maxH: 280, minH: 180 }); V.tabCharts.push(ch);
    cols.appendChild(sub('Difference of the dose-area histograms (B minus A)', [cb, small('At each dose, the share of the structure that receives at least that dose in B, less the share in A. A shift of the whole curve to the left or right appears as a hump.')]));
    const top = Math.max(r.max, 1) * 1.1, ser = [];
    ids.slice(0, 4).forEach((id, k) => {
      const s = r.grid.structs.find(q => q.id === id); if (!s || !s.mask) return;
      const da = dvh(r.a, s.mask, { max: top, bins: 100 }), db = dvh(r.b, s.mask, { max: top, bins: 100 });
      ser.push({ name: s.name, color: '--s' + (k + 1), pts: da.map((p, j) => [p[0], db[j][1] - p[1]]) });
    });
    ch.set({ x: { label: 'dose, cGy', min: 0 }, y: { label: 'B minus A, % of area' }, series: ser, label: 'Difference of the dose-area histograms', empty: 'Choose structures for the histogram in the controls.' });
    return out;
  }

  // ---------- analysis: summary ----------
  function summaryText() {
    ensure();
    const G = calcGrid(), r = RES.cur, ph = phOf(), L = [];
    L.push('Beamline Lab planning system: plan summary', MARK, '');
    L.push('Patient model: ' + ph.name + (ph.option && st.opts[ph.option[0]] ? ' (' + ph.option[1].toLowerCase() + ')' : '') + '; calculation grid ' + fmt.sig(st.grid * 10, 3) + ' mm');
    L.push('Algorithm: ' + algoName(st.algo) + (isStandIn() ? ' (stand-in engine)' : ''));
    L.push('Prescription: ' + (st.rx.mode === 'none' ? 'none (dose as calculated)' : fmt.fix(st.rx.dose, 0) + ' cGy, normalised to ' + (st.rx.mode === 'point' ? 'the point (' + fx1(st.rx.pt[0]) + ', ' + fx1(st.rx.pt[1]) + ') cm' : (st.rx.mode === 'min' ? 'the minimum dose of ' : 'the mean dose of ') + ((G.structs.find(q => q.id === st.rx.struct) || {}).name || 'the target'))));
    L.push('', 'Beams:');
    st.beams.forEach((b, i) => { const bg = beamGeom(b, dispGrid()); L.push('  ' + (i + 1) + '. ' + b.beam + ', gantry ' + fx1(b.gantry, 0) + ' deg, isocentre (' + fx1(b.iso[0]) + ', ' + fx1(b.iso[1]) + ') cm, width ' + fmt.sig(b.width, 3) + ' cm, offset ' + fmt.sig(b.offset, 3) + ' cm, ' + (b.wedge ? b.wedge + ' deg wedge' : 'open') + ', bolus ' + fmt.sig(b.bolus, 2) + ' cm, ' + fmt.sig(b.mu, 4) + ' MU, SSD ' + fx1(bg.ssd) + ' cm, depth ' + fx1(bg.depth) + ' cm'); });
    L.push('', 'Physics model:');
    const ch = changes();
    if (!ch.length && !curveEdited()) L.push('  All physics settings are as commissioned.');
    for (const c of ch) L.push('  ' + c.s.label + ': ' + valText(c.s, c.from) + ' (commissioned) -> ' + valText(c.s, c.to));
    if (curveEdited()) L.push('  CT calibration curve edited: ' + curveNow().map(p => p[0] + ' HU = ' + fmt.sig(p[1], 3)).join(', '));
    const ov = Object.keys(st.red); for (const k of ov) L.push('  Density of ' + ((G.structs.find(q => q.id === k) || {}).name || k) + ' set to ' + fmt.sig(st.red[k], 3));
    L.push('', 'Result:');
    if (!hasDose(r)) L.push('  No dose calculated.');
    else {
      L.push('  ' + r.label + (status() === 'stale' ? ' (out of date: the plan or model has changed since)' : ''));
      if (r.algo === 'mc') L.push('  ' + fmt.count(r.histories) + ' histories, mean uncertainty ' + fmt.fix(100 * uncMean(r), 1) + '% (1 SD, cells above half the maximum)');
      const arr = scaled(r);
      L.push('  Normalisation factor: ' + fmt.sig(normK(r), 4));
      for (const s of r.grid.structs) { if (!s.mask || s.all && st.phantom === 'tank') continue; const t = stats(arr, s.mask); L.push('  ' + s.name + ': mean ' + fx1(t.mean) + ', min ' + fx1(t.min) + ', max ' + fx1(t.max) + ' cGy; D95 ' + fx1(t.d(95)) + ' cGy'); }
    }
    L.push('', MARK);
    return L.join('\n');
  }
  function summaryTab() {
    const pre = h('textarea', { class: 'input tps-summary', id: 'tps-summary', readonly: true, rows: 5, 'aria-label': 'Plan summary' });
    pre.value = summaryText();
    return [pre, h('div', { class: 'row' }, ui.button({ id: 'tps-copy', label: 'Copy summary', icon: 'copy', onClick: () => BL.copy(summaryText(), 'Plan summary copied.') }))];
  }

  // ---------- the four analysis tabs under the pictures ----------
  const TABS = [['compare', 'Compare'], ['admin', 'Physics settings'], ['comm', 'Commissioning'], ['summary', 'Summary']];
  const BUILD = { compare: compareTab, admin: adminTab, comm: commTab, summary: summaryTab };
  const compareOn = () => V.wtab === 'compare';
  function dropChart(c) { try { c.destroy(); } catch (e) { /* gone */ } }
  function renderWork() {
    if (!V.workBody || !V.ready) return;
    ui.keepFocus(() => {
      V.tabCharts.forEach(dropChart); V.tabCharts = []; V.ownCharts = []; V.syncW = [];
      BL.clear(V.workBody);
      const kids = withSync(V.syncW, () => BUILD[V.wtab]());
      for (const k of Array.isArray(kids) ? kids : [kids]) if (k) V.workBody.appendChild(k);
    });
    V.dirty = true; V.chartsDirty = true; schedule();
  }
  function setTab(t) {
    if (!BUILD[t]) t = 'summary';
    if (t === 'compare' && V.wtab !== t) V.tabBefore = V.wtab;      // where the second press of Compare goes back to
    V.wtab = t; st.tab = t; BL.store.set('tps', st);
    if (V.tabs.value !== t) V.tabs.set(t, false);
    V.cmpBtn.setPressed(t === 'compare');
    renderWork(); renderStatus(); renderLegend();
  }
  // opened from elsewhere on the page: the tabs come into view and take the focus
  function showTab(t) {
    setTab(t);
    const b = BL.$('tps-tab-' + t);
    if (V.workPanel.scrollIntoView) { try { V.workPanel.scrollIntoView({ block: 'start', behavior: ui.reduced() ? 'auto' : 'smooth' }); } catch (e) { /* not essential */ } }
    if (b && b.focus) { try { b.focus({ preventScroll: true }); } catch (e) { /* not essential */ } }
  }

  // ---------- profile, histogram and the strip of numbers ----------
  function dvhIds() {
    const G = calcGrid(), have = G.structs.filter(s => !s.all).map(s => s.id);
    let ids = Array.isArray(st.dvh) ? st.dvh.filter(i => have.indexOf(i) >= 0) : null;
    if (!ids || !ids.length) ids = [have.indexOf(phOf().target) >= 0 ? phOf().target : have[0]].concat(have.filter(i => i !== phOf().target).slice(0, 2)).filter(Boolean);
    return ids.slice(0, 4);
  }
  // the 80% to 20% penumbra and the width at half the maximum, from a profile across a field
  function edges(pts) {
    let M = 0; for (const p of pts) if (p[1] > M) M = p[1];
    if (!(M > 0)) return null;
    const up = lv => { for (let i = 1; i < pts.length; i++) if (pts[i - 1][1] < lv * M && pts[i][1] >= lv * M) return pts[i - 1][0] + (lv * M - pts[i - 1][1]) / (pts[i][1] - pts[i - 1][1]) * (pts[i][0] - pts[i - 1][0]); return NaN; };
    const dn = lv => { for (let i = pts.length - 1; i > 0; i--) if (pts[i][1] < lv * M && pts[i - 1][1] >= lv * M) return pts[i][0] - (lv * M - pts[i][1]) / (pts[i - 1][1] - pts[i][1]) * (pts[i][0] - pts[i - 1][0]); return NaN; };
    const l20 = up(0.2), l50 = up(0.5), l80 = up(0.8), r80 = dn(0.8), r50 = dn(0.5), r20 = dn(0.2);
    return { max: M, width: r50 - l50, penL: l80 - l20, penR: r20 - r80 };
  }
  // a tile whose number carries the old element id, so tests and notes can still read it
  function tl(id, label, value, unit, o) { const t = ui.tile(Object.assign({ id: id + '-tile', label: label, unit: unit }, o)); t.querySelector('.ui-tile-num').id = id; t.update({ value: value }); return t; }
  // short enough for a tile; the status line gives the full name
  const ALGO_SHORT = { epl: 'Path length', pbc: 'Pencil beam', ccc: 'Collapsed cone', mc: 'Monte Carlo' };
  function updateNumbers() {
    if (!V.tiles || !V.ready) return;
    const T = V.tiles, r = RES.cur, n = numbers(), rx = st.rx.mode !== 'none' ? st.rx.dose : NaN, pc = v => fx1(100 * v / rx) + '% of the prescription', rxOf = v => fx1(100 * v / rx) + '% of Rx', bg = beamGeom(selBeam(), dispGrid()), now = status(), old = now === 'stale';
    if (!n || !(n.max > 0)) { for (const k of ['max', 'mean', 'd95']) T[k].update({ value: '–', sub: 'not calculated yet', state: '' }); T.calc.update({ value: '–', sub: 'not calculated yet' }); }
    else {
      const un = r.algo === 'mc' && uncMean(r) > 0 ? ' ± ' + fmt.fix(100 * uncMean(r), 1) + '%' : '', t = n.t, ok = t && isFinite(rx), good = ok && t.d(95) >= 0.95 * rx, judged = ok && !old && now !== 'running' && now !== 'calculating';
      T.max.update({ value: +n.max.toPrecision(4), sub: isFinite(rx) ? rxOf(n.max) : 'as calculated' });
      T.mean.update({ value: t ? +t.mean.toPrecision(4) : '–', sub: ok ? rxOf(t.mean) : (n.tgt ? n.tgt.name : 'no target') });
      T.d95.update({ value: t ? +t.d(95).toPrecision(4) : '–', sub: ok ? pc(t.d(95)) : (n.tgt ? n.tgt.name : 'no target'), state: judged ? (good ? 'good' : 'warn') : '', stateLabel: judged ? (good ? 'At least 95%' : 'Below 95%') : '' });      // no verdict on a dose that is not the plan's own
      T.calc.update({ value: ALGO_SHORT[r.algo] || algoName(r.algo), sub: compareOn() && pairOf() ? 'result #' + r.id + ', not the comparison' : old ? 'before the last change' : r.algo === 'mc' ? (un ? 'noise' + un + ' (1 SD)' : fmt.count(r.histories) + ' histories') : r.ms ? fmt.fix(r.ms / 1000, 2) + ' s' : 'done' });
    }
    T.ssd.update({ value: fx1(bg.ssd) });
    const under = T.ssd.querySelector('.ui-tile-sub'); V.geo[0].textContent = fx1(bg.depth); V.geo[1].textContent = fx1(bg.rad); BL.clear(under);
    [['depth ', V.geo[0], ' cm, '], ['radiological ', V.geo[1], ' cm']].forEach(q => { under.appendChild(document.createTextNode(q[0])); under.appendChild(h('span', { class: 'tps-nb' }, q[1], q[2])); });      // a line may end after a word, never between a number and its unit
  }
  // the numbers of the current result, kept until the result or its scaling changes
  function numbers() {
    const r = RES.cur; if (!hasDose(r)) return null;
    const k = normK(r), key = [r.id, r.ver, k].join('|');
    if (V.num && V.num.key === key) return V.num;
    const arr = scaled(r, k), tgt = r.grid.structs.find(q => q.id === phOf().target && q.mask);
    V.num = { key: key, max: maxOf(arr), t: tgt ? stats(arr, tgt.mask) : null, tgt: tgt };
    return V.num;
  }
  function updateCharts() {
    if (!V.root || !V.charts.prof || !V.ready) return;
    const G = calcGrid(), pair = compareOn() ? pairOf() : null, cmp = !!pair, A = cmp ? pair[0] : null, B = cmp ? pair[1] : null;
    let list = [];
    if (cmp) { const c = cmpResult(A, B); list = [['A', c.a, c.grid], ['B', c.b, c.grid]]; }
    else if (hasDose(RES.cur) && numbers() && numbers().max > 0) list = [['Dose', scaled(RES.cur), RES.cur.grid]];
    const usePct = st.show.pct && st.rx.mode !== 'none' && !(cmp && st.cmp.mu === 'same'), uf = usePct ? 100 / st.rx.dose : 1, unit = usePct ? '% of prescription' : 'cGy';
    const pr = st.prof, p0 = [pr[0], pr[1]], p1 = [pr[2], pr[3]], len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    const ser = list.map((q, i) => ({ name: q[0], color: '--s' + (i + 1), dash: i ? [5, 3] : null, pts: profile(q[1], q[2], p0, p1).map(p => [p[0], p[1] * uf]) }));
    // two plots need about 300 px: in a pane that is lower, the density waits for the One or the Two layout, and the pane says so
    const cap = V.densNote.parentNode, box = V.pbox.parentNode, tall = box ? box.clientHeight + (cap && !cap.hidden ? cap.offsetHeight : 0) : 0, none = !list.length, room = !(tall > 0 && tall < (none ? 300 : 300 + ui.px(20)));
    // the dose and, on the same distance scale below it, the density the line crosses
    V.charts.prof.set({ x: { label: 'Distance from A', unit: 'cm', min: 0, max: Math.max(1, len) }, y: { label: 'Dose', unit: unit, min: 0 }, series: ser, label: 'Dose profile along the line from A to B', empty: 'No dose calculated yet',
      diff: !room || !ser.length ? null : { label: 'Relative electron density', name: 'density', symmetric: false, min: 0, share: 0.34, series: [{ color: '--s3', pts: profile(G.rho, G, p0, p1) }] } });
    const e = ser.length ? edges(ser[0].pts) : null, P = V.pf;
    // the caption: before a run where the density is, after it the width and the penumbra that the tasks ask for
    const mm = v => (isFinite(v) ? fx1(v * 10, 1) + ' mm' : '–'), note = e ? (cmp ? 'Calculation A: width' : 'Width') + ' at 50% ' + (isFinite(e.width) ? fx1(e.width, 2) + ' cm' : '–') + ', penumbra ' + mm(e.penL) + ' at A, ' + mm(e.penR) + ' at B' : room ? '' : 'One and Two also show the density along this line.';
    if (V.densNote.textContent !== note) V.densNote.textContent = note;
    if (cap && cap.hidden !== !note) cap.hidden = !note;
    P.len.update({ value: fx1(len) });
    P.max.update({ value: e ? fx1(e.max, usePct ? 1 : 0) : '–', unit: usePct ? '%' : 'cGy' });
    P.w50.update({ value: e && isFinite(e.width) ? fx1(e.width, 2) : '–' });
    P.penl.update({ value: e && isFinite(e.penL) ? fx1(e.penL * 10, 1) : '–' }); P.penr.update({ value: e && isFinite(e.penR) ? fx1(e.penR * 10, 1) : '–' });
    // histograms
    const ids = dvhIds().slice(0, cmp ? 2 : 4), dser = [];
    let top = 0;
    for (const q of list) for (const id of ids) { const s = q[2].structs.find(z => z.id === id); if (s && s.mask) top = Math.max(top, stats(q[1], s.mask).max); }
    top = top > 0 ? top * 1.05 : 1;
    const dk = usePct ? 100 / st.rx.dose : 1;
    list.forEach((q, qi) => ids.forEach((id, k) => { const s = q[2].structs.find(z => z.id === id); if (s && s.mask) dser.push({ name: s.name + (cmp ? ' (' + q[0] + ')' : ''), color: '--s' + (k + 1), dash: qi ? [5, 3] : null, pts: dvh(q[1], s.mask, { max: top, bins: 100 }).map(p => [p[0] * dk, p[1]]) }); }));
    V.charts.dvh.set({ x: { label: 'Dose', unit: usePct ? '% of prescription' : 'cGy', min: 0 }, y: { label: 'Share of the structure area', unit: '%', min: 0, max: 100 }, series: dser, label: 'Dose-area histogram of the structures in this slice', empty: 'No dose calculated yet' });
    const rows = [], rx = st.rx.mode !== 'none' ? st.rx.dose : NaN;
    if (list.length) for (const id of ids) {
      const q = list[0], s = q[2].structs.find(z => z.id === id); if (!s || !s.mask) continue;
      const t = stats(q[1], s.mask);
      rows.push({ key: id, s: V.dvhName[id] || (V.dvhName[id] = named(s)), area: fx1(t.n * q[2].h * q[2].h, 1), min: fx1(t.min), mean: fx1(t.mean), max: fx1(t.max), d95: fx1(t.d(95)), d5: fx1(t.d(5)), v: isFinite(rx) ? fx1(t.v(rx)) : '–' });
    }
    V.dvhTable.setRows(rows);
    const r = RES.cur, noisy = !cmp && r && hasDose(r) && r.algo === 'mc' && uncMean(r) > 0;
    V.dvhNote.hidden = !noisy;
    V.dvhNote.textContent = noisy ? 'Monte Carlo noise (about ' + fmt.fix(100 * uncMean(r), 1) + '%) lowers the minimum and raises the maximum of every structure; D95 and the mean are steadier.' : '';
  }

  // ---------- the task of a set-up: the first group of the dock ----------
  function focusSettings() {
    const out = [];
    for (const src of st.focus || []) {
      let re; try { re = new RegExp(src, 'i'); } catch (e) { continue; }
      const byKey = settingsList().filter(s => re.test(s.key)), byLabel = settingsList().filter(s => re.test(s.label || '') && byKey.indexOf(s) < 0);
      for (const s of byKey.concat(byLabel)) if (out.indexOf(s) < 0) out.push(s);
    }
    return out.slice(0, 4);
  }
  function renderTask() {
    if (!V.task) return;
    BL.clear(V.task); V.syncT = [];
    const p = PRESETS.find(q => q.id === st.preset);
    V.taskGroup.hidden = !p;
    if (!p) return;
    const more = st.preset === 'ctcal' ? 'Reset the curve under Physics settings, CT calibration curve.' : st.preset === 'grid' ? 'Change the grid under Patient model, Calculation grid.' : '';
    const box = h('div', { class: 'stack tps-task', id: 'tps-task' }, h('p', null, h('b', { text: p.title })), h('p', { text: p.task[0] }), h('p', { text: p.task[1] }), more ? small(more) : null), fs = focusSettings();
    V.task.appendChild(box);
    if (!fs.length) return;
    const rows = h('div', { class: 'stack', id: 'tps-task-set' }, h('p', { class: 'small', text: 'Settings for this task (physics settings, administrator)' })), fill = () => withSync(V.syncT, () => fs.forEach(s => rows.appendChild(settingRow(s, 'tps-f-'))));
    box.appendChild(rows);
    // their commissioned values come from a fit of the dose model to the beam data; the first one takes a second, so the page paints first
    if (isStandIn() || isFitted(selBeam().beam)) { fill(); return; }
    const wait = small('Reading the commissioned values.'); rows.appendChild(wait);
    afterPaint(() => { const id = setTimeout(() => { if (rows.isConnected) { wait.remove(); fill(); } }, 0); V.off.push(() => clearTimeout(id)); });
  }

  // ---------- the view ----------
  const CSS = [
    '.tps-lv{display:inline-flex;align-items:center;gap:var(--sp-1);font-family:var(--font-m);color:var(--screen-ink)}',
    '.tps-legend{display:flex;flex-wrap:wrap;gap:2px var(--sp-3);align-items:baseline;min-height:calc(var(--t-xs) * 1.5)}',
    '.tps-sw{display:inline-block;flex:none;width:10px;height:10px;border-radius:var(--r-xs);background:var(--c)}',
    '.tps-name{display:inline-flex;align-items:baseline;gap:var(--sp-2);min-width:0}',
    '.tps-line{display:flex;flex-wrap:wrap;align-items:center;gap:2px var(--sp-3);min-width:0}',
    '#view[data-tier="compact"] .tps-more,.tps-hint{display:none}',
    '#view:is([data-tier="wide"],[data-tier="ultra"]) .tps-hint{display:inline}',
    '.tps-nb{white-space:nowrap}',
    // a tool of the bar shows its picture only when the row has no room for its word
    '#tps-tool button:not(.is-wordless)>svg,#tps-compare:not(.is-wordless)>svg{display:none}',
    '.tps-mark{margin-left:auto;padding:0 var(--sp-2);border-radius:var(--r-xs);box-shadow:inset 0 0 0 1px var(--screen-line)}',
    '#tps-info{color:var(--screen-dim)}',
    '#tps-probe{font-family:var(--font-m);color:var(--screen-ink)}',
    '.tps-line.is-probing #tps-info,.tps-line:not(.is-probing) #tps-probe{display:none}',
    '.tps-two{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--sp-3);align-items:end}',
    '.tps-four{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:var(--sp-2)}',
    '.tps-ticks{gap:var(--sp-1)}',
    '.tps-beamlist{gap:var(--sp-1)}',
    '.tps-beamrow{display:flex;gap:var(--sp-1);align-items:center}',
    '.tps-beamrow .tps-beampick{flex:1 1 auto;min-width:0;justify-content:flex-start;text-align:left;white-space:normal}',
    '.tps-3d-box,.tps-slice{display:block;width:100%;height:100%;position:relative}',
    '.tps-admin{border:1px solid var(--warn);border-radius:var(--r-s);overflow:hidden}',
    '.tps-admin-bar{display:flex;flex-wrap:wrap;align-items:center;gap:var(--sp-1) var(--sp-3);padding:var(--sp-2) var(--sp-3);background:var(--warn-bg);color:var(--warn)}',
    '.tps-admin-bar .small{color:var(--ink-2);flex-basis:100%}',
    '.tps-admin-body{padding:var(--sp-3)}',
    '.tps-cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:var(--sp-4);align-items:start}',
    '.tps-wide{grid-column:1/-1}',
    '.tps-flow{columns:2 340px;column-gap:var(--sp-4)}',
    '.tps-flow > *{break-inside:avoid;margin:0 0 var(--sp-4)}',
    '.tps-set{padding:var(--sp-2) 0;border-bottom:1px solid var(--line);display:flex;flex-direction:column;gap:var(--sp-1)}',
    '.tps-set .ui-numbox .ui-num{width:10.5ch}',
    '.tps-set.changed{border-left:3px solid var(--warn);padding-left:var(--sp-2)}',
    '.tps-set-foot{gap:var(--sp-1) var(--sp-3)}',
    '.tps-ctrow{gap:var(--sp-2)}',
    '.tps-sub{display:flex;flex-direction:column;gap:var(--sp-2);min-width:0}',
    '.tps-sub>h4{margin:0;font-family:var(--font-d);font-size:var(--t-m)}',
    '.tps-own-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,190px),1fr));gap:var(--sp-3);align-items:end}',
    '.tps-cmp-row{gap:var(--sp-3) var(--sp-5);align-items:end}',
    '.tps-cm-set{display:flex;flex-wrap:wrap;gap:var(--sp-3) var(--sp-5);align-items:end}',
    '.tps-summary{width:100%;font-family:var(--font-m);font-size:var(--t-xs)}'].join('\n');

  const TOOLS = [['move', 'Move', 'Move beams and lines', 'beam'], ['wl', 'Window', 'Window and level: drag to change the contrast of the CT', 'contrast'], ['edit', 'Edit', 'Edit phantom: drag a structure', 'image'], ['point', 'Point', 'Dose point: press to set the prescription point', 'crosshair']].map(t => ({ value: t[0], label: t[1], title: t[2], icon: t[3] }));
  const LIMITS = 'One transverse slice of a drawn phantom, not a patient, with no patient data. Every field is a long strip. Its reference square has the same engine dose at 10 cm depth, about 1.3 to 2.4 times as wide depending on beam and width. Cobalt-60 and the 1.5 T beam use a depth correction for scatter in water. The water comparison covers surface widths of 2 to 20 cm and depths of 5 to 20 cm at the nominal source distance. Elsewhere the approximation can differ by more than 2.5% (D-21). Narrow strip and square outputs are extrapolations: do not trust widths up to 3 cm for TrueBeam 10 MV, under 2 cm for other filtered 6, 10 and 15 MV beams, or under 1 cm for any beam. The 6 MV depth-loss correction does not establish small-field output accuracy. The dose engines are simplified teaching versions fitted to this program\'s own Monte Carlo and beam models. The commissioning check compares with the beam model unless you bring measurements. ' + MARK;
  const ABOUT = 'The slice is seen from the feet of a supine patient, anterior at the top. Gantry angles follow IEC 61217. The colour wash uses one colour scale from 0 to 110% of the reference (the prescription, or the maximum when nothing is normalised); labelled lines mark the isodose levels you choose. Monte Carlo results show their statistical noise. Settings you change in the administrator panel apply to your calculations only and are flagged until you reset them.';

  // The frame of the page first (head, toolbar, empty panes, the dock's groups, the strip), then on the next frame what needs the
  // patient model, then the 3D view. No dose is calculated until the trainee asks for it.
  function buildFrame(root, arg) {
    const known = arg && PRESETS.some(p => p.id === arg) ? arg : null;
    Object.assign(V, { root: root, ready: false, job: null, sync: [], syncW: [], syncT: [], parts: {}, tabCharts: [], ownCharts: [], off: [], dvhName: {}, hover: null, drag: null, dirty: true, chartsDirty: false, dirty3d: false, tick: 0, img: null, raf: 0, st: null, v3d: null, num: null, tabBefore: '', bannerKey: '', stopped: false, pad: { l: 0, r: 0, t: 0, b: 0 } });
    shownNow = null; pending = false;
    const wb = V.wb = ui.workbench({ id: 'tpsw', section: 'tps', eyebrow: 'Planning', title: 'Planning system', railTitle: 'Plan and patient', stageTitle: 'Dose on one slice', mark: false,
      purpose: 'A pseudo treatment planning system in which the physics settings that are normally locked behind administrator rights can be changed, so you can see how fundamental settings change a dose distribution.',
      presets: { view: 'tps', current: known || st.preset || null, restores: true, state: planSig,
        restoreState: () => {
          // Preserve display preferences, including the chosen plane, but centre the slice even after a reload.
          BL.store.set('tps3d', Object.assign({}, BL.store.get('tps3d', null), { pos: 0 }));
        } }, limits: LIMITS, about: [h('p', { text: ABOUT })] });
    root.appendChild(wb.root);
    // going back keeps what the trainee changed; but only the last plan is kept, so where another set-up was opened since, this one is put in its place
    const put = id => { applyPreset(id); BL.store.set('tps', st); };
    if (known) { if (!wb.setup(known, put) && st.preset !== known) put(known); }
    else if (arg) BL.unknownArg('tps', arg);
    V.wtab = BUILD[st.tab] ? st.tab : 'summary';

    // toolbar: the one primary action, Stop while a Monte Carlo runs, the pointer tool, Compare, zoom
    V.calcBtn = ui.button({ id: 'tps-calc', label: 'Calculate', icon: 'play', kind: 'primary', title: 'Calculate (Ctrl+Enter)', onClick: doCalc });
    V.stopBtn = ui.button({ id: 'tps-stop', label: 'Stop', onClick: doStop }); V.stopBtn.hidden = true;
    V.cmpBtn = ui.button({ id: 'tps-compare', label: 'Compare', size: 'small', pressed: V.wtab === 'compare', title: 'Show two calculations against each other', icon: 'layers', onClick: () => { setTab(compareOn() ? V.tabBefore || 'summary' : 'compare'); if (compareOn() && !pairOf()) ui.announce(NEED_TWO); } });
    wb.toolbar.appendChild(V.calcBtn); wb.toolbar.appendChild(V.stopBtn);
    wb.toolbar.appendChild(ui.seg({ id: 'tps-tool', size: 'small', ariaLabel: 'Pointer tool', items: TOOLS, value: st.tool, onChange: v => { st.tool = v; BL.store.set('tps', st); } }));
    wb.toolbar.appendChild(V.cmpBtn);
    wb.primary(V.calcBtn);

    // the panes: the slice, the 3D view, the histogram and the profile with the density it crosses
    V.cv = h('canvas', { class: 'stage', id: 'tps-stage' });
    V.legend = h('span', { class: 'tps-legend', id: 'tps-legend' });
    V.box3d = h('div', { class: 'tps-3d-box' });
    V.densNote = h('span', { id: 'tps-prof-now' }); V.pbox = null;
    const dbox = h('div', { class: 'tps-slice' }), pbox = h('div', { class: 'tps-slice' });
    const redraw = k => () => { if (V.ready && V.charts[k]) { V.chartsDirty = true; schedule(); } };
    const paneMin = Math.round(ui.px(380));       // at a larger text size a picture needs more room before two stand side by side
    V.panes = wb.panes([{ id: 'slice', title: 'Slice', el: h('div', { class: 'tps-slice' }, V.cv), caption: V.legend, min: paneMin, onShow: () => { V.dirty = true; schedule(); } },
      { id: '3d', title: '3D dose', short: '3D', el: V.box3d, caption: BL.tps3d ? 'The one slice, repeated over ' + BL.tps3d.LEN + ' cm along the couch.' : null, min: paneMin, onShow: () => { V.dirty3d = true; schedule(); } },
      { id: 'dvh', title: 'Histogram', el: dbox, min: paneMin, onShow: redraw('dvh') }, { id: 'prof', title: 'Profile', el: pbox, caption: V.densNote, min: paneMin, onShow: redraw('prof') }], { layouts: ['single', 'two', 'four'], layout: 'two' });      // the slice and the 3D view at full height; Four is one press away and a stored choice is kept
    // the run comes first in the bar, then which picture shows (the kit puts its two choices where the bar ends)
    const firstOf = wb.toolbar.querySelector('#tpsw-pane-switch');
    if (firstOf) { wb.toolbar.insertBefore(V.calcBtn, firstOf); wb.toolbar.insertBefore(V.stopBtn, firstOf); }
    V.pans = !(ui.tier && ui.tier() === 'compact');
    V.st = ui.stage(V.cv, { world: { x0: 0, x1: phOf().w, y0: 0, y1: phOf().h }, pad: V.pad, minH: 150, maxH: 820, maxZoom: 6, pan: V.pans, draw: drawStage, onView: S => { if (!V.pans) V.cv.style.touchAction = S.zoomed() ? 'none' : 'pan-x pan-y'; }, onPointer: pointer, onKey: stageKey, describe: describeSlice,
      label: 'Dose on the transverse slice', keys: 'Left and right arrow keys turn the selected beam (Shift for 5 degrees), Enter calculates, plus, minus and 0 zoom. Zoomed in, the arrow keys move the picture and Shift with an arrow turns the beam.',
      height: cw => {
        // room is kept for the colour bar where it costs the image least: beside it or under it
        const ph = phOf(), cap = ui.stage.cap(V.cv), free = !isFinite(cap), band = barBand(), need = barSide(), hh = free ? cw * ph.h / ph.w + band : Math.max(150, cap);
        const side = !free && Math.min((cw - need) / ph.w, hh / ph.h) >= Math.min(cw / ph.w, (hh - band) / ph.h);
        V.pad.t = V.pad.l = free ? 0 : 2; V.pad.r = side ? need : V.pad.l; V.pad.b = side ? 2 : band;
        return hh;
      } });
    // a caption that takes another line changes the height of its picture, not of the stage: the kit then measures again
    if (window.ResizeObserver) { const ro = new ResizeObserver(() => requestAnimationFrame(() => { if (V.root === root) V.panes.apply(); })); ro.observe(V.legend.parentNode || V.legend); ro.observe(V.densNote.parentNode || V.densNote); V.off.push(() => ro.disconnect()); }
    V.st.tools('tps').forEach(b => wb.toolbar.appendChild(b));
    V.pbox = pbox; V.charts = { prof: new BL.Chart(pbox, { aspect: 0.6, minH: 110 }), dvh: new BL.Chart(dbox, { aspect: 0.6, minH: 110 }) };

    // the status line: the state of the result, what it is or what lies under the pointer, and the limit of the page
    V.sInfo = h('span', { id: 'tps-info' }); V.probe = h('span', { id: 'tps-probe' }); V.chipKey = null; V.infoKey = null;
    V.line = h('span', { class: 'tps-line' }, V.sInfo, V.probe, h('span', { class: 'tps-mark', id: 'tps-mark', text: MARK }));
    if (ui.onTier) V.off.push(ui.onTier(() => renderStatus()));

    // the strip: the numbers of the result, then the geometry of the selected beam
    // the target's D95 leads: whether the target is covered is the first question of a plan
    V.tiles = { d95: ui.tile({ id: 'tps-tile-d95', label: 'Target D95', unit: 'cGy', value: '–', sub: 'not calculated yet', help: 'The dose that 95% of the target area receives or exceeds. The goal here is at least 95% of the prescription.' }), max: ui.tile({ id: 'tps-tile-max', label: 'Maximum dose', unit: 'cGy', value: '–', sub: 'not calculated yet', help: 'The highest dose in the slice, for the monitor units entered (after any normalisation). Rx is the prescription.' }),
      mean: ui.tile({ id: 'tps-tile-mean', label: 'Target mean dose', unit: 'cGy', value: '–', sub: 'not calculated yet' }),
      calc: ui.tile({ id: 'tps-tile-calc', label: 'Calculation', value: '–', sub: 'not calculated yet', help: 'The algorithm and, for Monte Carlo, the histories and the statistical noise (1 SD, over the cells above half the maximum).' }),
      ssd: tl('tps-ssd', 'Beam SSD', '–', 'cm', { sub: '–', help: 'The distance from the source to the surface along the axis of the selected beam. Under it stand the depth of the isocentre and its radiological depth: the same depth with each step weighted by the relative electron density.' }) };
    V.geo = [h('span', { id: 'tps-depth' }), h('span', { id: 'tps-rad' })];
    wb.strip.set(Object.keys(V.tiles).map(k => V.tiles[k]), { lead: V.tiles.d95 });

    // the dock: the algorithm always in view, then the groups (the kit keeps the later ones closed until they are wanted)
    const note = small('', 'tps-algo-note'), setNote = () => { const a = algoList().find(q => q.id === st.algo); note.textContent = a && a.note ? a.note : ''; };
    const algo = withSync((V.parts.algo = { sync: [], body: null, build: null }).sync, () => { setNote(); V.sync.push(setNote); return selectOf('tps-algo', algoList().map(a => [a.id, a.name]), () => st.algo, v => { st.algo = v; setNote(); changed(); syncAll(); }, 'Calculation algorithm'); });
    const group = (id, title, kids) => { const g = ui.group(title, kids, { collapsible: true, id: 'tps-' + id }); wb.rail.appendChild(g); return g; };
    wb.rail.appendChild(ui.group('Calculation', [algo, note]));
    V.task = h('div', { id: 'tps-taskbox' }); V.taskGroup = group('g-task', 'Task', V.task);
    group('tab-plan', 'Beams', part('beams', beamsPart)); group('g-beam', 'Selected beam', part('beam', beamPart));
    group('g-rx', 'Prescription and normalisation', part('rx', rxPart));
    group('tab-patient', 'Patient model', part('patient', patientPart)); group('g-structs', 'Structures and density', part('structs', structsPart));
    group('g-lines', 'Histogram and profile line', part('lines', linesPart)); group('g-display', 'Display', part('display', displayPart));
    V.part3d = h('div', { class: 'stack' }); group('g-3d', '3D view', V.part3d);
    if (hasNamed()) wb.notice(ui.notice({ id: 'tps-notice', textId: 'tps-machine-notice' }));

    // the analysis: tables for the histogram and the profile, then the four tabs
    V.banner = h('div', { class: 'stack span-all', id: 'tps-banner', hidden: true });
    V.dvhTable = ui.table({ id: 'tps-dvh-table', caption: 'Dose in the structures of the histogram, in cGy, and their area', empty: 'No dose calculated yet', rows: [], columns: [{ key: 's', label: 'Structure', rowHeader: true }, { key: 'min', label: 'Min', num: true }, { key: 'mean', label: 'Mean', num: true }, { key: 'max', label: 'Max', num: true }, { key: 'd95', label: 'D95', num: true }, { key: 'd5', label: 'D5', num: true }, { key: 'v', label: 'V100, %', num: true }, { key: 'area', label: 'cm²', num: true }] });
    V.dvhNote = small(''); V.dvhNote.hidden = true;
    V.pf = { len: tl('tps-pf-len', 'Line length', '–', 'cm'), max: tl('tps-pf-max', 'Maximum on the line', '–', 'cGy'), w50: tl('tps-pf-w50', 'Width at 50%', '–', 'cm'), penl: tl('tps-pf-penl', 'Penumbra 80 to 20%, A side', '–', 'mm'), penr: tl('tps-pf-penr', 'Penumbra 80 to 20%, B side', '–', 'mm') };
    V.tabs = ui.tabs({ id: 'tps-tab', items: TABS, value: V.wtab, label: 'Analysis', onChange: v => setTab(v) });
    V.workBody = h('div', { id: 'tps-workbody', class: 'stack' }); V.tabs.panel.appendChild(V.workBody);
    V.workPanel = h('section', { class: 'span-all stack', id: 'tps-work', 'aria-labelledby': 'tps-work-title' }, h('h3', { class: 'sr', id: 'tps-work-title', text: 'Compare, physics settings, commissioning and summary' }), V.tabs, V.tabs.panel);
    wb.panels.appendChild(V.banner); wb.panels.appendChild(V.workPanel);
    wb.panels.appendChild(ui.panel('Dose-area histogram (this slice)', [V.dvhTable, V.dvhNote], { id: 'tps-dvh-panel', span: 'all', help: 'The slice has area rather than volume, so this is a dose-area histogram: the share of each structure that receives at least the dose on the horizontal axis.' }));
    wb.panels.appendChild(ui.panel('Profile along the white line', [ui.tiles(Object.keys(V.pf).map(k => V.pf[k]), { dense: true })], { id: 'tps-prof-panel', span: 'all', help: 'Drag the line or its ends A and B on the picture. A line along the beam axis gives a depth-dose curve; a line across it gives a profile.' }));

    // the trace walks the profile; the same place is marked on the line in the slice
    wb.trace({ chart: V.charts.prof, datum: q => {
      const p = st.prof, L = Math.hypot(p[2] - p[0], p[3] - p[1]); if (!(L > 0) || !q || !isFinite(q.x)) return null;
      const f = clamp(q.x / L, 0, 1), c = V.st.toScreen(p[0] + f * (p[2] - p[0]), p[1] + f * (p[3] - p[1])), nx = -(p[3] - p[1]) / L * 12, ny = (p[2] - p[0]) / L * 12;
      return { canvas: V.cv, line: [c[0] - nx, c[1] - ny, c[0] + nx, c[1] + ny], ring: c };
    } });
    for (const d of [['turn', ['Left', 'Right'], 'Turn the selected beam by 1 degree (with Shift 5)', 'the slice'], ['pan', ['Arrows'], 'Move the picture when it is zoomed in (Shift with an arrow then turns the beam)', 'the slice'], ['enter', ['Enter'], 'Calculate', 'the slice'], ['compare', ['Enter'], 'Compare two calculations, or go back to one', 'the Compare button'], ['reset', ['Enter'], 'Reset the physics settings to the commissioned model', 'the Reset all button, Physics settings']])
      V.off.push(ui.keys.describe({ id: 'tps-key-' + d[0], keys: d[1], label: d[2], where: d[3] }));
  }
  function fillPage() {
    V.ready = true;
    renderTask(); redo.apply(null, DOCK); renderBanner(); updateNumbers(); draw(); renderLegend(); renderWork(); updateCharts(); renderStatus();
    requestAnimationFrame(() => {
      if (!V.root || !V.ready || V.v3d) return;
      try { if (BL.tps3d) V.v3d = BL.tps3d.mount({ box: V.box3d, controls: V.part3d, predict: el => { V.predict = el; V.wb.predictSlot(el); } }); } catch (e) { console.error(e); V.v3d = null; }
    });
  }

  BL.views.tps = {
    enter(root, arg) {
      BL.addStyle('tps', CSS);
      OWNST.keep = OWN_KINDS.some(k => ownKept().includes(ownKey(k[0])));
      loadState();
      buildFrame(root, arg);
      renderStatus(); renderLegend();
      requestAnimationFrame(() => { if (V.root === root && !V.ready) fillPage(); });
    },
    leave() {
      ownLeave();
      if (V.raf) { cancelAnimationFrame(V.raf); V.raf = 0; }
      stopMC(); pending = false; fitting = null;
      for (const f of V.off) { try { if (typeof f === 'function') f(); } catch (e) { /* gone */ } }
      V.tabCharts.forEach(dropChart); Object.keys(V.charts).forEach(k => dropChart(V.charts[k]));
      if (V.st) { try { V.st.destroy(); } catch (e) { /* gone */ } V.st = null; }
      if (V.v3d) { try { V.v3d.destroy(); } catch (e) { /* gone */ } V.v3d = null; }
      V.charts = {}; V.tabCharts = []; V.off = []; V.parts = {}; V.root = null; V.wb = null; V.ready = false; V.job = null; V.drag = null;
      if (st) BL.store.set('tps', st);
    },
  };
  // the short name stands in the set-up switcher's button; the full title stands in its list and over the task
  const SHORT = { lung: 'Tumour in lung', hip: 'Metal hip', grid: 'Calculation grid', contamination: 'Electron contamination', ctcal: 'Wrong CT curve', medium: 'Dose to medium', sourcesize: 'Source size', wedge: 'Wedged field', opposed: 'Opposed pair and box', mcnoise: 'Monte Carlo noise' };
  BL.addSection('planning', 'tps', 'Planning system', 10, ['romp']);
  BL.addPresets('tps', PRESETS.map(p => ({ id: p.id, title: p.title, short: SHORT[p.id] })));

  // ---------- for tests and other files ----------
  // calcNow(): a calculation run to the end at once (the Monte Carlo too, in large steps). Returns the result.
  function calcNow(ms) {
    ensure();
    if (st.algo !== 'mc') return runAnalytic();
    const r = startMC();
    let guard = 0;
    while (mc && guard++ < 100000) stepMC(ms || 200);
    return r;
  }
  BL.tps = { phantoms: PH, order: PH_ORDER, presets: PRESETS, build: build, redOf: redOf, curve: () => baseCurve(), sample: sample, probe: probe, profile: profile, dvh: dvh, stats: stats, isolines: isolines, resample: resample, gamma: gamma, compare: compare, edges: edges,
    beamGeom: beamGeom, engine: eng, state: () => ensure(), results: () => RES.list, current: () => RES.cur, load: id => { ensure(); const ok = applyPreset(id); if (ok && V.root) { V.st.setWorld({ x1: phOf().w, y1: phOf().h }); changed(); redoAll(); } return ok; },
    calcNow: calcNow, status: status, changes: changes, commissioned: commissioned, effective: effective, normK: normK, summary: summaryText, grid: calcGrid, setOver: (key, v) => { ensure(); const s = settingsList().find(q => q.key === key); if (!s) return false; setOver(s, v); return true; }, touch: () => { ensure(); sigNow = jobSig(); }, loadMachineMlc: loadMachineMlc, own: { calc: ownCalc, compare: ownCompare, gamma1D: gamma1D, sample: ownSample, run: ownRun, table: ownTable, stripFor: stripFor, state: OWNST }, beamItems: beamItems, setBeamModel: (id) => { ensure(); fitting = null; for (const q of st.beams) if (q === selBeam() || st.linkIso) q.beam = id; changed(); return id; }, stage: () => V.st, charts: () => V.charts, stopMC: stopMC, jobSig: () => jobSig(), isStandIn: isStandIn };

})();
