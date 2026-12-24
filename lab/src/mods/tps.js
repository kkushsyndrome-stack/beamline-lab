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
  const PH = {}, PH_ORDER = [];
  function addPhantom(p) { if (!PH[p.id]) PH_ORDER.push(p.id); PH[p.id] = p; }
  addPhantom({ id: 'tank', name: 'Water tank', w: 44, h: 30, iso: [22, 14], target: 'target', body: 'water',
    about: 'A tank of water 34 cm wide and 24 cm deep with a flat surface. The target is only a drawn region: it is water.',
    structs: [['water', 'Water', 'body', '#8fa0bb'], ['target', 'Target (drawn in water)', 'target', '#ff6b81']],
    shapes: [['r', 22, 16, 17, 12, 0, 'water'], ['e', 22, 14, 2, 2, 0, 'target']] });
  addPhantom({ id: 'slab', name: 'Slab phantom, lung and bone inserts', w: 44, h: 30, iso: [15, 18], target: 'target', body: 'slab',
    about: 'Water-equivalent slabs 34 cm wide and 24 cm deep. A lung-equivalent insert (10 cm wide, 8 cm thick) sits on the left and a bone-equivalent insert (10 cm wide, 3 cm thick) on the right, both starting 3 cm below the surface.',
    structs: [['slab', 'Slab phantom', 'body', '#8fa0bb'], ['lung', 'Lung insert', 'lung', '#62d2e8'], ['bone', 'Bone insert', 'bone', '#e9dfc0'], ['target', 'Target behind the lung insert', 'target', '#ff6b81'], ['shadow', 'Region behind the bone insert', 'oar', '#b6a1ff']],
    shapes: [['r', 22, 16, 17, 12, 0, 'slab'], ['r', 15, 11, 5, 4, -740, 'lung'], ['r', 29, 8.5, 5, 1.5, 1200, 'bone'], ['e', 15, 18, 1.5, 1.5, 0, 'target'], ['r', 29, 12, 2, 1, 0, 'shadow']] });
  addPhantom({ id: 'thorax', name: 'Thorax, tumour in lung', w: 44, h: 30, iso: [13.3, 14], target: 'gtv', body: 'body', letters: true,
    about: 'A chest 34 cm wide and 22 cm front to back: two lungs, heart and mediastinum, sternum, a vertebra with the spinal cord, and a 3 cm tumour in the middle of the right lung (the left of the picture).',
    structs: [['body', 'Body', 'body', '#8fa0bb'], ['lungr', 'Right lung (less the tumour)', 'lung', '#62d2e8'], ['lungl', 'Left lung', 'lung', '#5fa8ff'], ['heart', 'Heart', 'oar', '#f6a5c0'], ['cord', 'Spinal cord', 'oar', '#ffd166'], ['gtv', 'Tumour', 'target', '#ff6b81']],
    shapes: [['e', 22, 15, 17, 11, 30, 'body'], ['e', 13.5, 14, 5.6, 7, -740, 'lungr'], ['e', 30.5, 14, 5.6, 7, -740, 'lungl'], ['e', 23, 13.2, 4.2, 4.6, 40, 'heart'],
      ['e', 22, 5.4, 2.2, 0.7, 500, null], ['e', 22, 21, 2.1, 1.9, 350, null], ['e', 22, 23.3, 0.75, 0.75, 30, 'cord'], ['e', 13.3, 14, 1.5, 1.5, 30, 'gtv']] });
  addPhantom({ id: 'pelvis', name: 'Pelvis, prostate', w: 44, h: 30, iso: [22, 15.2], target: 'prostate', body: 'body', letters: true, option: ['hip', 'Metal hip prosthesis on the patient’s left'],
    about: 'A pelvis 36 cm wide and 23 cm front to back: bladder, prostate, rectum, sacrum, and the two femoral heads in their sockets. One femoral head can be replaced by a metal prosthesis.',
    structs: [['body', 'Body', 'body', '#8fa0bb'], ['femr', 'Right femoral head', 'bone', '#b6a1ff'], ['feml', 'Left femoral head', 'bone', '#9d8cf0'], ['hip', 'Hip prosthesis (metal)', 'metal', '#ffffff'],
      ['bladder', 'Bladder', 'oar', '#ffd166'], ['rectum', 'Rectum', 'oar', '#d9a36a'], ['prostate', 'Prostate', 'target', '#ff6b81']],
    shapes: [['e', 22, 15, 18, 11.5, 25, 'body'], ['e', 10.8, 15, 3.6, 3.4, 600, null], ['e', 33.2, 15, 3.6, 3.4, 600, null], ['e', 10.3, 15, 2.4, 2.4, 420, 'femr'], ['e', 33.7, 15, 2.4, 2.4, 420, 'feml'],
      ['e', 22, 22, 3.6, 1.7, 400, null], ['e', 22, 10.6, 3.6, 2.6, 5, 'bladder'], ['e', 22, 18.9, 1.6, 1.5, 10, 'rectum'], ['e', 22, 15.2, 2.2, 1.9, 35, 'prostate']] });
  addPhantom({ id: 'head', name: 'Head, target near an air sinus', w: 33, h: 22.5, iso: [19, 10], target: 'target', body: 'body', letters: true,
    about: 'A head 16 cm wide and 19 cm front to back: scalp, skull, brain, an air-filled frontal sinus, the brainstem and a 2.4 cm target.',
    structs: [['body', 'Head', 'body', '#8fa0bb'], ['skull', 'Skull', 'bone', '#e9dfc0'], ['brain', 'Brain', 'oar', '#7be0a0'], ['sinus', 'Air sinus', 'lung', '#62d2e8'], ['stem', 'Brainstem', 'oar', '#ffd166'], ['target', 'Target', 'target', '#ff6b81']],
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
  const WL = { soft: [400, 40, 'Soft tissue'], lung: [1500, -600, 'Lung'], bone: [2000, 300, 'Bone'], wide: [4000, 1000, 'Wide'] };
  const rgb = c => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
  const V = { root: null, sync: [], tick: 0, hover: null, drag: null, charts: {}, tabCharts: [] };
  const nstr = v => (isFinite(v) ? String(+(+v).toPrecision(7)) : '');
  const ensure = () => { if (!st) loadState(); return st; };
  const phOf = () => PH[st.phantom] || PH.thorax;
  const resById = id => RES.list.find(r => r.id === id) || null;
  const hasDose = r => !!(r && r.dose && r.dose.length && (r.done || r.running || r.stopped));
  const wlOf = () => (st.wl === 'custom' && Array.isArray(st.wlc) ? [st.wlc[0], st.wlc[1]] : (WL[st.wl] || WL.soft).slice(0, 2));
  const fx1 = (v, d) => (isFinite(v) ? fmt.fix(v, d === undefined ? 1 : d) : '–');
  const maxOf = a => { let m = 0; for (let i = 0; i < a.length; i++) if (a[i] > m) m = a[i]; return m; };
  function scaled(r, k) { const o = new Float32Array(r.dose.length), kk = k === undefined ? normK(r) : k; for (let i = 0; i < o.length; i++) o[i] = r.dose[i] * kk; return o; }

  let cmpCache = null;
  function cmpResult(A, B) {
    const c = st.cmp, norm = c.mu === 'norm', kA = norm ? normK(A) : 1, kB = norm ? normK(B) : 1, live = A.running || B.running;
    const key = [A.id, live ? Math.floor(A.ver / 12) : A.ver, B.id, live ? Math.floor(B.ver / 12) : B.ver, kA, kB, c.dd, c.dta, c.local, c.cut].join('|');
    if (!cmpCache || cmpCache.key !== key) cmpCache = { key: key, c: compare({ dose: A.dose, grid: A.grid, k: kA }, { dose: B.dose, grid: B.grid, k: kB }, c) };
    return cmpCache.c;
  }
  // What the stage shows now: the current result, or in the Compare tab the chosen view of two results.
  function shown() {
    const A = resById(st.cmp.a), B = resById(st.cmp.b);
    if (compareOn() && hasDose(A) && hasDose(B)) {
      const c = cmpResult(A, B), m = st.cmp.map;
      if (m === 'gamma') return { kind: 'gamma', arr: c.gamma.map, grid: c.grid, ref: c.max, c: c, name: 'Gamma index, B against A' };
      if (m === 'diff') return { kind: 'diff', arr: c.diff, grid: c.grid, ref: c.max, c: c, name: 'B minus A' };
      return { kind: 'dose', arr: m === 'b' ? c.b : c.a, grid: c.grid, ref: c.max, c: c, r: m === 'b' ? B : A, name: m === 'b' ? 'B: ' + B.label : 'A: ' + A.label };
    }
    const r = RES.cur;
    if (!hasDose(r)) return { kind: 'none' };
    const arr = scaled(r), ref = st.rx.mode === 'none' ? maxOf(arr) : st.rx.dose;
    return { kind: 'dose', arr: arr, grid: r.grid, ref: ref, r: r, name: r.label };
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

  // the stage's drawing function: CT, dose wash with the 'dose' colour map, structures, labelled isodose lines, beams, probe, colour bar
  function draw() {
    V.dirty = false;
    if (V.st) V.st.drawNow();
    renderProbe();
  }
  function drawStage(g, S) {
    const ph = phOf(), G = calcGrid(), sh = shown(), ACC = '#ffb347', DIM = '#9fb0cc', ink = BL.css('--screen-ink') || '#dfe7f3', halo = BL.css('--screen') || '#070b12';
    const p0 = S.toScreen(0, 0), p1 = S.toScreen(ph.w, ph.h), pw = p1[0] - p0[0], phh = p1[1] - p0[1];
    g.imageSmoothingEnabled = true; g.drawImage(imageCanvas(), p0[0], p0[1], pw, phh);
    if (sh.arr && st.show.wash) { g.imageSmoothingEnabled = !st.show.voxels; g.drawImage(washCanvas(sh.arr, sh.grid, sh.kind, sh.ref), p0[0], p0[1], pw, phh); g.imageSmoothingEnabled = true; }
    if (st.show.structs) { g.lineWidth = 1.4; G.structs.forEach((s, i) => { g.strokeStyle = s.col; g.globalAlpha = s.all ? 0.55 : 0.95; strokeSegs(g, contoursOf(G)[i], S); }); g.globalAlpha = 1; }
    if (sh.arr && st.show.iso && sh.kind === 'dose') {
      st.levels.forEach(l => {
        const segs = isolines(sh.arr, sh.grid, l * sh.ref / 100), col = LV(l), rx = st.rx.mode !== 'none' && l === 100;
        g.strokeStyle = col; g.lineWidth = rx ? 2 : 1.5; strokeSegs(g, segs, S);
        let best = -1, bx = -1; for (let i = 0; i < segs.length; i += 4) if (segs[i] > bx) { bx = segs[i]; best = i; }
        if (best >= 0) { const q = S.toScreen(segs[best], segs[best + 1]); S.text((st.show.pct ? l + '%' : fx1(l * sh.ref / 100, 0)), q[0] + 5, q[1] + 4, { size: 11, color: col, mono: true }); }
      });
    }
    if (st.show.voxels) { g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = 1; g.beginPath(); for (let x = 0; x <= ph.w + 1e-9; x += G.h) { const a = S.toScreen(x, 0), b = S.toScreen(x, ph.h); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); } for (let y = 0; y <= ph.h + 1e-9; y += G.h) { const a = S.toScreen(0, y), b = S.toScreen(ph.w, y); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); } g.stroke(); }
    // beam rays
    if (st.show.beams) st.beams.forEach((b, i) => {
      const a = beamAxes(b), sel = i === st.sel, col = sel ? ACC : DIM, P = (t, l) => S.toScreen(a.sx + a.ux * t + a.vx * l * t / a.sad, a.sy + a.uy * t + a.vy * l * t / a.sad);
      g.strokeStyle = col; g.lineWidth = sel ? 1.6 : 1; g.setLineDash([]);
      for (const l of [b.offset - b.width / 2, b.offset + b.width / 2]) { const p = P(a.sad - 45, l), q = P(a.sad + 35, l); g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke(); }
      g.setLineDash([5, 4]); { const p = P(a.sad - 45, 0), q = P(a.sad + 35, 0); g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke(); } g.setLineDash([]);
      if (b.wedge) { const p = P(a.sad - 20, b.offset - b.width / 2), q = P(a.sad - 20, b.offset + b.width / 2); g.lineWidth = 3; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke(); }
      const hp = S.toScreen(handlePos(b)[0], handlePos(b)[1]); g.fillStyle = col; g.beginPath(); g.arc(hp[0], hp[1], sel ? 9 : 7.5, 0, TAU); g.fill();
      S.text(String(i + 1), hp[0], hp[1] + 0.5, { size: 11, color: '#10151f', align: 'center', baseline: 'middle', halo: false, weight: 700 });
      S.text(fmt.fix(b.gantry, b.gantry % 1 ? 1 : 0) + '°', hp[0], hp[1] - 16, { size: 11, color: col, align: 'center', mono: true });
      const q = S.toScreen(b.iso[0], b.iso[1]); g.lineWidth = 1.5; g.strokeStyle = col; g.beginPath(); g.moveTo(q[0] - 6, q[1]); g.lineTo(q[0] + 6, q[1]); g.moveTo(q[0], q[1] - 6); g.lineTo(q[0], q[1] + 6); g.stroke();
    });
    // profile line, prescription point and probe
    const pr = st.prof, a0 = S.toScreen(pr[0], pr[1]), a1 = S.toScreen(pr[2], pr[3]);
    g.setLineDash([6, 4]); g.strokeStyle = '#ffffff'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(a0[0], a0[1]); g.lineTo(a1[0], a1[1]); g.stroke(); g.setLineDash([]);
    [[a0, 'A'], [a1, 'B']].forEach(p => { g.beginPath(); g.arc(p[0][0], p[0][1], 8, 0, TAU); g.fillStyle = '#2b3447'; g.fill(); g.strokeStyle = '#ffffff'; g.lineWidth = 1.2; g.stroke(); S.text(p[1], p[0][0], p[0][1] + 0.5, { size: 11, align: 'center', baseline: 'middle', halo: false, weight: 700 }); });
    if (st.rx.mode === 'point') { const q = S.toScreen(st.rx.pt[0], st.rx.pt[1]); g.strokeStyle = '#ff6b81'; g.lineWidth = 1.6; g.beginPath(); g.arc(q[0], q[1], 6, 0, TAU); g.moveTo(q[0] - 10, q[1]); g.lineTo(q[0] + 10, q[1]); g.moveTo(q[0], q[1] - 10); g.lineTo(q[0], q[1] + 10); g.stroke(); }
    if (V.hover) { const q = S.toScreen(V.hover[0], V.hover[1]); g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 1; g.beginPath(); g.moveTo(q[0] - 8, q[1]); g.lineTo(q[0] + 8, q[1]); g.moveTo(q[0], q[1] - 8); g.lineTo(q[0], q[1] + 8); g.stroke(); }
    // orientation, scale bar, colour bar, teaching mark
    S.text('A', p0[0] + pw / 2, p0[1] + 14, { size: 12, align: 'center', color: ink }); S.text('P', p0[0] + pw / 2, p1[1] - 6, { size: 12, align: 'center', color: ink });
    S.text('R', p0[0] + 8, p0[1] + phh / 2 + 4, { size: 12, color: ink }); S.text('L', p1[0] - 8, p0[1] + phh / 2 + 4, { size: 12, align: 'right', color: ink });
    S.scaleBar({ x: p0[0] + 16, y: p1[1] - 24, maxPx: 90 });
    S.text(MARK, p1[0] - 10, p1[1] - 8, { size: 11, align: 'right', color: 'rgba(255,200,120,0.95)' });
    if (sh.kind === 'none') S.text('No dose yet. Press Calculate (Ctrl+Enter).', p0[0] + pw / 2, p0[1] + 36, { size: 14, align: 'center', color: ink });
    else if (st.show.wash && (sh.kind === 'dose' || sh.kind === 'diff')) {
      const bh = Math.max(70, Math.min(160, phh - 110)), bx = p1[0] - 74, by = p0[1] + 34;
      g.fillStyle = 'rgba(7,11,18,0.72)'; g.fillRect(bx - 8, by - 24, 72, bh + 38);
      if (sh.kind === 'dose') {
        const pct = st.show.pct && st.rx.mode !== 'none' || st.rx.mode === 'none' && st.show.pct, top = DOSE_TOP * sh.ref;
        if (pct) S.colorBar(BL.ui.colormap('dose'), { x: bx, y: by, w: 12, h: bh, min: 0, max: DOSE_TOP * 100, ticks: [0, 25, 50, 75, 100], label: 'Dose', unit: st.rx.mode === 'none' ? '% of max' : '% of Rx' });
        else S.colorBar(BL.ui.colormap('dose'), { x: bx, y: by, w: 12, h: bh, min: 0, max: top, ticks: [0, 0.25, 0.5, 0.75, 1].map(f => +(f * sh.ref).toPrecision(3)), label: 'Dose', unit: 'cGy' });
      } else { const Rg = st.cmp.range / 100 * sh.ref; S.colorBar(BL.ui.colormap('diff'), { x: bx, y: by, w: 12, h: bh, min: -Rg, max: Rg, ticks: [-Rg, 0, Rg].map(v => +v.toPrecision(3)), label: 'B - A', unit: 'cGy' }); }
    }
  }
  function renderProbe() {
    if (!V.probe) return;
    const p = V.hover;
    if (!p) { V.probe.textContent = 'Move over the picture to read the density and dose under the pointer.'; return; }
    const G = calcGrid(), sh = shown(), pr = probe(G, sh.kind === 'dose' && sh.arr && sh.grid === G ? sh.arr : null, p[0], p[1]);
    if (!pr) { V.probe.textContent = 'Outside the phantom'; return; }
    const D = dispGrid(), j = cellAt(D, p[0], p[1]), hu = j >= 0 ? D.hu[j] : pr.hu;
    let t = 'x ' + fx1(p[0]) + ', y ' + fx1(p[1]) + ' cm  |  CT ' + hu + ' HU  |  density ' + fmt.fix(pr.red, 2) + ' (' + pr.mat + ')' + (pr.struct ? '  |  ' + pr.struct : '');
    if (sh.kind !== 'none' && sh.arr && !compareOn()) {
      const v = sample(sh.arr, sh.grid, p[0], p[1]);
      t += '  |  dose ' + fx1(v) + ' cGy' + (st.rx.mode !== 'none' ? ' (' + fx1(100 * v / st.rx.dose) + '% of Rx)' : '');
    } else if (sh.kind !== 'none' && sh.arr) t += '  |  ' + (sh.kind === 'gamma' ? 'gamma ' + fmt.sig(sample(sh.arr, sh.grid, p[0], p[1]), 3) : (sh.kind === 'diff' ? 'B minus A ' : 'dose ') + fx1(sample(sh.arr, sh.grid, p[0], p[1])) + ' cGy');
    V.probe.textContent = t;
  }

  // ---------- pointer and keyboard on the stage ----------
  function toCm(ev) {
    const c = V.cv, r = c.getBoundingClientRect(), ph = phOf(), S = V.st, w = r.width || S.w, hgt = r.height || S.h;
    const w0 = S.toWorld(((ev.clientX || 0) - r.left) / w * S.w, ((ev.clientY || 0) - r.top) / hgt * S.h);
    return [clamp(w0[0], 0, ph.w), clamp(w0[1], 0, ph.h)];
  }
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  function segDist(p, a, b) { const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy, t = L ? clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L, 0, 1) : 0; return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); }
  function pick(p) {
    for (let k = 0; k < st.beams.length; k++) { const i = (st.sel + k) % st.beams.length; if (dist(p, handlePos(st.beams[i])) < 0.9) return { kind: 'gantry', i: i }; }
    const b = selBeam();
    if (dist(p, b.iso) < 0.7) return { kind: 'iso' };
    if (dist(p, st.prof.slice(0, 2)) < 0.7) return { kind: 'p0' };
    if (dist(p, st.prof.slice(2)) < 0.7) return { kind: 'p1' };
    if (st.rx.mode === 'point' && dist(p, st.rx.pt) < 0.7) return { kind: 'rx' };
    if (segDist(p, st.prof.slice(0, 2), st.prof.slice(2)) < 0.35) return { kind: 'pline', from: p.slice(), orig: st.prof.slice() };
    return null;
  }
  function setGantryFromPoint(i, p) {
    const b = st.beams[i], dx = p[0] - b.iso[0], dy = p[1] - b.iso[1];
    if (Math.hypot(dx, dy) < 0.3) return;
    let g = Math.atan2(dx, -dy) / RAD;
    g = V.shift ? Math.round(g / 5) * 5 : Math.round(g);
    b.gantry = ((g % 360) + 360) % 360;
  }
  function pointerDown(ev) {
    ensure();
    const p = toCm(ev); V.hover = p; V.shift = !!ev.shiftKey;
    if (V.cv.focus) V.cv.focus();
    if (st.tool === 'wl') { V.drag = { kind: 'wl', x: ev.clientX || 0, y: ev.clientY || 0, w: wlOf() }; return; }
    if (st.tool === 'point') { st.rx.pt = p.map(v => Math.round(v * 20) / 20); if (st.rx.mode === 'none') st.rx.mode = 'point'; changed(); syncAll(); return; }
    if (st.tool === 'edit') {
      const pr = probe(calcGrid(), null, p[0], p[1]), s = pr && calcGrid().structs.find(q => q.name === pr.struct);
      if (s && !s.all && st.edits !== undefined && phOf().shapes.some(q => q[6] === s.id)) { V.drag = { kind: 'edit', id: s.id, from: p.slice(), e0: Object.assign({ dx: 0, dy: 0, s: 1 }, st.edits[s.id]) }; V.editName = s.name; }
      return;
    }
    const hit = pick(p);
    if (hit) { V.drag = hit; if (hit.kind === 'gantry') { st.sel = hit.i; setGantryFromPoint(hit.i, p); changed(); renderTab(); } }
    V.dirty = true; schedule();
  }
  function pointerMove(ev) {
    ensure();
    const p = toCm(ev); V.hover = p; V.shift = !!ev.shiftKey;
    const d = V.drag;
    if (d) {
      const ph = phOf();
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
    V.dirty = true; schedule();
  }
  function pointerUp() { if (V.drag && V.drag.kind === 'edit') renderTab(); V.drag = null; V.dirty = true; schedule(); }
  function pointerLeave() { if (!V.drag) { V.hover = null; V.dirty = true; schedule(); } }
  function keyDown(ev) {
    ensure();
    const b = selBeam(), k = ev.key, step = ev.shiftKey ? 5 : 1;
    let used = true;
    if (k === 'ArrowLeft' || k === '[') b.gantry = (((b.gantry - step) % 360) + 360) % 360;
    else if (k === 'ArrowRight' || k === ']') b.gantry = (((b.gantry + step) % 360) + 360) % 360;
    else if (k === 'Tab') used = false;
    else if (k === 'Enter') { if (ev.preventDefault) ev.preventDefault(); doCalc(); return; }
    else used = false;
    if (used) { if (ev.preventDefault) ev.preventDefault(); changed(); syncAll(); }
  }

  // ---------- running a calculation from the page ----------
  let calcTimer = 0;
  function doCalc() {
    ensure();
    if (mc || pending) return;
    if (st.algo === 'mc') { startMC(); onResult(); schedule(); return; }
    pending = true; onResult();
    calcTimer = setTimeout(() => { calcTimer = 0; try { runAnalytic(); } finally { pending = false; } onResult(); }, 25);
  }
  function doStop() { stopMC(); onResult(); }
  function onResult() { renderBanner(); renderStatus(); V.dirty = true; V.chartsDirty = true; if (V.root && ['compare', 'summary'].indexOf(V.wtab) >= 0) renderWork(); schedule(); }
  function schedule() { if (V.root && !V.raf) V.raf = requestAnimationFrame(frame); }
  function frame() {
    V.raf = 0;
    if (!V.root) return;
    let more = false;
    if (mc) {
      stepMC(); V.dirty = true; V.tick++; more = true;
      if (!mc) onResult(); else { renderStatus(); if (V.tick % 6 === 0) V.chartsDirty = true; }
    }
    if (V.dirty) draw();
    if (V.chartsDirty) { V.chartsDirty = false; updateCharts(); }
    if (more) schedule();
  }
  // everything that follows a change of the plan, the phantom or the model
  function changed() {
    BL.store.set('tps', st);
    sigNow = jobSig();
    if (!V.root) return;
    renderBanner(); renderStatus(); updateBeamList();
    V.dirty = true; V.chartsDirty = true; schedule();
  }
  function syncAll() { if (V.algoSel && V.algoSel.value !== st.algo) V.algoSel.set(st.algo); for (const f of [].concat(V.syncR || [], V.syncW || [], V.syncT || [])) { try { f(); } catch (e) { /* a field that is no longer on the page */ } } }

  // ---------- small widgets (BL.ui controls; the ids and the sync list are as before) ----------
  function numInput(id, get, set, o) {
    o = o || {};
    const el = BL.ui.number({ id: id, value: get(), min: o.min, max: o.max, step: o.step === undefined || o.step === 'any' ? 1 : o.step, ariaLabel: o.label || null, onChange: v => set(v) });
    V.sync.push(() => { if (V.doc && V.doc.activeElement === el.input) return; el.set(get()); });
    return el;
  }
  const withUnit = (i, u) => (u ? h('span', { class: 'tps-iu' }, i, h('span', { class: 'ui-unit', text: u })) : i);
  function numField(id, label, unit, get, set, o) {
    o = o || {};
    const el = BL.ui.number({ id: id, label: label, unit: unit, value: get(), min: o.min, max: o.max, step: o.step === undefined || o.step === 'any' ? 1 : o.step, help: o.help, onChange: v => set(v) });
    V.sync.push(() => { if (V.doc && V.doc.activeElement === el.input) return; el.set(get()); });
    return el;
  }
  function checkbox(id, label, get, set, help) {
    const el = BL.ui.toggle({ id: id, label: label, check: true, value: !!get(), help: help, onChange: v => set(v) });
    V.sync.push(() => { el.set(!!get()); });
    return el;
  }
  function selectOf(id, items, get, set, label) {
    const el = BL.ui.select({ id: id, label: label, items: items, value: String(get()), ariaLabel: label ? null : id, onChange: v => set(String(v)) });
    V.sync.push(() => { el.set(String(get())); });
    return el;
  }
  const segOf = (id, items, get, set, label) => BL.ui.seg({ id: id, label: label, items: items, value: get(), onChange: v => set(v) });
  const LV = l => BL.ui.isoColor(l, 100);

  // ---------- banners, status and legend ----------
  function statusInfo() {
    const s = status(), r = RES.cur, M = { none: ['No result', ''], calculating: ['Calculating', 'accent'], running: ['Monte Carlo running', 'accent'], current: ['Up to date', 'good'], stale: ['Out of date: plan or model changed', 'warn'], error: ['Calculation failed', 'bad'] };
    let text = M[s][0];
    if (s === 'running' && r) text += ': ' + fmt.count(r.histories) + ' histories' + (uncMean(r) > 0 ? ', ' + fmt.fix(100 * uncMean(r), 1) + '% noise' : '');
    return { s: s, text: text, cls: M[s][1] };
  }
  function renderStatus() {
    if (!V.root) return;
    const si = statusInfo(), r = RES.cur;
    V.sChip.className = 'chip' + (si.cls ? ' ' + si.cls : ''); V.sChip.textContent = si.text;
    V.calcBtn.disabled = si.s === 'running' || si.s === 'calculating';
    V.stopBtn.style.display = si.s === 'running' ? '' : 'none';
    const bits = [];
    if (r && hasDose(r)) {
      bits.push(r.label);
      if (r.algo === 'mc' && !r.running) bits.push(fmt.count(r.histories) + ' histories' + (uncMean(r) > 0 ? ', ' + fmt.fix(100 * uncMean(r), 1) + '% noise (1 SD, cells above half the maximum)' : ''));
      else if (r.ms) bits.push(fmt.fix(r.ms / 1000, 2) + ' s');
      const k = normK(r);
      if (st.rx.mode !== 'none') bits.push('normalised to ' + fmt.fix(st.rx.dose, 0) + ' cGy (×' + fmt.sig(k, 4) + ')');
    }
    V.sInfo.textContent = bits.join('  |  ');
    if (r && r.error) V.sInfo.textContent = r.error;
    renderLegend();
  }
  function renderLegend() {
    if (!V.legend) return;
    BL.clear(V.legend);
    const sh = shown();
    if (sh.kind === 'diff') { V.legend.appendChild(h('span', { class: 'dim', text: 'Red: B higher than A. Blue: B lower. Full colour at ±' + st.cmp.range + '% of the maximum of A.' })); return; }
    if (sh.kind === 'gamma') { V.legend.appendChild(h('span', { class: 'dim', text: 'Green: gamma at most 1 (passes). Yellow: up to 1.5. Red: above 1.5. Not shown: below the threshold.' })); return; }
    if (sh.kind === 'none') { V.legend.appendChild(h('span', { class: 'dim', text: 'Isodose levels: ' + st.levels.join(', ') + '% of ' + (st.rx.mode === 'none' ? 'the maximum' : 'the prescription') })); return; }
    const ref = sh.ref, pct = st.show.pct;
    st.levels.forEach((l, i) => V.legend.appendChild(h('span', { class: 'tps-lv' }, h('i', { style: 'background:' + LV(l) }), pct ? l + '%' : fx1(l * ref / 100, 0) + ' cGy')));
    V.legend.appendChild(h('span', { class: 'dim', text: pct ? '100% = ' + fx1(ref, 0) + ' cGy' + (st.rx.mode === 'none' ? ' (the maximum)' : '') : 'absolute dose' }));
  }
  function renderBanner() {
    if (!V.banner) return;
    BL.clear(V.banner);
    const ch = changes(), ct = curveEdited(), nred = Object.keys(st.red).length;
    if (isStandIn()) V.banner.appendChild(h('div', { class: 'callout warn', id: 'tps-standin' }, h('b', { text: 'Stand-in engine. ' }), 'The dose engines file is not loaded, so a simple ray-traced estimate is used and all four algorithms give the same answer.'));
    if (ch.length || ct) {
      const names = ch.slice(0, 4).map(c => c.s.label + ' ' + valText(c.s, c.from) + ' → ' + valText(c.s, c.to));
      V.banner.appendChild(h('div', { class: 'callout warn', id: 'tps-modelbanner' },
        h('div', { class: 'row' }, h('b', { text: 'Physics model differs from the commissioned model. ' }),
          h('span', { text: (ch.length ? ch.length + (ch.length === 1 ? ' setting' : ' settings') : '') + (ch.length && ct ? ' and ' : '') + (ct ? 'the CT calibration curve' : '') + ' changed. Results are not those of the commissioned system.' })),
        names.length ? h('div', { class: 'small', text: names.join('; ') + (ch.length > 4 ? '; and ' + (ch.length - 4) + ' more' : '') }) : null,
        h('div', { class: 'row', style: 'margin-top:6px' }, h('button', { class: 'btn small', type: 'button', id: 'tps-banner-open', text: 'Open physics settings', on: { click: () => setTab('admin') } }), h('button', { class: 'btn small', type: 'button', id: 'tps-banner-reset', text: 'Reset all to commissioned', on: { click: resetAll } }))));
    }
    if (nred) V.banner.appendChild(h('div', { class: 'callout', id: 'tps-redbanner', text: nred + (nred === 1 ? ' structure has' : ' structures have') + ' a density overridden in the Patient tab.' }));
  }
  function resetAll() { st.over = {}; st.ct = null; changed(); if (V.root) { syncAll(); if (V.wtab === 'admin') renderWork(); } }

  // ---------- beam list and editor ----------
  const beamText = (b, i) => (i + 1) + ': ' + b.beam + ', ' + fmt.fix(b.gantry, b.gantry % 1 ? 1 : 0) + '°, ' + fmt.sig(b.width, 3) + ' cm, ' + fmt.sig(b.mu, 4) + ' MU' + (b.wedge ? ', ' + b.wedge + '° wedge' : '');
  function updateBeamList() {
    if (!V.beamList) return;
    BL.clear(V.beamList);
    st.beams.forEach((b, i) => V.beamList.appendChild(h('div', { class: 'row tps-beamrow' },
      h('button', { class: 'btn small grow' + (i === st.sel ? ' primary' : ''), type: 'button', id: 'tps-beam-' + i, 'aria-pressed': String(i === st.sel), text: beamText(b, i), on: { click: () => { st.sel = i; changed(); renderTab(); } } }),
      h('button', { class: 'btn small quiet danger', type: 'button', id: 'tps-beam-rm-' + i, 'aria-label': 'Remove beam ' + (i + 1), text: 'Remove', disabled: st.beams.length < 2, on: { click: () => removeBeam(i) } }))));
  }
  function addBeam() {
    if (st.beams.length >= 8) { BL.toast('A plan can hold up to 8 beams here.'); return; }
    const b = selBeam(), n = newBeam(JSON.parse(JSON.stringify(b)));
    n.gantry = (b.gantry + 90) % 360; st.beams.push(n); st.sel = st.beams.length - 1; changed(); renderTab();
  }
  function removeBeam(i) { if (st.beams.length < 2) return; st.beams.splice(i, 1); st.sel = clamp(st.sel, 0, st.beams.length - 1); changed(); renderTab(); }
  function arrange(kind) {
    const b = selBeam(), mk = (g, o) => newBeam(Object.assign(JSON.parse(JSON.stringify(b)), { gantry: g, wedge: 0, wedgeDir: 1 }, o || {}));
    let list;
    if (kind === 'single') list = [mk(b.gantry)];
    else if (kind === 'opposed') list = [mk(0), mk(180)];
    else if (kind === 'box') list = [mk(0), mk(90), mk(180), mk(270)];
    else if (kind === 'wedged') { const w = b.wedge || 45; list = [mk(315, { wedge: w, wedgeDir: 1 }), mk(45, { wedge: w, wedgeDir: -1 })]; }
    else return;
    st.beams = list; st.sel = 0; changed(); renderTab();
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
  // the first calculation with a beam builds its commissioning (a fit of the model to the beam data); say so while it runs
  const isFitted = id => !eng().fitted || eng().fitted(id);
  let fitting = null;
  function setBeamModel(v, sel) {
    const apply = () => { fitting = null; for (const q of st.beams) if (q === selBeam() || st.linkIso) q.beam = v; changed(); if (V.root) { renderTab(); } };
    if (isFitted(v) || isStandIn()) { apply(); return; }
    fitting = { id: v };
    if (V.root) renderTab();
    setTimeout(() => { try { eng().defaults(v); } catch (e) { /* the fit reports itself when used */ } if (fitting && fitting.id === v) apply(); }, 30);
  }
  function beamEditor() {
    const b = () => selBeam(), box = h('div', { class: 'stack' });
    box.appendChild(selectOf('tps-b-model', beamItems(), () => (fitting ? fitting.id : b().beam), v => setBeamModel(v), 'Beam model'));
    if (fitting) box.appendChild(BL.ui.callout('note', h('div', { class: 'stack' }, h('span', { text: 'Commissioning this beam: fitting the dose model to the beam data. This takes a second or two the first time and is then kept.' }), h('span', { class: 'bar', role: 'progressbar', 'aria-label': 'Commissioning progress' }, h('i', { style: 'width:60%' }))), { id: 'tps-fitting', title: 'Commissioning ' + fitting.id, role: 'status' }));
    if (hasNamed()) box.appendChild(BL.ui.notice({ id: 'tps-notice', textId: 'tps-machine-notice' }));
    const g = BL.ui.slider({ id: 'tps-b-gantry', label: 'Gantry angle', unit: 'deg', min: 0, max: 359, step: 1, value: Math.round(b().gantry) % 360, help: 'IEC 61217: 0 degrees enters from the top of the picture, 90 from the right, 180 from below and 270 from the left. Drag the numbered handle on the picture, or use the arrow keys with the picture selected.', onChange: v => { b().gantry = ((v % 360) + 360) % 360; changed(); syncAll(); } });
    V.sync.push(() => { if (V.doc && V.doc.activeElement === g.input) return; g.set(Math.round(b().gantry) % 360); });
    box.appendChild(g);
    box.appendChild(h('div', { class: 'tps-two' },
      numField('tps-b-isox', 'Isocentre x', 'cm', () => b().iso[0], v => setIso(0, v), { step: 0.1 }),
      numField('tps-b-isoy', 'Isocentre y', 'cm', () => b().iso[1], v => setIso(1, v), { step: 0.1 }),
      numField('tps-b-width', 'Field width', 'cm', () => b().width, v => { b().width = clamp(v, 0.5, 40); changed(); }, { step: 0.5, min: 0.5, max: 40 }),
      numField('tps-b-off', 'Asymmetric offset', 'cm', () => b().offset, v => { b().offset = clamp(v, -15, 15); changed(); }, { step: 0.5, min: -15, max: 15 }),
      selectOf('tps-b-wedge', [[0, 'Open'], [15, '15°'], [30, '30°'], [45, '45°'], [60, '60°']], () => b().wedge, v => { b().wedge = +v; changed(); renderTab(); }, 'Wedge'),
      numField('tps-b-bolus', 'Bolus', 'cm', () => b().bolus, v => { b().bolus = clamp(v, 0, 3); changed(); }, { step: 0.5, min: 0, max: 3 }),
      numField('tps-b-mu', 'Monitor units', 'MU', () => b().mu, v => { b().mu = clamp(v, 0, 5000); changed(); }, { step: 1, min: 0, max: 5000 })));
    if (b().wedge) box.appendChild(segOf('tps-b-wdir', [[1, 'Towards higher gantry angles'], [-1, 'Towards lower']], () => b().wedgeDir, v => { b().wedgeDir = +v; changed(); renderTab(); }, 'Thick end of the wedge'));
    box.appendChild(checkbox('tps-linkiso', 'One isocentre for all beams', () => st.linkIso, v => { st.linkIso = v; if (v) for (const q of st.beams) q.iso = b().iso.slice(); changed(); }));
    const t1 = BL.ui.tile({ id: 'tps-ssd-tile', label: 'SSD', unit: 'cm' }), t2 = BL.ui.tile({ id: 'tps-depth-tile', label: 'Depth of isocentre', unit: 'cm' }), t3 = BL.ui.tile({ id: 'tps-rad-tile', label: 'Radiological depth', unit: 'cm' });
    const hid = (el, id) => { el.querySelector('.ui-tile-num').id = id; };
    hid(t1, 'tps-ssd'); hid(t2, 'tps-depth'); hid(t3, 'tps-rad');
    const upd = () => { const bg = beamGeom(b(), dispGrid()); t1.update({ value: +bg.ssd.toFixed(1) }); t2.update({ value: +bg.depth.toFixed(1) }); t3.update({ value: +bg.rad.toFixed(1) }); };
    upd(); V.sync.push(upd);
    box.appendChild(BL.ui.tiles([t1, t2, t3], { dense: true }));
    return box;
  }

  // ---------- tab: plan ----------
  function planTab() {
    const box = h('div', { class: 'stack' });
    V.beamList = h('div', { class: 'stack', id: 'tps-beamlist', style: 'gap:6px' });
    updateBeamList();
    box.appendChild(BL.ui.group('Beams', [V.beamList,
      h('div', { class: 'row' }, h('button', { class: 'btn small', type: 'button', id: 'tps-beam-add', text: 'Add beam', on: { click: addBeam } }),
        BL.field('Arrangement', selectOf('tps-arr', [['', 'Choose'], ['single', 'Single beam'], ['opposed', 'Opposed pair'], ['box', 'Four-field box'], ['wedged', 'Wedged pair at right angles']], () => '', v => { if (v) arrange(v); }), 'tps-arr'))]));
    { const sel = BL.ui.group('Selected beam', [beamEditor()]); sel.setAttribute('data-fold-open', ''); box.appendChild(sel); }
    const rxBox = h('div', { class: 'stack' });
    rxBox.appendChild(h('div', { class: 'grid tight' },
      numField('tps-rx-dose', 'Prescription dose', 'cGy', () => st.rx.dose, v => { st.rx.dose = clamp(v, 1, 10000); changed(); }, { step: 10, min: 1, max: 10000 }),
      BL.field('Normalise to', selectOf('tps-rx-mode', [['none', 'Nothing (dose as calculated)'], ['point', 'A point'], ['min', 'Minimum of a structure'], ['mean', 'Mean of a structure']], () => st.rx.mode, v => { st.rx.mode = v; changed(); renderTab(); }), 'tps-rx-mode')));
    if (st.rx.mode === 'point') rxBox.appendChild(h('div', { class: 'grid tight' },
      numField('tps-rx-x', 'Point x', 'cm', () => st.rx.pt[0], v => { st.rx.pt[0] = clamp(v, 0, phOf().w); changed(); }, { step: 0.1 }),
      numField('tps-rx-y', 'Point y', 'cm', () => st.rx.pt[1], v => { st.rx.pt[1] = clamp(v, 0, phOf().h); changed(); }, { step: 0.1 }),
      h('button', { class: 'btn small', type: 'button', id: 'tps-rx-iso', text: 'Use isocentre', on: { click: () => { st.rx.pt = selBeam().iso.slice(); changed(); syncAll(); } } })));
    if (st.rx.mode === 'min' || st.rx.mode === 'mean') rxBox.appendChild(BL.field('Structure', selectOf('tps-rx-struct', calcGrid().structs.filter(s => !s.all).map(s => [s.id, s.name]), () => st.rx.struct, v => { st.rx.struct = v; changed(); }), 'tps-rx-struct'));
    const kOut = h('p', { class: 'small muted', id: 'tps-rx-note' });
    const updK = () => { const r = RES.cur; kOut.textContent = st.rx.mode === 'none' ? 'Doses are shown as calculated for the monitor units entered.' : (hasDose(r) ? 'The picture and histograms are scaled by ×' + fmt.sig(normK(r), 4) + ' so that the chosen reference receives ' + fmt.fix(st.rx.dose, 0) + ' cGy. The monitor units are not changed unless you apply it.' : 'Calculate to see the normalisation factor.'); };
    updK(); V.sync.push(updK);
    rxBox.appendChild(kOut);
    rxBox.appendChild(h('button', { class: 'btn small', type: 'button', id: 'tps-rx-apply', text: 'Scale monitor units to the prescription', on: { click: () => { const r = RES.cur; if (st.rx.mode === 'none' || !hasDose(r)) { BL.toast('Calculate with a normalisation first.'); return; } const k = normK(r); for (const b of st.beams) b.mu = Math.round(b.mu * k * 10) / 10; changed(); syncAll(); updateBeamList(); renderTab(); } } }));
    box.appendChild(BL.ui.group('Prescription and normalisation', rxBox));
    const disp = h('div', { class: 'stack' }), lev = h('input', { class: 'input num', id: 'tps-levels', type: 'text', 'aria-label': 'Isodose levels' });
    lev.value = st.levels.join(', ');
    lev.addEventListener('change', () => { const v = lev.value.split(/[ ,;]+/).map(Number).filter(x => isFinite(x) && x > 0 && x < 1000); if (v.length) { st.levels = v.sort((a, b) => b - a).slice(0, 8); changed(); } lev.value = st.levels.join(', '); });
    disp.appendChild(BL.field('Isodose levels (% of the prescription, or of the maximum when there is no normalisation)', lev, 'tps-levels'));
    disp.appendChild(h('div', { class: 'row' },
      checkbox('tps-show-wash', 'Colour wash', () => st.show.wash, v => { st.show.wash = v; changed(); }), checkbox('tps-show-iso', 'Isodose lines', () => st.show.iso, v => { st.show.iso = v; changed(); }),
      checkbox('tps-show-structs', 'Structures', () => st.show.structs, v => { st.show.structs = v; changed(); }), checkbox('tps-show-beams', 'Beams', () => st.show.beams, v => { st.show.beams = v; changed(); }),
      checkbox('tps-show-voxels', 'Calculation grid', () => st.show.voxels, v => { st.show.voxels = v; changed(); })));
    disp.appendChild(BL.field('Legend units', segOf('tps-units', [[true, '% of prescription'], [false, 'cGy']], () => st.show.pct, v => { st.show.pct = (v === true || v === 'true'); changed(); renderTab(); })));
    box.appendChild(BL.ui.group('Display', disp));
    return box;
  }

  // ---------- tab: patient ----------
  function setPhantom(id) {
    const d = fresh(id);
    stopMC(); RES.list.length = 0; RES.cur = null;
    Object.assign(st, { phantom: id, opts: {}, edits: {}, red: {}, beams: d.beams, sel: 0, rx: d.rx, prof: d.prof, dvh: null, preset: '', focus: [] });
    changed(); renderTab(); renderTask(); renderDvhChoices(); onResult();
  }
  function patientTab() {
    const ph = phOf(), G = calcGrid(), box = h('div', { class: 'stack' }), top = h('div', { class: 'stack' });
    top.appendChild(BL.field('Patient model', selectOf('tps-phantom', PH_ORDER.map(k => [k, PH[k].name]), () => st.phantom, v => setPhantom(v)), 'tps-phantom'));
    top.appendChild(h('p', { class: 'small muted', id: 'tps-about', text: ph.about }));
    if (ph.option) top.appendChild(checkbox('tps-opt-' + ph.option[0], ph.option[1], () => !!st.opts[ph.option[0]], v => { st.opts[ph.option[0]] = v; changed(); renderTab(); renderDvhChoices(); }));
    top.appendChild(BL.field('Calculation grid', selectOf('tps-grid', [[0.1, '1 mm'], [0.2, '2 mm'], [0.25, '2.5 mm'], [0.5, '5 mm'], [1, '10 mm']], () => st.grid, v => { st.grid = +v; changed(); renderTab(); }), 'tps-grid'));
    top.appendChild(BL.field('CT display window', h('div', { class: 'row' }, BL.seg('tps-wl', Object.keys(WL).map(k => [k, WL[k][2]]), st.wl, v => { st.wl = v; changed(); renderTab(); }),
      h('span', { class: 'small muted', text: 'W ' + wlOf()[0] + ', L ' + wlOf()[1] }))));
    const sv = storedCurve();
    top.appendChild(h('p', { class: 'small muted', id: 'tps-ctsrc', text: 'CT number to density: ' + (curveEdited() ? 'edited in the physics settings.' : sv ? 'the calibration saved by the CT simulator section.' : 'a typical curve (no calibration saved yet).') }));
    box.appendChild(BL.ui.group('Patient model', top));
    const rows = G.structs.map(s => {
      const hasShape = ph.shapes.some(q => q[6] === s.id), e = st.edits[s.id] || {};
      const ed = (key, def, step, min, max) => withUnit(numInput('tps-' + (key === 's' ? 'sz' : key) + '-' + s.id, () => (st.edits[s.id] && st.edits[s.id][key] !== undefined ? st.edits[s.id][key] : def), v => { st.edits[s.id] = Object.assign({}, st.edits[s.id], { [key]: v }); changed(); syncAll(); }, { step: step, min: min, max: max, label: s.name + ' ' + key }), '');
      const dens = h('input', { class: 'input num', type: 'number', id: 'tps-red-' + s.id, step: 0.01, min: 0, max: 5, 'aria-label': s.name + ' density' });
      dens.value = isFinite(s.over) ? nstr(s.over) : ''; dens.placeholder = fmt.fix(s.red, 2);
      dens.addEventListener('change', () => { if (dens.value === '' || !isFinite(+dens.value)) delete st.red[s.id]; else st.red[s.id] = clamp(+dens.value, 0, 5); changed(); renderTab(); });
      const rst = h('button', { class: 'btn small quiet', type: 'button', id: 'tps-reset-' + s.id, text: 'Reset', disabled: !(hasShape && (st.edits[s.id] || e.dx || e.dy || e.s)) && !isFinite(s.over), on: { click: () => { delete st.edits[s.id]; delete st.red[s.id]; changed(); renderTab(); } } });
      return h('tr', null, h('td', null, h('i', { class: 'tps-sw', style: 'background:' + s.col }), ' ' + s.name), h('td', { class: 'n', text: fx1(s.area, 1) }), h('td', { class: 'n', text: fmt.fix(s.red, 2) }),
        h('td', null, dens), h('td', null, hasShape && !s.all ? ed('dx', 0, 0.1, -20, 20) : null), h('td', null, hasShape && !s.all ? ed('dy', 0, 0.1, -20, 20) : null), h('td', null, hasShape && !s.all ? ed('s', 1, 0.05, 0.2, 4) : null), h('td', null, rst));
    });
    box.appendChild(BL.ui.group('Structures and density', [h('p', { class: 'small muted', text: 'Move a structure with the Edit phantom tool or the offsets here (cm, picture axes), resize it with the size factor, or type a relative electron density to replace the density from the CT numbers (leave empty to use the CT).' }),
      h('div', { class: 'scroll-x' }, h('table', { class: 'tbl', id: 'tps-structs' }, h('thead', null, h('tr', null, ['Structure', 'Area, cm²', 'Density', 'Override', 'Move x', 'Move y', 'Size', ''].map(t => h('th', { text: t })))), h('tbody', null, rows)))]));
    return box;
  }

  // ---------- tab: physics settings (administrator) ----------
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
    const row = h('div', { class: 'tps-set', id: pfx + 'row-' + s.key }), flag = h('span', { class: 'chip warn', text: 'changed', style: 'display:none' }), unused = h('span', { class: 'chip', style: 'display:none' });
    const comTxt = h('span', { class: 'small muted tps-com', id: pfx + 'com-' + s.key });
    const reset = BL.ui.button({ id: pfx + 'r-' + s.key, label: 'Reset', kind: 'quiet', size: 'small', onClick: () => { delete st.over[s.key]; changed(); syncAll(); } });
    reset.setAttribute('aria-label', 'Reset ' + s.label);
    const label = s.label + (s.unit && !s.options ? ' (' + s.unit + ')' : '');
    let ctl;
    if (s.options) ctl = BL.ui.select({ id: pfx + 's-' + s.key, label: s.label, help: s.help, items: s.options.map(o => [o[0], o[1]]), value: String(cur()), onChange: v => setOver(s, +v) });
    else ctl = BL.ui.slider({ id: pfx + 's-' + s.key, label: label, help: s.help, min: s.min, max: s.max, value: cur(), log: s.max / Math.max(s.min, 1e-9) >= 100 && s.min > 0, format: v => String(+(+v).toPrecision(5)), onChange: v => setOver(s, v) });
    const focused = () => V.doc && ctl.input && V.doc.activeElement === ctl.input;
    const upd = () => {
      const c = cur(), m = com(), diff = !same(c, m);
      if (!focused()) ctl.set(s.options ? String(c) : c);
      flag.style.display = diff ? '' : 'none'; reset.disabled = !diff;
      row.className = 'tps-set' + (diff ? ' changed' : '');
      const opt = s.options && s.options.find(o => same(o[0], m));
      comTxt.textContent = 'Commissioned: ' + (opt ? opt[1] : valText(s, m));
      const off = s.algos && s.algos.indexOf(st.algo) < 0;
      unused.style.display = off ? '' : 'none'; unused.textContent = off ? 'Not used by ' + algoName(st.algo) : '';
    };
    upd(); V.sync.push(upd);
    row.appendChild(ctl);
    row.appendChild(h('div', { class: 'row tps-set-foot' }, comTxt, flag, unused, reset));
    return row;
  }
  function ctEditor() {
    const box = h('div', { class: 'stack' }), body = h('div', { class: 'stack', style: 'gap:6px' });
    const setCurve = arr => { const c = arr.map(p => [+p[0], Math.max(0, +p[1])]).sort((a, b) => a[0] - b[0]); st.ct = JSON.stringify(c) === JSON.stringify(baseCurve()) ? null : c; changed(); };
    function build() {
      BL.clear(body);
      const pts = curveNow();
      pts.forEach((p, i) => body.appendChild(h('div', { class: 'row tps-ctrow' },
        withUnit(h('input', { class: 'input num', type: 'number', id: 'tps-ct-hu-' + i, value: nstr(p[0]), step: 10, 'aria-label': 'CT number of point ' + (i + 1), on: { change: e => { const q = curveNow().map(a => a.slice()); if (isFinite(+e.target.value)) { q[i][0] = clamp(+e.target.value, -1024, HU_MAX); setCurve(q); build(); } } } }), 'HU'),
        withUnit(h('input', { class: 'input num', type: 'number', id: 'tps-ct-red-' + i, value: nstr(p[1]), step: 0.01, min: 0, 'aria-label': 'Relative electron density of point ' + (i + 1), on: { change: e => { const q = curveNow().map(a => a.slice()); if (isFinite(+e.target.value)) { q[i][1] = Math.max(0, +e.target.value); setCurve(q); build(); } } } }), 'rel. density'),
        h('button', { class: 'btn small quiet', type: 'button', id: 'tps-ct-rm-' + i, text: 'Remove', disabled: pts.length < 3, on: { click: () => { const q = curveNow().map(a => a.slice()); q.splice(i, 1); setCurve(q); build(); } } }))));
    }
    build();
    box.appendChild(h('p', { class: 'small muted', text: 'Each CT number is turned into a relative electron density by straight lines between these points. The saved calibration from the CT simulator section is used when there is one. A curve that is wrong in lung or bone changes every dose behind it.' }));
    box.appendChild(body);
    box.appendChild(h('div', { class: 'row' }, h('button', { class: 'btn small', type: 'button', id: 'tps-ct-add', text: 'Add a point', on: { click: () => { const q = curveNow().map(a => a.slice()), n = q.length, a = q[n - 2], b = q[n - 1]; q.splice(n - 1, 0, [(a[0] + b[0]) / 2, redOf((a[0] + b[0]) / 2, q)]); setCurve(q); build(); } } }),
      h('button', { class: 'btn small', type: 'button', id: 'tps-ct-reset', text: 'Reset the curve', on: { click: () => { st.ct = null; changed(); build(); } } })));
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
      out.appendChild(BL.ui.table({ id: 'tps-machine-table', columns: [{ key: 'k', label: 'Published value' }, { key: 'v', label: 'Value', num: true }, { key: 'u', label: 'Unit' }], rows: rows }));
      if (c.dlgNote) out.appendChild(h('p', { class: 'small muted', text: c.dlgNote }));
      out.appendChild(h('p', { class: 'small muted', text: 'Leaf width is shown for reference: this strip model has no leaf-width setting. Sources: ' + (c.source || []).map(k => (BL.REFS && BL.REFS[k] && BL.REFS[k].cite ? BL.REFS[k].cite.split('.')[0] : k)).join('; ') + '.' }));
    };
    box.appendChild(BL.ui.select({ id: 'tps-mm-pick', label: 'Machine', items: items, value: V.mm, onChange: v => { V.mm = v; show(); } }));
    box.appendChild(h('div', { class: 'row' }, BL.ui.button({ id: 'tps-mm-load', label: 'Load published MLC values', icon: 'download', size: 'small', onClick: () => { const r = loadMachineMlc(V.mm); BL.toast(r.applied.length ? 'Loaded: ' + r.applied.join(', ') + '.' : 'Nothing to load: ' + r.skipped.join('; ') + '.'); changed(); syncAll(); renderBanner(); } })));
    box.appendChild(out); show();
    return box;
  }
  function adminTab() {
    const box = h('div', { class: 'tps-admin', id: 'tps-admin' });
    box.appendChild(h('div', { class: 'tps-admin-bar' }, BL.ui.icon('lock', { size: 18 }),
      h('b', { text: 'Administrator area: unlocked' }), h('span', { class: 'small', text: 'These settings are normally locked behind administrator rights. Change one and calculate again to see what it does.' })));
    const body = h('div', { class: 'stack tps-admin-body' });
    body.appendChild(h('div', { class: 'row' }, BL.ui.button({ id: 'tps-reset-all', label: 'Reset all to commissioned', icon: 'reset', size: 'small', onClick: resetAll }),
      h('span', { class: 'small muted', text: 'Commissioned values are for ' + selBeam().beam + '. Settings marked "not used" do not affect the algorithm chosen.' })));
    const mb = machineBlock();
    if (mb) body.appendChild(BL.ui.group('Machine MLC values', mb, { collapsible: true, open: false, id: 'tps-group-machine' }));
    groupsOf().forEach((g, gi) => {
      const open = gi < 2 || g.items.some(s => st.over[s.key] !== undefined) || st.focus.length;
      body.appendChild(BL.ui.group(g.title, g.items.map(s => settingRow(s, 'tps-')), { collapsible: true, open: !!open, id: 'tps-group-' + g.key }));
    });
    body.appendChild(BL.ui.group('CT calibration curve', ctEditor(), { collapsible: true, open: true, id: 'tps-group-ct' }));
    box.appendChild(body);
    return box;
  }

  const sub = (title, body) => h('section', { class: 'tps-sub' }, h('h4', { text: title }), body);
  // ---------- your own measurements in the commissioning check ----------
  // A trainee brings measured depth doses, profiles or output factors for a beam (a table), and this page runs the
  // planning system's own calculation for the same set-up (a water phantom, the algorithm and the settings chosen
  // here) and compares them: differences, a one-dimensional gamma, and a pass or fail against this program's stated
  // teaching tolerances. Pure functions come first (they are on BL.tps.own for tests); the panel follows.
  const OWN_KINDS = [['dd', 'Depth dose'], ['prof', 'Profile'], ['of', 'Output factors']];
  const OWN_COLS = [{ id: 'pos', label: 'Depth, position or field size', match: /depth|pos|dist|off|field|size|^x|^y|^z/i, index: 0, units: [['cm', 1], ['mm', 0.1]] }, { id: 'dose', label: 'Reading (dose, signal or ratio)', match: /dose|signal|read|ion|rel|ratio|factor|value|%/i, index: 1 }];
  const OWN_TOL = { dd: 'Depth dose: 2% of the local dose from the depth of maximum, 10% in the build-up region. Profile: 2% of the axis dose in the field (3% shallower than 3 cm) and 3% outside it, with a 2 mm distance allowance in the penumbra. Output factors: 2% (5% where the calculation strip is under 1.5 cm wide, 7% under 1 cm; the pages count a strip of width w as a square of 2w, D-21).' };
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
  // the strip width whose equivalent square has the side given (the engines work on strips)
  function stripFor(side) { const E = eng(); let lo = 0.1, hi = 45; for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (E.eqSquare(mid) < side) lo = mid; else hi = mid; } return +((lo + hi) / 2).toFixed(3); }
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
      const zmax = Math.max(5, Math.min(34, Math.max.apply(null, (o.xs || [30]).concat([5])))), r = ownWater(beamId, stripFor(o.fs), o.ssd, o.algo, zmax), c = [];
      for (let z = 0.2; z <= zmax + 1e-9; z += 0.1) c.push([+z.toFixed(2), axis(r, z)]);
      return c;
    }
    if (kind === 'prof') {
      const r = ownWater(beamId, stripFor(o.fs), o.ssd, o.algo, o.depth + 1), lim = r.nx * r.h / 2 - 1, c = [];
      for (let x = -lim; x <= lim + 1e-9; x += 0.05) c.push([+x.toFixed(2), colAt(r, o.depth, x)]);
      return c;
    }
    const sizes = (o.xs || []).concat([o.ref]).filter((v, i, a) => a.indexOf(v) === i).sort((a, b) => a - b), c = [];
    for (const s of sizes) c.push([s, axis(ownWater(beamId, stripFor(s), o.ssd, o.algo, o.depth + 1), o.depth)]);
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
      } else { diff = 100 * (c - p[1]) / p[1]; { const w = stripFor(p[0]); tol = w < 1 ? 7 : w < 1.5 ? 5 : 2; } region = 'field size'; }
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
    const E = eng(), w = stripFor(o.fs), sc = i => 1 + 0.004 * Math.sin(12.9898 * (i + 1) + 1.7), rows = [];
    if (kind === 'dd') [0.5, 1, 1.5, 2, 3, 4, 5, 7.5, 10, 12.5, 15, 20, 25, 30].forEach((z, i) => rows.push([z, +(100 * E.reference(beamId, 0, z, w, o.ssd) * sc(i)).toFixed(3)]));
    else if (kind === 'prof') { for (let x = -9, i = 0; x <= 9.001; x += 1, i++) rows.push([x, +(100 * E.reference(beamId, x, o.depth, w, o.ssd) * sc(i)).toFixed(3)]); for (const x of [-5.5, -4.5, 4.5, 5.5]) rows.push([x, +(100 * E.reference(beamId, x, o.depth, w, o.ssd) * sc(3)).toFixed(3)]); rows.sort((a, b) => a[0] - b[0]); }
    else { const ref = E.reference(beamId, 0, o.depth, stripFor(o.ref), o.ssd); [2, 3, 4, 6, 8, 10, 12, 15, 20].forEach((s, i) => rows.push([s, +(E.reference(beamId, 0, o.depth, stripFor(s), o.ssd) / ref * sc(i)).toFixed(4)])); }
    const names = { dd: ['Depth', 'Reading'], prof: ['Position', 'Reading'], of: ['Field size', 'Output factor'] }[kind];
    return { kind: 'table', name: 'sample ' + kind, columns: [{ name: names[0], unit: 'cm' }, { name: names[1], unit: '' }], rows: rows, fromSample: true };
  }
  const OWNST = { kind: 'dd', fs: 10, ssd: 100, depth: 10, ref: 10, dd: 2, dta: 2, local: false, keep: false, beam: null, out: null, busy: false, err: '' };
  const ownKey = k => 'tps-own-' + k;
  const ownRecall = k => { try { return BL.importer.recall(ownKey(k)); } catch (e) { return null; } };
  function ownRun(kind, res, o) {
    const beam = (o && o.beam) || OWNST.beam || selBeam().beam, setup = Object.assign({ fs: OWNST.fs, ssd: OWNST.ssd, depth: OWNST.depth, ref: OWNST.ref, algo: st.algo, dd: OWNST.dd, dta: OWNST.dta, local: OWNST.local }, o || {});
    const meas = ownTable(res); setup.xs = meas.map(p => p[0]);
    const calc = ownCalc(kind, beam, setup), out = ownCompare(kind, meas, calc, setup);
    out.beam = beam; out.algo = setup.algo; out.setup = setup; out.name = res.name || 'your table';
    return out;
  }
  function ownBlock() {
    const box = h('div', { class: 'stack', id: 'tps-own' }), res = h('div', { class: 'stack', id: 'tps-own-out', 'aria-live': 'polite' });
    const used = []; for (const b of st.beams) if (used.indexOf(b.beam) < 0) used.push(b.beam);
    if (!OWNST.beam || !BL.beams.get(OWNST.beam)) OWNST.beam = selBeam().beam;
    box.appendChild(h('p', { class: 'small muted', text: 'Bring depth doses, profiles or output factors you measured for a beam (a table of position and reading) and this page calculates the same set-up in water with the algorithm and settings chosen here, then compares the two. Use phantom or commissioning data only.' }));
    const kindSeg = BL.ui.seg({ id: 'tps-own-kind', label: 'What you measured', items: OWN_KINDS, value: OWNST.kind, onChange: v => { OWNST.kind = v; OWNST.out = null; V.ownRender(); } });
    box.appendChild(kindSeg);
    const f = (id, label, unit, key, o2) => BL.ui.number(Object.assign({ id: id, label: label, unit: unit, value: OWNST[key], step: 1, onChange: v => { OWNST[key] = v; } }, o2));
    const fields = h('div', { class: 'tps-own-grid' });
    fields.appendChild(BL.ui.select({ id: 'tps-own-beam', label: 'Beam', items: beamItems(), value: OWNST.beam, onChange: v => { OWNST.beam = String(v); OWNST.out = null; } }));
    fields.appendChild(f('tps-own-fs', 'Field side at the isocentre plane', 'cm', 'fs', { min: 1, max: 40, help: 'The side of the square field, measured at the isocentre distance. With the surface at the isocentre (SSD 100 cm on a 100 cm machine) this is also the side at the surface.' }));
    fields.appendChild(f('tps-own-ssd', 'Source to surface distance', 'cm', 'ssd', { min: 60, max: 130 }));
    fields.appendChild(f('tps-own-depth', 'Depth (profiles and output factors)', 'cm', 'depth', { min: 0.5, max: 30, step: 0.5 }));
    fields.appendChild(f('tps-own-ref', 'Reference field (output factors)', 'cm', 'ref', { min: 1, max: 40 }));
    fields.appendChild(f('tps-own-dd', 'Gamma dose criterion', '%', 'dd', { min: 0.5, max: 10, step: 0.5 }));
    fields.appendChild(f('tps-own-dta', 'Gamma distance criterion', 'mm', 'dta', { min: 0.5, max: 10, step: 0.5 }));
    box.appendChild(fields);
    box.appendChild(BL.ui.toggle({ id: 'tps-own-local', label: 'Local gamma (default is global, to the normalisation value)', check: true, value: OWNST.local, onChange: v => { OWNST.local = v; } }));
    box.appendChild(BL.ui.toggle({ id: 'tps-own-keep', label: 'Keep my data on this device', check: true, value: OWNST.keep, help: 'Off: the table stays in this browser tab until you leave or reload. On: a copy is kept in this browser only. Nothing is uploaded.', onChange: v => { OWNST.keep = v; } }));
    const have = () => !!ownRecall(OWNST.kind);
    const run = () => {
      const r = ownRecall(OWNST.kind);
      if (!r) { BL.toast('Load a table first, or use a sample.'); return; }
      OWNST.busy = true; OWNST.err = ''; V.ownRender();
      setTimeout(() => { try { OWNST.out = ownRun(OWNST.kind, r); } catch (e) { OWNST.out = null; OWNST.err = (e && e.message) || String(e); } OWNST.busy = false; if (V.wtab === 'comm' && V.root) V.ownRender(); }, 25);
    };
    const open = () => BL.importer.open({ accept: ['table'], title: 'Load my measurements', columns: OWN_COLS, help: 'A depth dose (depth and reading), a profile (position from the central axis and reading) or output factors (field side and ratio), as a table. Say whether lengths are in mm or cm.',
      sample: () => ownSample(OWNST.kind, OWNST.beam, OWNST),
      onData: r => { try { ownTable(r); } catch (e) { BL.toast(e.message); return; } try { BL.importer.remember(ownKey(OWNST.kind), r, OWNST.keep); } catch (e) { /* the page works without storage */ } run(); } });
    box.appendChild(h('div', { class: 'row' }, BL.ui.button({ id: 'tps-own-load', label: 'Load my measurements', icon: 'download', kind: 'primary', size: 'small', onClick: open }),
      BL.ui.button({ id: 'tps-own-run', label: 'Compare with the calculation', icon: 'play', size: 'small', onClick: run }),
      BL.importer.clearButton(ownKey('all'), () => { for (const k of OWN_KINDS) BL.importer.forget(ownKey(k[0])); OWNST.out = null; OWNST.err = ''; V.ownRender(); })));
    box.appendChild(BL.importer.privacyNote());
    box.appendChild(res);
    V.ownRender = () => {
      BL.clear(res);
      for (const c of V.ownCharts || []) { try { c.destroy(); } catch (e) { /* gone */ } }
      V.ownCharts = [];
      if (OWNST.busy) { res.appendChild(BL.ui.callout('note', 'Calculating the same set-up with ' + algoName(st.algo) + '. This takes a few seconds.', { id: 'tps-own-busy', role: 'status' })); return; }
      if (OWNST.err) { res.appendChild(BL.ui.callout('warn', OWNST.err, { id: 'tps-own-err', role: 'alert' })); return; }
      const o = OWNST.out;
      if (!o) { res.appendChild(h('p', { class: 'small muted', id: 'tps-own-none', text: have() ? 'Press "Compare with the calculation".' : 'No data loaded for this kind of measurement yet. "Load my measurements" has a sample for trainees without data.' })); return; }
      const gst = isFinite(o.gammaPass) ? (o.gammaPass >= 95 ? 'good' : o.gammaPass >= 90 ? 'warn' : 'bad') : '';
      res.appendChild(BL.ui.tiles([tl('tps-own-pass', 'Points within tolerance', o.nPass + ' of ' + o.n, '', { state: o.allPass ? 'good' : o.nPass / o.n >= 0.9 ? 'warn' : 'bad', stateLabel: o.allPass ? 'All pass' : 'Not all', help: 'Each reading against this program\'s teaching tolerance for its region.' }),
        tl('tps-own-gamma', 'Gamma pass rate', isFinite(o.gammaPass) ? fx1(o.gammaPass) : '–', '%', { state: gst, sub: (o.o.local ? 'local ' : 'global ') + o.o.dd + '% / ' + o.o.dta + ' mm, ' + o.nGamma + ' points', help: 'The share of evaluated readings with a one-dimensional gamma of at most 1. The teaching level here is 95%; it is not a protocol requirement.' }),
        tl('tps-own-maxdiff', 'Largest difference', (o.maxDiff > 0 ? '+' : '') + fx1(o.maxDiff, 2), o.kind === 'prof' ? '% of axis dose' : '%', { sub: 'calculated minus measured' })], { dense: true }));
      const xl = { dd: 'Depth (cm)', prof: 'Position (cm)', of: 'Field side (cm)' }[o.kind], yl = { dd: 'Dose (% of maximum)', prof: 'Dose (% of axis)', of: 'Output factor (% of reference)' }[o.kind];
      const cb = h('div'), ch = new BL.Chart(cb, { aspect: 0.5, maxH: 300, minH: 180 }); V.ownCharts.push(ch); V.tabCharts.push(ch);
      ch.set({ x: { label: xl, min: o.kind === 'prof' ? undefined : 0 }, y: { label: yl, min: 0 }, series: [{ name: 'Calculated: ' + algoName(o.algo), color: '--s1', pts: o.kind === 'of' ? o.calc : o.calc.filter((p, i) => i % 2 === 0) }, { name: 'Your measurement', color: '--s2', dash: [5, 3], markers: 'circle', pts: o.meas }], label: 'Calculated and measured ' + OWN_KINDS.find(k => k[0] === o.kind)[1].toLowerCase() });
      const db = h('div'), cd = new BL.Chart(db, { aspect: 0.4, maxH: 220, minH: 150 }); V.ownCharts.push(cd); V.tabCharts.push(cd);
      const xs = o.rows.map(r => r.x);
      cd.set({ x: { label: xl }, y: { label: 'Difference, calculated minus measured (' + (o.kind === 'prof' ? '% of axis' : '%') + ')' }, series: [{ name: 'Difference', color: '--s1', markers: 'circle', pts: o.rows.map(r => [r.x, r.diff]) }, { name: 'Tolerance', color: '--s2', dash: [4, 3], pts: o.rows.map(r => [r.x, r.tol]) }, { name: 'Tolerance (lower)', color: '--s2', dash: [4, 3], pts: o.rows.map(r => [r.x, -r.tol]) }], label: 'Difference against the tolerance' });
      res.appendChild(cb); res.appendChild(db);
      const tb = BL.ui.table({ id: 'tps-own-table', dense: true, columns: [{ key: 'x', label: xl, num: true }, { key: 'm', label: 'Measured', num: true }, { key: 'c', label: 'Calculated', num: true }, { key: 'd', label: 'Difference', num: true }, { key: 't', label: 'Tolerance', num: true }, { key: 'g', label: 'Gamma', num: true }, { key: 'r', label: 'Region' }, { key: 'p', label: 'Result' }],
        rows: o.rows.map(r => ({ x: fmt.sig(r.x, 3), m: fx1(r.meas, 2), c: fx1(r.calc, 2), d: (r.diff > 0 ? '+' : '') + fx1(r.diff, 2), t: '±' + r.tol, g: isFinite(r.gamma) ? fmt.sig(r.gamma, 2) : '–', r: r.region, p: r.pass ? 'Pass' : 'Fail' })) });
      res.appendChild(tb);
      res.appendChild(BL.ui.disclosure('What this comparison assumes', h('ul', { class: 'small' },
        h('li', { text: 'The calculation is a water phantom with a strip field (the engines are two-dimensional), set to a square of the same equivalent side, for ' + o.beam + ', ' + algoName(o.algo) + ', and the physics settings as they are now' + (changes(o.beam).length ? ' (changed from commissioned: ' + changes(o.beam).length + ')' : ' (as commissioned)') + '.' }),
        h('li', { text: o.how }), h('li', { text: 'Your readings are taken as relative values: no absolute dose, no detector correction, no re-centring and no smoothing. Lengths are in cm; a column in mm was converted.' }),
        h('li', { text: 'The set-up is SSD ' + o.setup.ssd + ' cm, a square of ' + o.setup.fs + ' cm at the isocentre plane' + (o.kind === 'dd' ? '' : ', depth ' + o.setup.depth + ' cm') + '. A difference in your real set-up shows up as a difference here.' }),
        h('li', { text: (o.o.local ? 'Gamma is local: the dose criterion is a share of each measured value.' : 'Gamma is global: the dose criterion is a share of the normalisation value (100%).') + ' The measurement is the reference and the calculation is evaluated by linear interpolation.' }),
        h('li', { text: OWN_TOL.dd }))));
    };
    V.ownRender();
    return box;
  }

  // ---------- tab: commissioning check ----------
  let COMM = null;
  function commSig(beam) { return JSON.stringify([beam, st.algo, effective(beam)]); }
  function commTab() {
    const box = h('div', { class: 'stack' }), used = []; for (const b of st.beams) if (used.indexOf(b.beam) < 0) used.push(b.beam);
    const beam = COMM && used.indexOf(COMM.beam) >= 0 ? COMM.beam : selBeam().beam, out = h('div', { class: 'stack', id: 'tps-cm-out' });
    const bsel = selectOf('tps-cm-beam', used.map(id => [id, id]), () => (COMM && COMM.pickBeam) || beam, v => { if (!COMM) COMM = { pickBeam: v }; COMM.pickBeam = v; });
    const baseChk = h('input', { type: 'checkbox', id: 'tps-cm-base' }); baseChk.checked = true;
    box.appendChild(h('p', { class: 'small muted', text: 'Commissioning checks compare the calculated dose in a water phantom with the beam model\'s measured-style data, as a physicist does after building a beam model. Change a source, kernel or collimator setting, run the check, and see which tests break.' }));
    box.appendChild(h('div', { class: 'row' }, BL.field('Beam', bsel, 'tps-cm-beam'), h('label', { class: 'check' }, baseChk, h('span', { text: 'Also run the commissioned model' })),
      h('button', { class: 'btn primary', type: 'button', id: 'tps-cm-run', text: 'Run commissioning check', on: { click: () => runComm(bsel.value || beam, baseChk.checked, out) } })));
    box.appendChild(out);
    if (COMM && COMM.rows) showComm(out);
    box.appendChild(sub('Compare with your own measurements', ownBlock()));
    return box;
  }
  function runComm(beam, withBase, out) {
    BL.clear(out); out.appendChild(h('p', { class: 'muted', text: 'Running: ' + algoName(st.algo) + ', water phantom' + (st.algo === 'mc' ? ' (Monte Carlo, this takes longer)' : '') + '...' }));
    setTimeout(() => {
      const keep = COMM && COMM.pickBeam;
      try {
        const t0 = performance.now(), rows = eng().commission(beam, effective(beam), st.algo);
        const diff = changes(beam).length > 0;
        const base = withBase && diff ? eng().commission(beam, commissioned(beam), st.algo) : null;
        COMM = { beam: beam, algo: st.algo, sig: commSig(beam), rows: rows, base: base, ms: performance.now() - t0, pickBeam: keep || beam };
      } catch (e) { COMM = { beam: beam, error: (e && e.message) || String(e), pickBeam: keep || beam }; }
      if (V.wtab === 'comm' && V.root) renderWork();
    }, 25);
  }
  function parseNum(s) { const m = /([-+]?\d*\.?\d+)/.exec(s || ''); return m ? +m[1] : NaN; }
  function showComm(out) {
    BL.clear(out);
    if (COMM.error) { out.appendChild(h('div', { class: 'callout warn', text: 'The check failed: ' + COMM.error })); return; }
    const rows = COMM.rows, pass = rows.filter(r => r.pass).length, stale = COMM.sig !== commSig(COMM.beam);
    out.appendChild(h('div', { class: 'row' }, h('span', { class: 'chip ' + (pass === rows.length ? 'good' : 'bad'), id: 'tps-cm-summary', text: pass + ' of ' + rows.length + ' tests pass' }),
      COMM.base ? h('span', { class: 'chip ' + (COMM.base.every(r => r.pass) ? 'good' : 'warn'), id: 'tps-cm-base-summary', text: 'Commissioned model: ' + COMM.base.filter(r => r.pass).length + ' of ' + COMM.base.length }) : null,
      stale ? h('span', { class: 'chip warn', text: 'Settings changed since this run' }) : null, h('span', { class: 'small muted', text: algoName(COMM.algo) + ', ' + fmt.fix(COMM.ms / 1000, 1) + ' s' })));
    const body = []; let last = '';
    rows.forEach((r, i) => {
      if (r.test !== last) { body.push(h('tr', { class: 'tps-grp' }, h('td', { colspan: COMM.base ? 8 : 7, text: r.test }))); last = r.test; }
      const b = COMM.base && COMM.base[i];
      body.push(h('tr', null, h('td', { text: r.where }), h('td', { class: 'n', text: fmt.sig(r.measured, 4) }), h('td', { class: 'n', text: fmt.sig(r.calculated, 4) }), h('td', { class: 'n', text: (r.diff > 0 ? '+' : '') + fmt.fix(r.diff, 2) }),
        h('td', { class: 'n', text: '±' + r.tol }), COMM.base ? h('td', { class: 'n', text: b ? (b.diff > 0 ? '+' : '') + fmt.fix(b.diff, 2) : '' }) : null, h('td', { class: 'dim small', text: r.unit }), h('td', null, h('span', { class: 'chip ' + (r.pass ? 'good' : 'bad'), text: r.pass ? 'Pass' : 'Fail' }))));
    });
    out.appendChild(h('div', { class: 'scroll-x tps-cm-scroll' }, h('table', { class: 'tbl', id: 'tps-cm-table' }, h('thead', null, h('tr', null, h('th', { text: 'Where' }), h('th', { class: 'n', text: 'Measured' }), h('th', { class: 'n', text: 'Calculated' }), h('th', { class: 'n', text: 'Diff' }), h('th', { class: 'n', text: 'Tol.' }), COMM.base ? h('th', { class: 'n', text: 'Diff, commissioned' }) : null, h('th', { text: 'Unit' }), h('th', { text: 'Result' }))), h('tbody', null, body))));
    if (eng().TOLERANCES) out.appendChild(h('p', { class: 'small muted', text: eng().TOLERANCES }));
    // overlay charts: depth dose and output factors; deviation against tolerance
    const dd = {}, ofs = [];
    rows.forEach((r, i) => {
      if (/^Depth dose/.test(r.test) && /^depth/.test(r.where)) { (dd[r.test] = dd[r.test] || []).push({ x: parseNum(r.where), m: r.measured, c: r.calculated, b: COMM.base && COMM.base[i] ? COMM.base[i].calculated : null }); }
      if (/^Output factor/.test(r.test)) ofs.push({ x: parseNum(r.where), m: r.measured, c: r.calculated, b: COMM.base && COMM.base[i] ? COMM.base[i].calculated : null });
    });
    const names = Object.keys(dd), mkChart = (title, pts, xl, yl, o) => {
      const cb = h('div'), ch = new BL.Chart(cb, { aspect: 0.5, maxH: 260, minH: 170 });
      V.tabCharts.push(ch);
      const ser = [{ name: 'Measured', color: '--s1', pts: pts.map(p => [p.x, p.m]) }, { name: 'Calculated', color: '--s2', pts: pts.map(p => [p.x, p.c]), dash: [5, 3] }];
      if (COMM.base) ser.push({ name: 'Commissioned model', color: '--s3', pts: pts.map(p => [p.x, p.b]), dash: [2, 3] });
      out.appendChild(sub(title, cb));
      ch.set(Object.assign({ x: { label: xl, min: 0 }, y: { label: yl, min: 0 }, series: ser, label: title }, o || {}));
    };
    if (names.length) { const pts = dd[names[Math.min(names.length - 1, 1)]]; mkChart('Depth dose: ' + names[Math.min(names.length - 1, 1)], pts, 'depth, cm', 'cGy per 100 MU'); }
    if (ofs.length) mkChart('Output factors', ofs, 'field size, cm', 'relative to the reference field', { x: { label: 'field size (square equivalent), cm', min: 0 }, y: { label: 'output ratio', min: 0 } });
    const cbar = h('div'), cc = new BL.Chart(cbar, { aspect: 0.45, maxH: 230, minH: 150 });
    V.tabCharts.push(cc); out.appendChild(sub('Deviation as a share of the tolerance (above 1 fails)', cbar));
    cc.set({ x: { label: 'test number', min: 0 }, y: { label: '|difference| / tolerance', min: 0 }, series: [{ name: 'Deviation', color: '--s2', type: 'bars', pts: rows.map((r, i) => [i + 1, Math.abs(r.diff) / (r.tol || 1)]) }], marks: [], label: 'Deviation over tolerance for each test' });
  }

  // ---------- tab: compare ----------
  function structTable(c, ids) {
    const G = c.grid, rows = [];
    for (const id of ids) {
      const s = G.structs.find(q => q.id === id);
      if (!s || !s.mask) continue;
      const a = stats(c.a, s.mask), b = stats(c.b, s.mask);
      rows.push(h('tr', null, h('td', null, h('i', { class: 'tps-sw', style: 'background:' + s.col }), ' ' + s.name),
        h('td', { class: 'n', text: fx1(a.mean) + ' / ' + fx1(b.mean) }), h('td', { class: 'n', text: fx1(100 * (b.mean / a.mean - 1), 1) + '%' }), h('td', { class: 'n', text: fx1(a.min) + ' / ' + fx1(b.min) }), h('td', { class: 'n', text: fx1(a.max) + ' / ' + fx1(b.max) }), h('td', { class: 'n', text: fx1(a.d(95)) + ' / ' + fx1(b.d(95)) })));
    }
    return h('div', { class: 'scroll-x' }, h('table', { class: 'tbl', id: 'tps-cmp-structs' }, h('thead', null, h('tr', null, ['Structure', 'Mean A / B, cGy', 'Mean change', 'Min A / B', 'Max A / B', 'D95 A / B'].map(t => h('th', { text: t })))), h('tbody', null, rows)));
  }
  function compareTab() {
    const box = h('div', { class: 'stack' }), list = RES.list, c = st.cmp;
    if (list.length < 2) { box.appendChild(h('div', { class: 'callout', id: 'tps-cmp-none', text: 'Compare mode needs two calculations. Calculate, then change the algorithm, a setting, a beam or the grid and calculate again: every result is kept (the last eight) and can be set against any other.' })); return box; }
    const opts = list.map(r => [r.id, r.label + (r.running ? ' (running)' : '')]);
    const A = resById(c.a) || list[0], B = resById(c.b) || list[list.length - 1];
    box.appendChild(h('div', { class: 'grid tight' },
      BL.field('A (reference)', selectOf('tps-cmp-a', opts, () => A.id, v => { c.a = +v; changed(); renderTab(); }), 'tps-cmp-a'),
      BL.field('B (compared)', selectOf('tps-cmp-b', opts, () => B.id, v => { c.b = +v; changed(); renderTab(); }), 'tps-cmp-b')));
    box.appendChild(h('div', { class: 'row' }, h('button', { class: 'btn small', type: 'button', id: 'tps-cmp-swap', text: 'Swap A and B', on: { click: () => { const t = c.a; c.a = c.b; c.b = t; changed(); renderTab(); } } }),
      BL.seg('tps-cmp-map', [['a', 'Show A'], ['b', 'Show B'], ['diff', 'B minus A'], ['gamma', 'Gamma']], c.map, v => { c.map = v; changed(); renderTab(); })));
    box.appendChild(BL.field('Monitor units', BL.seg('tps-cmp-mu', [['same', 'As entered for each'], ['norm', 'Each normalised to the prescription']], c.mu, v => { c.mu = v; changed(); renderTab(); })));
    box.appendChild(h('div', { class: 'grid tight' },
      numField('tps-cmp-dd', 'Dose criterion', '%', () => c.dd, v => { c.dd = clamp(v, 0.1, 20); changed(); renderTab(); }, { step: 0.5, min: 0.1, max: 20 }),
      numField('tps-cmp-dta', 'Distance criterion', 'mm', () => c.dta, v => { c.dta = clamp(v, 0.1, 20); changed(); renderTab(); }, { step: 0.5, min: 0.1, max: 20 }),
      numField('tps-cmp-cut', 'Lower threshold', '% of max', () => c.cut, v => { c.cut = clamp(v, 0, 90); changed(); renderTab(); }, { step: 1, min: 0, max: 90 }),
      numField('tps-cmp-range', 'Difference map range', '% of max', () => c.range, v => { c.range = clamp(v, 0.5, 100); changed(); renderTab(); }, { step: 1, min: 0.5, max: 100 })));
    box.appendChild(checkbox('tps-cmp-local', 'Local dose difference (default is global)', () => c.local, v => { c.local = v; changed(); renderTab(); }));
    if (!hasDose(A) || !hasDose(B)) { box.appendChild(h('div', { class: 'callout warn', text: 'One of the results holds no dose.' })); return box; }
    const r = cmpResult(A, B), norm = c.mu === 'norm';
    const gp = isFinite(r.gamma.pass) ? 100 * r.gamma.pass : NaN;
    box.appendChild(BL.ui.tiles([tl('tps-cmp-gamma', 'Gamma pass rate', isFinite(gp) ? fx1(gp) : '–', '%', { state: isFinite(gp) ? (gp >= 95 ? 'good' : gp >= 90 ? 'warn' : 'bad') : '', help: 'The share of points above the lower threshold with gamma at most 1. State: the teaching level of 95% used by this program (not a protocol).' }),
      tl('tps-cmp-maxdiff', 'Largest difference', fx1(r.maxDiff), 'cGy'), tl('tps-cmp-meandiff', 'Mean difference in the body', fmt.fix(r.meanDiff, 2), 'cGy'),
      tl('tps-cmp-crit', 'Criteria', (c.local ? 'local ' : 'global ') + c.dd + '% / ' + c.dta + ' mm', '')], { dense: true }));
    if (r.resampled) box.appendChild(h('p', { class: 'small muted', text: 'The two results use different grids: B was interpolated onto the grid of A.' }));
    if (!norm) box.appendChild(h('p', { class: 'small muted', text: 'Doses are compared for the monitor units entered, so a change in a setting that changes the output shows directly.' }));
    // point differences
    const pts = [['Isocentre of beam 1', st.beams[0].iso.slice()]];
    if (st.rx.mode === 'point') pts.push(['Prescription point', st.rx.pt.slice()]);
    if (V.hover) pts.push(['Probe position', V.hover.slice()]);
    if (r.maxAt) pts.push(['Largest difference', r.maxAt.slice()]);
    box.appendChild(h('div', { class: 'scroll-x' }, h('table', { class: 'tbl', id: 'tps-cmp-points' }, h('thead', null, h('tr', null, ['Point', 'x, y (cm)', 'A, cGy', 'B, cGy', 'B minus A', 'of A'].map(t => h('th', { text: t })))),
      h('tbody', null, pts.map(p => { const va = sample(r.a, r.grid, p[1][0], p[1][1]), vb = sample(r.b, r.grid, p[1][0], p[1][1]); return h('tr', null, h('td', { text: p[0] }), h('td', { class: 'n', text: fx1(p[1][0]) + ', ' + fx1(p[1][1]) }), h('td', { class: 'n', text: fx1(va) }), h('td', { class: 'n', text: fx1(vb) }), h('td', { class: 'n', text: (vb - va > 0 ? '+' : '') + fx1(vb - va) }), h('td', { class: 'n', text: va > 0 ? fx1(100 * (vb - va) / va) + '%' : '–' })); })))));
    const ids = dvhIds();
    box.appendChild(sub('Structures: A and B', structTable(r, ids)));
    // difference of the histograms
    const cb = h('div'), ch = new BL.Chart(cb, { aspect: 0.55, maxH: 280, minH: 180 }); V.tabCharts.push(ch);
    box.appendChild(sub('Difference of the dose-area histograms (B minus A)', [cb, h('p', { class: 'small muted', text: 'At each dose, the share of the structure that receives at least that dose in B, less the share in A. A shift of the whole curve to the left or right appears as a hump.' })]));
    const top = Math.max(r.max, 1) * 1.1, ser = [];
    ids.slice(0, 4).forEach((id, k) => {
      const s = r.grid.structs.find(q => q.id === id); if (!s || !s.mask) return;
      const da = dvh(r.a, s.mask, { max: top, bins: 100 }), db = dvh(r.b, s.mask, { max: top, bins: 100 });
      ser.push({ name: s.name, color: '--s' + (k + 1), pts: da.map((p, j) => [p[0], db[j][1] - p[1]]) });
    });
    ch.set({ x: { label: 'dose, cGy', min: 0 }, y: { label: 'B minus A, % of area' }, series: ser, label: 'Difference of the dose-area histograms', empty: 'Choose structures under the histogram.' });
    return box;
  }

  // ---------- tab: summary ----------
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
    const box = h('div', { class: 'stack' }), pre = h('textarea', { class: 'input', id: 'tps-summary', readonly: true, rows: 22, 'aria-label': 'Plan summary', style: 'font-family:var(--font-m);font-size:var(--t-xs);width:100%' });
    pre.value = summaryText();
    box.appendChild(pre);
    box.appendChild(h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', id: 'tps-copy', text: 'Copy summary', on: { click: () => BL.copy(summaryText(), 'Plan summary copied.') } })));
    return box;
  }

  // ---------- tabs ----------
  // The rail holds the plan and the patient; the analysis panel under the stage holds the other four.
  const TABS = [['plan', 'Plan'], ['patient', 'Patient'], ['compare', 'Compare'], ['admin', 'Physics settings'], ['comm', 'Commissioning'], ['summary', 'Summary']];
  const RAIL_TABS = ['plan', 'patient'], WORK_TABS = ['compare', 'admin', 'comm', 'summary'];
  const BUILD = { plan: planTab, patient: patientTab, compare: compareTab, admin: adminTab, comm: commTab, summary: summaryTab };
  function withSync(list, fn) { const prev = V.sync; V.sync = list; try { return fn(); } finally { V.sync = prev; } }
  function paintTabs() { for (const b of V.tabBtns || []) { const t = b.getAttribute('data-t'), on = t === V.rtab || t === V.wtab; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; } }
  function renderRail() {
    if (!V.railBody) return;
    V.syncR = []; V.beamList = null;
    BL.clear(V.railBody);
    withSync(V.syncR, () => V.railBody.appendChild((BUILD[V.rtab] || planTab)()));
    paintTabs();
  }
  function renderWork() {
    if (!V.workBody) return;
    for (const c of V.tabCharts) { try { c.destroy(); } catch (e) { /* gone */ } }
    V.tabCharts = []; V.syncW = [];
    BL.clear(V.workBody);
    withSync(V.syncW, () => V.workBody.appendChild((BUILD[V.wtab] || summaryTab)()));
    paintTabs();
    V.dirty = true; V.chartsDirty = true; schedule();
  }
  function renderTab() { renderRail(); renderWork(); V.dirty = true; V.chartsDirty = true; schedule(); }
  function setTab(t) {
    if (!BUILD[t]) t = 'plan';
    st.tab = t;
    if (RAIL_TABS.indexOf(t) >= 0) { V.rtab = t; BL.store.set('tps', st); renderRail(); }
    else { V.wtab = t; BL.store.set('tps', st); renderWork(); if (V.workPanel && V.workPanel.scrollIntoView) { try { V.workPanel.scrollIntoView({ block: 'nearest' }); } catch (e) { /* not essential */ } } }
    V.dirty = true; V.chartsDirty = true; schedule();
  }
  const compareOn = () => V.wtab === 'compare';

  // ---------- profile and histogram under the stage ----------
  function dvhIds() {
    const G = calcGrid(), have = G.structs.filter(s => !s.all).map(s => s.id);
    let ids = Array.isArray(st.dvh) ? st.dvh.filter(i => have.indexOf(i) >= 0) : null;
    if (!ids || !ids.length) ids = [have.indexOf(phOf().target) >= 0 ? phOf().target : have[0]].concat(have.filter(i => i !== phOf().target).slice(0, 2)).filter(Boolean);
    return ids.slice(0, 4);
  }
  function renderDvhChoices() {
    if (!V.dvhPick) return;
    BL.clear(V.dvhPick);
    const ids = dvhIds();
    calcGrid().structs.filter(s => !s.all).forEach(s => {
      const on = ids.indexOf(s.id) >= 0, i = h('input', { type: 'checkbox', id: 'tps-dvh-' + s.id }); i.checked = on;
      i.addEventListener('change', () => { let cur = dvhIds(); cur = i.checked ? cur.concat([s.id]) : cur.filter(q => q !== s.id); if (cur.length > 4) cur = cur.slice(-4); if (!cur.length) cur = [s.id]; st.dvh = cur; BL.store.set('tps', st); renderDvhChoices(); V.chartsDirty = true; schedule(); if (st.tab === 'compare') renderTab(); });
      V.dvhPick.appendChild(h('label', { class: 'check' }, i, h('i', { class: 'tps-sw', style: 'background:' + s.col }), h('span', { text: s.name })));
    });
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
  function tl(id, label, value, unit, o) { const t = BL.ui.tile(Object.assign({ id: id + '-tile', label: label, unit: unit }, o)); t.querySelector('.ui-tile-num').id = id; t.update({ value: value }); return t; }
  function updateTiles() {
    if (!V.tiles) return;
    const r = RES.cur, G = calcGrid(), sh = shown();
    if (!hasDose(r)) { V.tiles.max.update({ value: '–', sub: 'Press Calculate' }); V.tiles.mean.update({ value: '–', sub: '' }); V.tiles.d95.update({ value: '–', sub: '' }); V.tiles.calc.update({ value: '–', sub: statusInfo().text }); V.cv.setAttribute('aria-label', 'Transverse slice with no dose yet. Press Calculate.'); return; }
    const arr = scaled(r), tgt = G.structs.find(q => q.id === phOf().target && q.mask), rx = st.rx.mode !== 'none' ? st.rx.dose : NaN;
    const mx = maxOf(arr), t = tgt ? stats(arr, tgt.mask) : null, un = r.algo === 'mc' && uncMean(r) > 0 ? ' ± ' + fmt.fix(100 * uncMean(r), 1) + '%' : '';
    V.tiles.max.update({ value: +mx.toPrecision(4), sub: isFinite(rx) ? fx1(100 * mx / rx) + '% of the prescription' : '' });
    V.tiles.mean.update({ value: t ? +t.mean.toPrecision(4) : '–', sub: t && isFinite(rx) ? fx1(100 * t.mean / rx) + '% of the prescription' : (tgt ? tgt.name : '') });
    V.tiles.d95.update({ value: t ? +t.d(95).toPrecision(4) : '–', sub: t && isFinite(rx) ? fx1(100 * t.d(95) / rx) + '% of the prescription' : '', state: t && isFinite(rx) ? (t.d(95) >= 0.95 * rx ? 'good' : 'warn') : '', stateLabel: t && isFinite(rx) ? (t.d(95) >= 0.95 * rx ? 'At least 95%' : 'Below 95%') : '' });
    V.tiles.calc.update({ value: r.algo === 'mc' ? fmt.count(r.histories) + ' histories' : algoName(r.algo), sub: (r.algo === 'mc' ? (un ? 'noise' + un + ' (1 SD)' : '') : r.ms ? fmt.fix(r.ms / 1000, 2) + ' s' : '') });
    V.cv.setAttribute('aria-label', 'Transverse slice of ' + phOf().name + ' with the dose from ' + st.beams.length + (st.beams.length === 1 ? ' beam' : ' beams') + '. Maximum dose ' + fx1(mx) + ' cGy' + (t ? ', target mean ' + fx1(t.mean) + ' cGy' : '') + '. Left and right arrow keys turn the selected beam; Enter calculates.');
  }
  function updateCharts() {
    if (!V.root || !V.charts.prof) return;
    updateTiles();
    if (V.v3d) { try { V.v3d.update(); } catch (e) { console.error(e); } }
    const G = calcGrid(), A = resById(st.cmp.a), B = resById(st.cmp.b), cmp = compareOn() && hasDose(A) && hasDose(B);
    let list = [];
    if (cmp) { const c = cmpResult(A, B); list = [['A', c.a, c.grid], ['B', c.b, c.grid]]; }
    else if (hasDose(RES.cur)) list = [['Dose', scaled(RES.cur), RES.cur.grid]];
    const usePct = st.show.pct && st.rx.mode !== 'none' && !(cmp && st.cmp.mu === 'same'), uf = usePct ? 100 / st.rx.dose : 1, unit = usePct ? '% of prescription' : 'cGy';
    const pr = st.prof, p0 = [pr[0], pr[1]], p1 = [pr[2], pr[3]], len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    const ser = list.map((q, i) => ({ name: q[0], color: '--s' + (i + 1), dash: i ? [5, 3] : null, pts: profile(q[1], q[2], p0, p1).map(p => [p[0], p[1] * uf]) }));
    V.charts.prof.set({ x: { label: 'distance from A along the line, cm', min: 0, max: Math.max(1, len) }, y: { label: 'dose, ' + unit, min: 0 }, series: ser, label: 'Dose profile along the line from A to B', empty: 'Calculate to see the profile.' });
    V.charts.dens.set({ x: { label: 'distance from A along the line, cm', min: 0, max: Math.max(1, len) }, y: { label: 'relative electron density', min: 0 }, series: [{ name: 'Density', color: '--s3', pts: profile(G.rho, G, p0, p1) }], label: 'Density along the line' });
    const e = ser.length ? edges(ser[0].pts) : null, o = V.profOut;
    BL.clear(o);
    o.appendChild(tl('tps-pf-len', 'Line length', fx1(len), 'cm'));
    if (e) { o.appendChild(tl('tps-pf-max', 'Maximum on the line', fx1(e.max, usePct ? 1 : 0), usePct ? '%' : 'cGy')); o.appendChild(tl('tps-pf-w50', 'Width at 50%', isFinite(e.width) ? fx1(e.width, 2) : '–', 'cm')); o.appendChild(tl('tps-pf-penl', 'Penumbra 80 to 20%, A side', isFinite(e.penL) ? fx1(e.penL * 10, 1) : '–', 'mm')); o.appendChild(tl('tps-pf-penr', 'Penumbra 80 to 20%, B side', isFinite(e.penR) ? fx1(e.penR * 10, 1) : '–', 'mm')); }
    // histograms
    const ids = dvhIds().slice(0, cmp ? 2 : 4), dser = [];
    let top = 0;
    for (const q of list) for (const id of ids) { const s = q[2].structs.find(z => z.id === id); if (s && s.mask) top = Math.max(top, stats(q[1], s.mask).max); }
    top = top > 0 ? top * 1.05 : 1;
    const dk = usePct ? 100 / st.rx.dose : 1;
    list.forEach((q, qi) => ids.forEach((id, k) => { const s = q[2].structs.find(z => z.id === id); if (s && s.mask) dser.push({ name: s.name + (cmp ? ' (' + q[0] + ')' : ''), color: '--s' + (k + 1), dash: qi ? [5, 3] : null, pts: dvh(q[1], s.mask, { max: top, bins: 100, k: dk }).map(p => [p[0] * dk, p[1]]) }); }));
    V.charts.dvh.set({ x: { label: 'dose, ' + (usePct ? '% of prescription' : 'cGy'), min: 0 }, y: { label: 'share of the structure area, %', min: 0, max: 100 }, series: dser, label: 'Dose-area histogram of the structures in this slice', empty: 'Calculate to see the histogram.' });
    BL.clear(V.dvhTable);
    if (list.length) {
      const q = list[0], rows = [];
      for (const id of ids) {
        const s = q[2].structs.find(z => z.id === id); if (!s || !s.mask) continue;
        const t = stats(q[1], s.mask), rx = st.rx.mode !== 'none' ? st.rx.dose : NaN;
        rows.push(h('tr', null, h('td', null, h('i', { class: 'tps-sw', style: 'background:' + s.col }), ' ' + s.name), h('td', { class: 'n', text: fx1(t.n * q[2].h * q[2].h, 1) }), h('td', { class: 'n', text: fx1(t.min) }), h('td', { class: 'n', text: fx1(t.mean) }), h('td', { class: 'n', text: fx1(t.max) }), h('td', { class: 'n', text: fx1(t.d(95)) }), h('td', { class: 'n', text: fx1(t.d(5)) }), h('td', { class: 'n', text: isFinite(rx) ? fx1(t.v(rx)) : '–' })));
      }
      V.dvhTable.appendChild(h('table', { class: 'tbl', id: 'tps-dvh-table' }, h('thead', null, h('tr', null, ['Structure', 'Area, cm²', 'Min, cGy', 'Mean, cGy', 'Max, cGy', 'D95, cGy', 'D5, cGy', 'V100, %'].map(t => h('th', { text: t })))), h('tbody', null, rows)));
      const r = RES.cur;
      if (!cmp && r && r.algo === 'mc' && uncMean(r) > 0) V.dvhTable.appendChild(h('p', { class: 'small muted', text: 'Monte Carlo noise (about ' + fmt.fix(100 * uncMean(r), 1) + '%) lowers the minimum and raises the maximum of every structure; D95 and the mean are steadier.' }));
    }
  }

  // ---------- the task shown after a scenario is opened ----------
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
    if (!p) return;
    const fs = withSync(V.syncT, focusSettings);
    V.task.appendChild(h('div', { class: 'callout', id: 'tps-task' }, h('b', { text: p.title }), h('p', { class: 'tps-task-line', text: p.task[0] }), h('p', { class: 'tps-task-line', text: p.task[1] }),
      fs.length ? h('div', { class: 'stack', style: 'margin-top:8px' }, h('span', { class: 'legend', text: 'Settings for this task (physics settings, administrator)' }), withSync(V.syncT, () => fs.map(s => settingRow(s, 'tps-f-')))) : null,
      ph2(p)));
  }
  const ph2 = p => (st.preset === 'ctcal' ? h('p', { class: 'small muted', text: 'Reset the curve under Physics settings, CT calibration curve.' }) : st.preset === 'grid' ? h('p', { class: 'small muted', text: 'Change the grid under Patient, Calculation grid.' }) : null);

  // ---------- the view ----------
  const CSS = [
    '.tps-mark{display:inline-flex;align-items:center;padding:3px 10px;border-radius:999px;border:1px solid var(--warn);background:var(--warn-bg);color:var(--warn);font-family:var(--font-d);font-weight:700;font-size:calc(12.5px * var(--ts));letter-spacing:.04em}',
    '.tps-lv{display:inline-flex;align-items:center;gap:5px;margin-right:10px;font-family:var(--font-m);font-size:var(--t-xs);color:var(--screen-ink)}',
    '.tps-lv i{display:inline-block;width:14px;height:10px;border-radius:2px}',
    '.tps-sw{display:inline-block;width:10px;height:10px;border-radius:2px;vertical-align:baseline;margin-right:2px}',
    '.tps-task-line{margin:6px 0 0}',
    '.tps-two{display:grid;grid-template-columns:repeat(auto-fit,minmax(128px,1fr));gap:10px 12px}',
    '.tps-iu{display:inline-flex;align-items:center;gap:4px}',
    '.tps-tabs{display:flex;flex-wrap:wrap;gap:4px;margin-bottom:10px}',
    '.tps-tabs.rail{margin:0 0 12px}',
    '.tps-bar{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;padding:8px 10px;border-bottom:1px solid var(--screen-line);color:var(--screen-ink);font-size:var(--t-s)}',
    '.tps-bar #tps-info{color:var(--screen-dim);font-size:var(--t-xs)}',
    '.tps-stagebox{display:block;width:100%}',
    '.tps-stagebox canvas{display:block;width:100%}',
    '.tps-stagefoot{padding:8px 10px;border-top:1px solid var(--screen-line);color:var(--screen-ink)}',
    '.tps-stagefoot .probe{font-family:var(--font-m);font-size:var(--t-xs);color:var(--screen-ink);overflow-wrap:anywhere}',
    '.tps-admin{border:2px dashed var(--warn);border-radius:var(--r);background:var(--surface);overflow:hidden}',
    '.tps-admin-bar{display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;padding:9px 12px;background:var(--warn-bg);color:var(--warn);border-bottom:2px dashed var(--warn)}',
    '.tps-admin-bar .small{color:var(--ink-2);flex-basis:100%}',
    '.tps-admin-body{padding:12px}',
    '.tps-set{padding:10px 0;border-bottom:1px solid var(--line);display:flex;flex-direction:column;gap:6px}',
    '.tps-set.changed{border-left:3px solid var(--warn);padding-left:9px}',
    '.tps-set-foot{gap:6px 10px;align-items:center}',
    '.tps-grp td{background:var(--well);font-weight:600}',
    '.tps-cm-scroll{max-height:420px;overflow:auto}',
    '.tps-beamrow{gap:6px;flex-wrap:nowrap}',
    '.tps-ctrow{gap:8px}',
    '.tps-sub{display:flex;flex-direction:column;gap:8px;border:1px solid var(--line);border-radius:var(--r-s);padding:10px 12px}',
    '.tps-sub>h4{margin:0;font-family:var(--font-d);font-size:var(--t-m)}',
    '.tps-own-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px 12px}',
    '.tps-wrap-panels{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr));gap:16px}'].join('\n');

  function onDocKey(ev) {
    if (!V.root || ev.defaultPrevented) return;
    const tag = ev.target && ev.target.tagName, typing = /^(INPUT|TEXTAREA|SELECT)$/.test(tag || '');
    if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter') { ev.preventDefault(); doCalc(); return; }
    if (ev.altKey && !typing && (ev.key === 'c' || ev.key === 'C')) { ev.preventDefault(); setTab('compare'); return; }
    if (ev.altKey && !typing && (ev.key === 'r' || ev.key === 'R')) { ev.preventDefault(); resetAll(); BL.toast('Physics settings reset to the commissioned model.'); }
  }

  BL.views.tps = {
    enter(root, arg) {
      BL.addStyle('tps', CSS);
      loadState();
      if (arg && PRESETS.some(p => p.id === arg)) { applyPreset(arg); BL.store.set('tps', st); }
      V.root = root; V.doc = document; V.sync = []; V.syncR = []; V.syncW = []; V.syncT = []; V.tabCharts = []; V.hover = null; V.drag = null; V.dirty = true; V.tick = 0; V.img = null; V.raf = 0; V.st = null;
      if (!BUILD[st.tab]) st.tab = 'plan';
      V.rtab = RAIL_TABS.indexOf(st.tab) >= 0 ? st.tab : 'plan'; V.wtab = WORK_TABS.indexOf(st.tab) >= 0 ? st.tab : 'summary';
      const ph0 = phOf();
      const wb = BL.ui.workbench({ id: 'tpsw', eyebrow: 'Planning', title: 'Planning system', railTitle: 'Plan and patient', stageTitle: 'Dose on one slice',
        purpose: 'A pseudo treatment planning system in which the physics settings that are normally locked behind administrator rights can be changed, so you can see how fundamental settings change a dose distribution.',
        presets: { view: 'tps', current: st.preset || arg || null, restores: true, state: planSig }, actions: [h('span', { class: 'tps-mark', id: 'tps-mark', text: MARK })],
        limits: 'One transverse slice of a drawn phantom, not a patient, with no patient data. Every field is a long strip, and the pages count it as a square field twice as wide. With 6 MV a real strip is nearer 1.7 times, so the doses here are about 0.6 to 2.5% high at 10 cm depth for strips of 2 to 20 cm; the collimator factor, read the same way, can add up to 2% (D-21 in the Validation centre). The dose engines are simplified teaching versions fitted to this program\'s own Monte Carlo and beam models, not a vendor\'s commissioned algorithms. The commissioning check compares them with the beam model, not with a measurement, unless you bring your own measurements. ' + MARK,
        about: [h('p', { text: 'The slice is seen from the feet of a supine patient, anterior at the top. Gantry angles follow IEC 61217. The colour wash uses one colour scale from 0 to 110% of the reference (the prescription, or the maximum when nothing is normalised); labelled lines mark the isodose levels you choose. Monte Carlo results show their statistical noise. Settings you change in the administrator panel apply to your calculations only and are flagged until you reset them.' })] });
      BL.calmL2.setup(wb, { fold: { open: ['Beams', 'Prescription and normalisation'] }, announce: true });   // the beams and the prescription are set before the first run
      root.appendChild(wb.root);
      V.banner = h('div', { class: 'stack', id: 'tps-banner', style: 'gap:8px' }); V.task = h('div', { id: 'tps-taskbox' });
      wb.stageEl.parentNode.insertBefore(V.task, wb.stageEl); wb.stageEl.parentNode.insertBefore(V.banner, V.task);
      // rail: algorithm, then the plan and the patient
      const note = h('p', { class: 'small muted', id: 'tps-algo-note' });
      const setNote = () => { const a = algoList().find(q => q.id === st.algo); note.textContent = a && a.note ? a.note : ''; };
      V.algoSel = BL.ui.select({ id: 'tps-algo', label: 'Calculation algorithm', items: algoList().map(a => [a.id, a.name]), value: st.algo, onChange: v => { st.algo = String(v); setNote(); changed(); syncAll(); } });
      setNote();
      wb.rail.appendChild(BL.ui.group('Calculation', [V.algoSel, note]));
      V.tabBtns = TABS.map(t => h('button', { type: 'button', role: 'tab', id: 'tps-tab-' + t[0], 'data-t': t[0], text: t[1], 'aria-selected': 'false', on: { click: () => setTab(t[0]) } }));
      wb.rail.appendChild(h('div', { class: 'tabs tps-tabs rail', role: 'tablist', 'aria-label': 'Plan and patient' }, V.tabBtns.filter(b => RAIL_TABS.indexOf(b.getAttribute('data-t')) >= 0)));
      V.railBody = h('div', { id: 'tps-tabbody', class: 'stack' });
      wb.rail.appendChild(V.railBody);
      // stage
      V.cv = h('canvas', { class: 'stage', id: 'tps-stage', tabindex: '0', role: 'img', 'aria-label': 'Transverse slice with the dose distribution. Left and right arrow keys change the gantry angle of the selected beam. Enter calculates.' });
      V.sChip = h('span', { class: 'chip', id: 'tps-status', text: '' }); V.sInfo = h('span', { id: 'tps-info' });
      V.probe = h('div', { class: 'probe', id: 'tps-probe' }); V.legend = h('div', { class: 'row', id: 'tps-legend', style: 'gap:2px 4px' });
      V.calcBtn = BL.ui.button({ id: 'tps-calc', label: 'Calculate', icon: 'play', kind: 'primary', title: 'Calculate (Ctrl+Enter)', onClick: doCalc });
      V.stopBtn = BL.ui.button({ id: 'tps-stop', label: 'Stop', icon: 'stop', onClick: doStop }); V.stopBtn.style.display = 'none';
      const toolSeg = BL.ui.seg({ id: 'tps-tool', size: 'small', ariaLabel: 'Pointer tool', items: [['move', 'Move beams and lines'], ['wl', 'Window and level'], ['edit', 'Edit phantom'], ['point', 'Dose point']], value: st.tool, onChange: v => { st.tool = v; BL.store.set('tps', st); } });
      const keys = BL.ui.help(h('span', null, 'Ctrl+Enter calculates. Alt+C opens Compare. Alt+R resets the physics settings to the commissioned model. With the picture selected: Enter calculates, the left and right arrows turn the selected beam (Shift for 5 degrees), plus, minus and 0 zoom.'), { label: 'keyboard shortcuts', id: 'tps-keys' });
      wb.toolbar.appendChild(V.calcBtn); wb.toolbar.appendChild(V.stopBtn); wb.toolbar.appendChild(V.sChip); wb.toolbar.appendChild(V.sInfo);
      wb.toolbar.appendChild(h('span', { class: 'grow' }));
      wb.toolbar.appendChild(toolSeg);
      V.stBox = h('div', { class: 'tps-stagebox' }, V.cv);
      wb.stage.appendChild(V.stBox);
      wb.stage.appendChild(h('div', { class: 'tps-stagefoot' }, V.legend, V.probe));
      V.st = BL.ui.stage(V.cv, { world: { x0: 0, x1: ph0.w, y0: 0, y1: ph0.h }, pad: 0, height: cw => cw * phOf().h / phOf().w, minH: 120, maxH: 820, maxZoom: 6, draw: drawStage });
      V.st.tools('tps').forEach(b => wb.toolbar.appendChild(b)); wb.toolbar.appendChild(keys);
      // tiles: the numbers of the current result
      V.tiles = { max: BL.ui.tile({ id: 'tps-tile-max', label: 'Maximum dose', unit: 'cGy', help: 'The highest dose in the slice, for the monitor units entered (after any normalisation).' }),
        mean: BL.ui.tile({ id: 'tps-tile-mean', label: 'Target mean dose', unit: 'cGy' }), d95: BL.ui.tile({ id: 'tps-tile-d95', label: 'Target D95', unit: 'cGy', help: 'The dose that 95% of the target area receives or exceeds.' }),
        calc: BL.ui.tile({ id: 'tps-tile-calc', label: 'Calculation', help: 'The algorithm and, for Monte Carlo, the histories and the statistical noise (1 SD).' }) };
      Object.keys(V.tiles).forEach(k => wb.tiles.appendChild(V.tiles[k]));
      // panels: histogram and profile, then the analysis panel
      const pbox = h('div'), dbox = h('div'), nbox = h('div');
      V.charts = { prof: new BL.Chart(pbox, { aspect: 0.42, maxH: 280, minH: 170 }), dens: new BL.Chart(nbox, { aspect: 0.3, maxH: 170, minH: 120 }), dvh: new BL.Chart(dbox, { aspect: 0.5, maxH: 320, minH: 180 }) };
      V.profOut = BL.ui.tiles([], { dense: true }); V.dvhPick = h('div', { class: 'row', id: 'tps-dvhpick' }); V.dvhTable = h('div', { class: 'scroll-x' });
      wb.panels.appendChild(BL.ui.panel('Dose-area histogram (this slice)', [h('p', { class: 'small muted', text: 'The slice has area rather than volume, so this is a dose-area histogram: the share of each structure that receives at least the dose on the horizontal axis. Choose up to four structures.' }), V.dvhPick, dbox, V.dvhTable], { id: 'tps-dvh-panel' }));
      wb.panels.appendChild(BL.ui.panel('Profile along the white line', [h('p', { class: 'small muted', text: 'Drag the line or its ends A and B on the picture. A line along the beam axis gives a depth-dose curve; a line across it gives a profile.' }), pbox, nbox, V.profOut], { id: 'tps-prof-panel' }));
      V.workBody = h('div', { id: 'tps-workbody', class: 'stack' });
      V.workPanel = BL.ui.panel('Compare, physics settings, commissioning and summary', [h('div', { class: 'tabs tps-tabs', role: 'tablist', 'aria-label': 'Analysis' }, V.tabBtns.filter(b => WORK_TABS.indexOf(b.getAttribute('data-t')) >= 0)), V.workBody], { id: 'tps-work', span: 'all' });
      wb.panels.appendChild(V.workPanel);
      // the 3D dose view (src/mods/tps_3d.js): first among the panels; it follows the plan in updateCharts
      V.v3d = null; try { if (BL.tps3d) V.v3d = BL.tps3d.mount(wb); } catch (e) { console.error(e); V.v3d = null; }
      V.cv.addEventListener('pointerdown', pointerDown); V.cv.addEventListener('pointermove', pointerMove); V.cv.addEventListener('pointerup', pointerUp); V.cv.addEventListener('pointercancel', pointerUp); V.cv.addEventListener('pointerleave', pointerLeave); V.cv.addEventListener('keydown', keyDown);
      V.docKey = onDocKey; document.addEventListener('keydown', V.docKey);
      renderBanner(); renderTask(); renderDvhChoices(); renderTab(); renderStatus(); draw(); updateCharts();
      if (mc) schedule();
    },
    leave() {
      if (V.raf) { cancelAnimationFrame(V.raf); V.raf = 0; }
      if (calcTimer) { clearTimeout(calcTimer); calcTimer = 0; pending = false; }
      stopMC();
      if (V.docKey) { document.removeEventListener('keydown', V.docKey); V.docKey = null; }
      for (const c of V.tabCharts) { try { c.destroy(); } catch (e) { /* gone */ } }
      for (const k of Object.keys(V.charts)) { try { V.charts[k].destroy(); } catch (e) { /* gone */ } }
      if (V.st) { try { V.st.destroy(); } catch (e) { /* gone */ } V.st = null; }
      if (V.v3d) { try { V.v3d.destroy(); } catch (e) { /* gone */ } V.v3d = null; }
      V.charts = {}; V.tabCharts = []; V.root = null; V.drag = null; fitting = null;
      if (st) BL.store.set('tps', st);
    },
  };
  BL.addSection('planning', 'tps', 'Planning system', 10, ['romp']);
  BL.addPresets('tps', PRESETS.map(p => ({ id: p.id, title: p.title })));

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
    beamGeom: beamGeom, engine: eng, state: () => ensure(), results: () => RES.list, current: () => RES.cur, load: id => { ensure(); const ok = applyPreset(id); if (ok && V.root) { renderBanner(); renderTask(); renderDvhChoices(); renderTab(); onResult(); } return ok; },
    calcNow: calcNow, status: status, changes: changes, commissioned: commissioned, effective: effective, normK: normK, summary: summaryText, grid: calcGrid, setOver: (key, v) => { ensure(); const s = settingsList().find(q => q.key === key); if (!s) return false; setOver(s, v); return true; }, touch: () => { ensure(); sigNow = jobSig(); }, loadMachineMlc: loadMachineMlc, own: { calc: ownCalc, compare: ownCompare, gamma1D: gamma1D, sample: ownSample, run: ownRun, table: ownTable, stripFor: stripFor, state: OWNST }, beamItems: beamItems, setBeamModel: (id) => { ensure(); fitting = null; for (const q of st.beams) if (q === selBeam() || st.linkIso) q.beam = id; changed(); return id; }, stopMC: stopMC, jobSig: () => jobSig(), isStandIn: isStandIn };

})();
