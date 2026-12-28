/* Beamline Lab planning system, the 3D dose view (split from tps.js, which mounts it): isodose surfaces of the calculated dose
 * by marching cubes (BL.gl), translucent and coloured by the dose colour map, with the body, the structures, the beams and
 * movable slice planes. The planning system calculates one transverse slice whose phantom and strip fields do not change
 * along the couch, so this view repeats the calculated slice over a length of the couch and says so; nothing is added to the
 * dose. A prediction asks for the hottest dose before a calculation and shows how close it was.
 *
 * BL.tps3d.mount({ box, controls, predict }) -> { update(), destroy(), el }: box is the pane the view fills, controls the dock
 * group its controls go to, predict(el) places the prediction.     BL.tps3d.LEN (cm shown along the couch)     BL.tps3d.meshes(r) (tests)
 */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt;
  const LEN = 16;                                  // cm of couch the slice is repeated over
  const BODY = '#9fb0c8';                          // the body's glassy outline: a colour of the drawing, lit in the scene
  const T3 = BL.tps3d = { LEN: LEN };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // a structure mask (0 or 1 per cell) smoothed by two passes of a 3 x 3 average, so its surface follows the outline and not the cells
  function soft(mask, nx, ny) {
    let a = Float32Array.from(mask), b = new Float32Array(a.length);
    for (let pass = 0; pass < 2; pass++) {
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { let s = 0, c = 0; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const x = i + di, y = j + dj; if (x >= 0 && y >= 0 && x < nx && y < ny) { s += a[y * nx + x]; c++; } } b[j * nx + i] = s / c; }
      const t = a; a = b; b = t;
    }
    return a;
  }
  T3.soft = soft;
  // a 2D grid (x across, y down the page, cell iy * nx + ix) as a 3D grid: x to the right, y up, two samples along the couch
  function grid3(a, nx, ny, hh, w, hgt, k) {
    const v = new Float32Array(nx * ny * 2);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const s = a[(ny - 1 - j) * nx + i] * (k || 1); v[i + nx * j] = s; v[i + nx * j + nx * ny] = s; }
    return { nx: nx, ny: ny, nz: 2, x0: -w / 2 + hh / 2, y0: -hgt / 2 + hh / 2, z0: -LEN / 2, dx: hh, dy: hh, dz: LEN, v: v };
  }
  // the meshes of one result: { levels: [[level %, mesh]], ref } (pure: tests call it)
  T3.meshes = function (r, st) {
    const G = r.grid, k = BL.tps.normK(r), ref = st.rx.mode === 'none' ? (() => { let m = 0; for (let i = 0; i < r.dose.length; i++) m = Math.max(m, r.dose[i] * k); return m; })() : st.rx.dose;
    const g3 = grid3(r.dose, G.nx, G.ny, G.h, G.nx * G.h, G.ny * G.h, k), out = [];
    for (const L of st.levels) out.push([L, BL.gl.isosurface(g3, L * ref / 100)]);
    return { levels: out, ref: ref, grid: g3 };
  };

  // ---- the words of the scene's object list (pure: tests call them). Positions are in the slice's own frame, as the 2D picture
  // and the beam fields show them: x to the right and y down from the slice's top left corner, in cm; z along the couch from the middle
  const f1 = x => fmt.fix(x, 1);
  T3.posText = (p, G) => 'x ' + f1(p[0] + G.nx * G.h / 2) + ', y ' + f1(G.ny * G.h / 2 - p[1]) + ', z ' + f1(p[2]) + ' cm';
  T3.structId = (name, i, used) => { let id = 'struct-' + (String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'n' + i); if (used && used.has(id)) id += '-' + i; if (used) used.add(id); return id; };
  const KIND = { target: 'target', oar: 'organ at risk', lung: 'lung', bone: 'bone', metal: 'metal insert', body: 'body' };
  // pct: the highest dose in the structure as a percentage of the reference, or null before a calculation
  T3.structState = (s, pct) => (KIND[s.kind] || s.kind || 'structure') + ', ' + f1(s.area) + ' cm² in the slice' + (pct === null || pct === undefined || !isFinite(pct) ? '' : ', highest dose ' + fmt.fix(pct, 0) + '% of the reference');
  T3.bodyState = (name, area) => 'outline of the ' + name.toLowerCase() + ', ' + f1(area) + ' cm² in the slice';
  T3.beamState = (b, model) => 'gantry ' + fmt.fix(b.gantry, b.gantry % 1 ? 1 : 0) + '° (IEC 61217), field ' + f1(b.width) + ' cm at the isocentre, ' + fmt.fix(b.mu, 0) + ' MU' + (model ? ', ' + model : '');
  T3.shellState = (L, ref, mode) => L + '% of ' + (mode === 'none' ? 'the highest dose' : 'the prescription') + ', ' + fmt.sig(L * ref / 100, 3) + ' cGy: the surface encloses the dose at or above it';
  // how far the slice plane can go from the middle (cm, to the slider's 0.5 cm step): the length shown along the couch, or half the slice across it. The slider, the plane and the list's text all use it
  T3.planeLim = (dir, G) => (dir === 'transverse' ? LEN / 2 : dir === 'coronal' ? Math.floor(G.ny * G.h / 2 * 2) / 2 : dir === 'sagittal' ? Math.floor(G.nx * G.h / 2 * 2) / 2 : 0);
  T3.planeState = (dir, pos0, G) => { const pos = clamp(pos0, -T3.planeLim(dir, G), T3.planeLim(dir, G)); return dir === 'transverse' ? 'transverse plane, ' + f1(pos) + ' cm along the couch' : dir === 'coronal' ? 'coronal plane at y ' + f1(G.ny * G.h / 2 - pos) + ' cm, cut away in front' : dir === 'sagittal' ? 'sagittal plane at x ' + f1(pos + G.nx * G.h / 2) + ' cm, cut away on the right' : 'none'; };
  // the slice plane's colour at one cell: the CT number as grey and the dose washed over it, f the dose as a fraction of 1.1 of the reference (rgb 0 to 255)
  T3.texel = function (hu, f, lut) {
    const gv = clamp((hu + 160) / 400, 0, 1) * 200 + 20; let R = gv, Gc = gv, B = gv;
    if (lut && f > 0.02) { const q = Math.round(255 * clamp(f, 0, 1)), a = Math.min(0.85, clamp(f, 0, 1) * 1.6); R = R * (1 - a) + lut[3 * q] * a; Gc = Gc * (1 - a) + lut[3 * q + 1] * a; B = B * (1 - a) + lut[3 * q + 2] * a; }
    return [R, Gc, B];
  };

  T3.mount = function (host) {
    const U = BL.ui, S = Object.assign({ shells: null, body: true, structs: true, beams: true, plane: 'transverse', pos: 0 }, BL.store.get('tps3d', null) || {});
    let st = BL.tps.state();                       // refreshed on every update: a set-up that is loaded replaces the state object
    const save = () => BL.store.set('tps3d', { shells: S.shells, body: S.body, structs: S.structs, beams: S.beams, plane: S.plane, pos: S.pos });
    const box = h('div', { class: 'tps3d-stage', id: 'tps-3d-stage' }), bar = h('div', { class: 'tps3d-bar', id: 'tps-3d-bar', role: 'toolbar', 'aria-label': '3D view tools' });
    const ctl = h('div', { class: 'stack', id: 'tps-3d-ctl' }), foot = h('p', { class: 'small', id: 'tps-3d-foot' });
    const pred = U.predict ? U.predict({ id: 'tps-3d-predict', prompt: 'Before you calculate: what will the highest dose in the slice be, as a percentage of the prescription?', unit: '%', tolerance: 3, format: x => fmt.fix(x, 0) }) : null;
    const note = h('p', { class: 'small muted', id: 'tps-3d-note', text: 'The planning system calculates one transverse slice, and its phantom and strip fields do not change along the couch. This view repeats the calculated slice over ' + LEN + ' cm and fades it at the ends; a real field has a length, and its isodose surfaces close at the field ends.' });
    const how = h('p', { class: 'small muted', text: 'Isodose surfaces from the calculated dose by marching cubes, coloured with the dose colour map. Drag to turn, Shift-drag to move, Ctrl and the wheel or a pinch to zoom.' });
    const panel = h('div', { class: 'tps3d-host', id: 'tps-3d' }, box);
    host.box.appendChild(panel);
    for (const e of [ctl, foot, how, note]) host.controls.appendChild(e);
    if (pred && host.predict) host.predict(pred.el);
    const v = BL.gl && BL.gl.view(box, { id: 'tps-3d-view', studio: document.documentElement.dataset.desktop === 'studio', aspect: 0.58, minH: 200, maxH: 820, fill: true, radius: 40, dprMax: 2,
      camera: { target: [0, 0, 0], dist: 105, yaw: 48, pitch: 28, fov: 34, minDist: 25, maxDist: 400 }, label: 'Isodose surfaces in 3D', hint: 'Drag to turn · Ctrl and the wheel to zoom', fog: [90, 260, 0.35], vignette: 0.3 });
    const M = { v: v, el: panel, nodes: {}, labels: [], keys: {}, last: 0, pend: 0, predFor: null, fold: null };
    if (!v) box.appendChild(BL.gl ? BL.gl.note('This browser does not offer WebGL 2, so there is no 3D view; the slice is the calculation.', { id: 'tps-3d-nogl' }) : h('p', { text: '3D view not available.' }));
    else {
      // the list of the scene's objects stands in the dock, where it has room; the tools lie over the view's top edge
      const list = access(); if (list) host.controls.insertBefore(h('div', { class: 'screen' }, list), how);
      box.appendChild(bar);
      for (const b of v.tools('tps-3d', 'planning-3d.png')) bar.appendChild(b);
      if (document.documentElement.dataset.desktop === 'studio' && BL.studio?.planning)
        bar.appendChild(M.reference = BL.studio.planning(v, () => BL.tps.grid(), LEN));
      if (U.foldBar && !BL.desktop) M.fold = U.foldBar(bar, { id: 'tps-3d-bar' });
    }
    // controls: which isodose surfaces, the body, the structures, the beams and a slice plane
    // the plane's reach follows the slice (a new phantom or grid changes it), so the slider is made again when it does
    const planeLim = () => T3.planeLim(S.plane, BL.tps.grid()), planePos = () => clamp(S.pos, -planeLim(), planeLim());
    function buildCtl() {
      BL.clear(ctl); M.limKey = S.plane + '|' + planeLim();
      const lv = st.levels.slice();
      if (!Array.isArray(S.shells)) S.shells = lv.filter(l => l >= 95 && l <= 100).slice(0, 1).concat(lv.filter(l => l === 80 || l === 50 || l === 20));
      ctl.appendChild(U.seg({ id: 'tps-3d-levels', label: 'Isodose surfaces (%)', multi: true, size: 'small', items: lv.map(l => [l, String(l)]), value: S.shells.filter(l => lv.indexOf(l) >= 0), onChange: a => { S.shells = a.map(Number); save(); M.keys.dose = ''; update(true); } }));
      ctl.appendChild(U.seg({ id: 'tps-3d-plane', label: 'Slice plane', size: 'small', items: [['none', 'None'], ['transverse', 'Transverse'], ['coronal', 'Coronal'], ['sagittal', 'Sagittal']], value: S.plane, onChange: p => { S.plane = p; S.pos = 0; save(); M.keys.plane = ''; buildCtl(); update(true); } }));
      if (S.plane !== 'none') ctl.appendChild(U.slider({ id: 'tps-3d-pos', label: S.plane === 'transverse' ? 'Plane along the couch' : S.plane === 'coronal' ? 'Plane front to back' : 'Plane left to right', min: -planeLim(), max: planeLim(), step: 0.5, value: planePos(), unit: 'cm', onChange: x => { S.pos = x; save(); M.keys.plane = ''; update(true); } }));
      ctl.appendChild(U.toggle({ id: 'tps-3d-body', label: 'Body outline', value: S.body, onChange: x => { S.body = x; save(); vis(); } }));
      ctl.appendChild(U.toggle({ id: 'tps-3d-structs', label: 'Structures', value: S.structs, onChange: x => { S.structs = x; save(); vis(); } }));
      ctl.appendChild(U.toggle({ id: 'tps-3d-beams', label: 'Beams', value: S.beams, onChange: x => { S.beams = x; save(); vis(); } }));
    }
    function vis() { const N = M.nodes; if (N.body) N.body.show(S.body); for (const n of N.structs || []) n.show(S.structs); for (const n of N.beams || []) n.show(S.beams); for (const l of M.labels) l.show(l.kind === 'beam' ? S.beams : S.structs); }
    buildCtl();

    // ---- scene access: what can be picked, the list of objects in the page and the viewpoints. Nothing animates here, so Save stays a picture.
    // Picking ignores the z-fade at the ends of the repeated slice, so a click near an end can reach a part that is faint there.
    const lblClass = (id, base) => (v && (v.hovered() === id || v.selected() === id) ? 'lamp' : base);
    function maxPct(s) {
      const r = BL.tps.current();
      if (!s.mask || !M.ref || !r || !r.dose || !r.dose.length || !(r.done || r.running || r.stopped)) return null;
      const k = BL.tps.normK(r); let m = 0;
      for (let i = 0; i < s.mask.length; i++) if (s.mask[i] && r.dose[i] * k > m) m = r.dose[i] * k;
      return 100 * m / M.ref;
    }
    // the cell of the slice under a world point on the plane (or -1)
    function cellAt(p, G) {
      const nx = G.nx, ny = G.ny, hh = G.h; let ix = Math.floor((p[0] + nx * hh / 2) / hh), iy = Math.floor((ny * hh / 2 - p[1]) / hh);
      if (S.plane === 'coronal') iy = clamp(Math.floor((ny * hh / 2 - planePos()) / hh), 0, ny - 1); else if (S.plane === 'sagittal') ix = clamp(Math.floor((planePos() + nx * hh / 2) / hh), 0, nx - 1);
      return ix < 0 || iy < 0 || ix >= nx || iy >= ny ? -1 : iy * nx + ix;
    }
    function access() {
      v.objectInfo('plane', { state: () => T3.planeState(S.plane, S.pos, BL.tps.grid()) });   // planeState clamps as the plane does
      const ref = () => ({ target: v.home.target.slice(), dist: v.home.dist });
      v.presets([{ id: 'front', label: 'Front', sub: 'Along the couch, as the 2D slice', title: 'Look along the couch from the feet: the slice as the 2D picture shows it', camera: () => Object.assign(ref(), { yaw: 0, pitch: 0 }) },
        { id: 'side', label: 'Side', sub: 'Across the slice, from the right of the picture', title: 'Look along the slice from the right of the 2D picture', camera: () => Object.assign(ref(), { yaw: 90, pitch: 0 }) },
        { id: 'top', label: 'Top', sub: 'Down onto the slice from above', title: 'Look down onto the slice from above', camera: () => Object.assign(ref(), { yaw: 0, pitch: 89 }) }]);
      return v.enableObjects({ units: 'cm', format: p => T3.posText(p, BL.tps.grid()), axes: 'Positions are in centimetres in the slice’s own frame, as the 2D picture shows them: x to the right and y down from the slice’s top left corner, z along the couch from the middle of the ' + LEN + ' cm shown (the one calculated slice is repeated along it). Levels are percentages of the prescription.' });
    }

    // ---- building the scene from the planning system's state
    const ph = () => BL.tps.phantoms[st.phantom] || BL.tps.phantoms.thorax;
    const toW = (x, y, G) => [x - G.nx * G.h / 2, G.ny * G.h / 2 - y];         // slice cm (x right, y down) to view x, y
    function sceneAnatomy(G) {
      const N = M.nodes, gl3 = BL.gl;
      for (const n of [N.body].concat(N.structs || [])) if (n) n.remove();
      for (const l of M.labels.filter(l => l.kind === 'struct')) l.remove();
      M.labels = M.labels.filter(l => l.kind !== 'struct');
      N.structs = [];
      const fade = [0, LEN / 2, LEN * 0.18], used = new Set();
      for (const s of G.structs) {
        if (!s.mask) continue;
        const g3 = grid3(soft(s.mask, G.nx, G.ny), G.nx, G.ny, G.h, G.nx * G.h, G.ny * G.h, 1), mesh = gl3.isosurface(g3, 0.5);
        if (!mesh.idx.length) continue;
        // the body and the structures lie under translucent isodose shells (data): tint: false, so their hover shows in the label and the list and never in the shell's pixels
        if (s.all) { N.body = v.mesh(mesh, { color: BODY, alpha: 0.13, spec: [0.6, 60], rim: 0.55, zfade: fade, order: 0, cast: false, clip: true, pick: { id: 'body', name: 'Body outline', weak: true, tint: false } }); v.objectInfo('body', { state: () => T3.bodyState(ph().name, s.area) }); N.body.show(S.body); continue; }
        const tgt = s.kind === 'target', sid = T3.structId(s.name, G.structs.indexOf(s), used);
        const n = v.mesh(mesh, { color: s.col, alpha: tgt ? 0.6 : 0.36, spec: [0.5, 50], rim: 0.3, zfade: fade, order: tgt ? 1 : 2, cast: false, clip: true, pick: { id: sid, name: s.name, front: tgt, tint: false } });
        v.objectInfo(sid, { state: () => T3.structState(s, maxPct(s)), highlight: L => { for (const l of M.labels) if (l.sid === sid) l.set(s.name, L ? 'lamp' : l.base); } });
        n.show(S.structs); N.structs.push(n);
        // a label at the structure's centre of area
        let sx = 0, sy = 0, c = 0; for (let i = 0; i < s.mask.length; i++) if (s.mask[i]) { sx += i % G.nx; sy += Math.floor(i / G.nx); c++; }
        if (c && (tgt || s.kind === 'oar')) { const p = toW((sx / c + 0.5) * G.h, (sy / c + 0.5) * G.h, G), l = v.label(s.name, [p[0], p[1], 0], { class: lblClass(sid, tgt ? null : 'dim'), priority: tgt ? 5 : 2 }); l.kind = 'struct'; l.sid = sid; l.base = tgt ? null : 'dim'; l.show(S.structs); M.labels.push(l); }
      }
    }
    function sceneDose(r) {
      const N = M.nodes;
      for (const n of N.shells || []) n.remove();
      N.shells = [];
      if (!r) return;
      const mm = T3.meshes(r, Object.assign({}, st, { levels: st.levels.filter(l => S.shells.indexOf(l) >= 0) }));
      const all = st.levels.slice().sort((a, b) => a - b), fade = [0, LEN / 2, LEN * 0.18];
      for (const [L, mesh] of mm.levels) {
        if (!mesh.idx.length) continue;
        const rank = all.indexOf(L) / Math.max(1, all.length - 1), hot = L > 100 && st.rx.mode !== 'none';
        v.objectInfo('iso-' + L, { state: () => T3.shellState(L, M.ref || 1, st.rx.mode) });
        N.shells.push(v.mesh(mesh, { color: BL.ui.isoColor(L, 100), emit: BL.ui.isoColor(L, 100), emitK: 0.2, alpha: hot ? 0.8 : 0.24 + 0.5 * rank * rank, spec: [0.55, 60], rim: 0.45, zfade: fade, order: 10 + L, cast: false, clip: true, data: true, pick: { id: 'iso-' + L, name: L + '% isodose surface' } }));
      }
      M.ref = mm.ref;
    }
    function sceneBeams() {
      const N = M.nodes, gl3 = BL.gl, G = BL.tps.grid();
      for (const n of N.beams || []) n.remove();
      for (const l of M.labels.filter(l => l.kind === 'beam')) l.remove();
      M.labels = M.labels.filter(l => l.kind !== 'beam');
      N.beams = [];
      st.beams.forEach((b, i) => {
        const m = BL.beams && BL.beams.get(b.beam), sad = (m && m.sad) || 100, g = b.gantry * Math.PI / 180, ux = -Math.sin(g), uy = Math.cos(g), vx = uy, vy = -ux, sx = b.iso[0] - sad * ux, sy = b.iso[1] - sad * uy;
        const P = (t, l) => toW(sx + ux * t + vx * l * t / sad, sy + uy * t + vy * l * t / sad, G), lo = b.offset - b.width / 2, hi = b.offset + b.width / 2;
        const bg = BL.tps.beamGeom ? BL.tps.beamGeom(b, G) : null, t0 = Math.max(sad - 45, bg && isFinite(bg.ssd) ? bg.ssd - 12 : sad - 45);
        const poly = [P(t0, lo), P(t0, hi), P(sad + 30, hi), P(sad + 30, lo)];
        const geom = gl3.geo.extrude(poly, LEN * 0.96, { caps: false }), sel = i === st.sel;
        // the glow is light added over whatever lies behind it, data included, so its highlight would land on the isodose surfaces and the plane: tint: false, and the beam's label shows the hover or the selection instead
        const bid = 'beam-' + (i + 1), btext = (i + 1) + ': ' + fmt.fix(b.gantry, b.gantry % 1 ? 1 : 0) + '°', bbase = sel ? 'lamp' : null;
        const n = v.mesh(geom, { mode: 'glow', color: '--lamp', alpha: sel ? 0.24 : 0.1, zfade: [0, LEN / 2, LEN * 0.25], clip: true, pick: { id: bid, name: 'Beam ' + (i + 1), weak: true, tint: false } });
        v.objectInfo(bid, { highlight: L => { for (const l of M.labels) if (l.bid === bid) l.set(btext, L ? 'lamp' : l.base); }, position: () => { const bb = (st.beams[i] || b), q = toW(bb.iso[0], bb.iso[1], BL.tps.grid()); return [q[0], q[1], 0]; }, state: () => { const bb = st.beams[i] || b, mm = BL.beams && BL.beams.get(bb.beam); return T3.beamState(bb, mm && mm.name); } });
        n.show(S.beams); N.beams.push(n);
        const e = P(sad - 30, b.offset), l = v.label(btext, [e[0], e[1], LEN / 2 * 0.7], { class: lblClass(bid, bbase), priority: sel ? 4 : 3 });
        l.kind = 'beam'; l.bid = bid; l.base = bbase; l.show(S.beams); M.labels.push(l);
      });
    }
    // the slice plane: the CT number and the dose wash, as the 2D picture shows them. The texture is an ImageData, not a canvas: a canvas keeps
    // colour premultiplied, which moved the texels of a low alpha by up to 16 levels. Every texel, the cut-out ones too, holds its exact colour;
    // alpha is the outline's smoothed edge, and a data texture is drawn only where it is at least a half (whole texels, never a blend)
    function planeCanvas(G, r) {
      const dir = S.plane, nx = G.nx, ny = G.ny;
      const W = dir === 'transverse' ? nx : dir === 'coronal' ? nx : ny, Hh = dir === 'transverse' ? ny : 2;
      const im = new ImageData(W, Hh), d = im.data, lut = BL.ui.colormap('dose').lut, k = r ? BL.tps.normK(r) : 0, ref = M.ref || 1;
      const at = (ix, iy) => iy * nx + ix;
      const fixX = clamp(Math.floor((planePos() + nx * G.h / 2) / G.h), 0, nx - 1), fixY = clamp(Math.floor((ny * G.h / 2 - planePos()) / G.h), 0, ny - 1);
      if (!G._soft) G._soft = soft(G.body, nx, ny);                     // the outline's edge, smoothed, so the cut face has no saw-tooth
      for (let jj = 0; jj < Hh; jj++) for (let ii = 0; ii < W; ii++) {
        const cell = dir === 'transverse' ? at(ii, jj) : dir === 'coronal' ? at(ii, fixY) : at(fixX, ny - 1 - ii), o = 4 * (jj * W + ii), edge = clamp((G._soft[cell] - 0.3) / 0.4, 0, 1);
        const hu = G.body[cell] ? G.hu[cell] : 0;                       // just outside the outline: the edge's grey
        const c3 = T3.texel(hu, r ? r.dose[cell] * k / (1.1 * ref) : 0, r ? lut : null);
        d[o] = c3[0]; d[o + 1] = c3[1]; d[o + 2] = c3[2]; d[o + 3] = Math.round(255 * edge);     // outside the outline the colour is the edge's grey (alpha 0), so the filter has no dark fringe
      }
      return im;
    }
    function scenePlane(r) {
      const N = M.nodes, gl3 = BL.gl, G = BL.tps.grid(), m4 = gl3.m4;
      if (N.plane) { N.plane.remove(); N.plane = null; }
      if (S.plane === 'none') { v.setClip(null); return; }
      const w = G.nx * G.h, hh = G.ny * G.h, tex = planeCanvas(G, r);
      let geom, M4, pl;
      // a plane mesh lies in x-z facing +y, its texture u along x and v along z; everything in front of the plane is cut away
      if (S.plane === 'transverse') { const z = planePos(); geom = gl3.geo.plane(w, hh, 1, 1); M4 = m4.chain(m4.T(0, 0, z), m4.RX(Math.PI / 2)); pl = [0, 0, 1, -z - 0.01]; }
      else if (S.plane === 'coronal') { const y = planePos(); geom = gl3.geo.plane(w, LEN, 1, 1); M4 = m4.T(0, y, 0); pl = [0, 1, 0, -y - 0.01]; }
      else { const x = planePos(); geom = gl3.geo.plane(hh, LEN, 1, 1); M4 = m4.chain(m4.T(x, 0, 0), m4.RZ(Math.PI / 2)); pl = [1, 0, 0, -x - 0.01]; }
      // picked only where the texture is not clear (the corners outside the body outline are cut out)
      const keep = p => { const c = cellAt(p, G); return c >= 0 && G._soft && G._soft[c] > 0.5; };
      N.plane = v.mesh(geom, { mode: 'tex', texture: tex, transform: M4, cull: false, cast: false, data: true, pick: { id: 'plane', name: 'Slice plane', keep: keep } });
      v.setClip(pl);
    }
    // ---- update: called by the planning system after anything changes; cheap when nothing that matters has
    function update(force) {
      st = BL.tps.state();
      if (M.reference) M.reference.refreshGeometry();
      if (!v) { reveal(); return; }
      const now = performance.now(), r = BL.tps.current(), ok = r && r.dose && r.dose.length && (r.done || r.running || r.stopped);
      if (!force && r && r.running && now - M.last < 350) { clearTimeout(M.pend); M.pend = setTimeout(() => update(true), 360); return; }
      M.last = now;
      const G = BL.tps.grid(), kA = G, kD = ok ? [r.id, r.ver, BL.tps.normK(r), st.rx.mode, st.rx.dose, st.levels.join(','), S.shells.join(',')].join('|') : 'none', kB = JSON.stringify([st.beams, st.sel]), kP = [kD, S.plane, planePos(), st.phantom].join('|');
      if (M.limKey !== S.plane + '|' + planeLim()) buildCtl();
      if (M.keys.anat !== kA) { M.keys.anat = kA; sceneAnatomy(G); M.keys.cam = M.keys.cam || (v.setHome({ dist: Math.max(60, 1.45 * Math.max(G.nx, G.ny) * G.h) }), v.reset(false), 'set'); }
      if (M.keys.dose !== kD) { M.keys.dose = kD; sceneDose(ok ? r : null); }
      if (M.keys.beams !== kB) { M.keys.beams = kB; sceneBeams(); }
      if (M.keys.plane !== kP) { M.keys.plane = kP; scenePlane(ok ? r : null); }
      vis();
      foot.textContent = ok ? 'Calculation ' + r.label + '. Surfaces at ' + S.shells.slice().sort((a, b) => b - a).join(', ') + '% of ' + (st.rx.mode === 'none' ? 'the maximum' : 'the prescription (' + fmt.sig(st.rx.dose, 4) + ' cGy)') + '. The slice is repeated over ' + LEN + ' cm along the couch.' : 'No dose calculated yet. The phantom and the beams are shown; the slice is repeated over ' + LEN + ' cm along the couch.';
      v.setLabel('3D view of ' + ph().name + (ok ? ' with isodose surfaces at ' + S.shells.join(', ') + ' %' : ' with no dose yet') + ' and ' + st.beams.length + (st.beams.length === 1 ? ' beam.' : ' beams.'));
      reveal();
    }
    // the prediction: revealed with the first finished calculation after a number is locked in (or typed)
    function reveal() {
      if (!pred) return;
      const r = BL.tps.current();
      if (!r || !r.done || r.running || st.rx.mode === 'none') return;
      if (M.predFor === r.id) return;
      const typed = BL.$('tps-3d-predict-input'), has = pred.state() === 'locked' || (pred.state() === 'open' && typed && String(typed.value).trim() !== '');
      if (!has) { M.predFor = r.id; return; }
      M.predFor = r.id;
      let mx = 0; const k = BL.tps.normK(r); for (let i = 0; i < r.dose.length; i++) mx = Math.max(mx, r.dose[i] * k);
      pred.reveal(100 * mx / st.rx.dose);
    }
    // a new calculation after a reveal asks again
    M.update = update;
    T3.active = M;                                   // the view in use (tests read its plane and levels)
    M.destroy = function () { clearTimeout(M.pend); if (M.fold) M.fold.off(); if (T3.active === M) T3.active = null; if (v) v.destroy(); };
    M.predict = pred;
    BL.addStyle('tps3d', '.tps3d-host,.tps3d-stage{position:relative;width:100%;height:100%;min-width:0}.tps3d-bar{position:absolute;z-index:2;top:0;left:0;right:0;display:flex;align-items:center;gap:var(--sp-1);padding:var(--sp-1) var(--sp-2)}.tps3d-bar .btn{background:var(--screen-2)}');
    update(true);
    return M;
  };
})();
