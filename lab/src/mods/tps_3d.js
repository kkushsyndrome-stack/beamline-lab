/* Beamline Lab planning system, the 3D dose view (split from tps.js, which mounts it): isodose surfaces of the calculated dose
 * by marching cubes (BL.gl), translucent and coloured by the dose colour map, with the body, the structures, the beams and
 * movable slice planes. The planning system calculates one transverse slice whose phantom and strip fields do not change
 * along the couch, so this view repeats the calculated slice over a length of the couch and says so; nothing is added to the
 * dose. A prediction asks for the hottest dose before a calculation and shows how close it was.
 *
 * BL.tps3d.mount(wb) -> { update(), destroy(), el }     BL.tps3d.LEN (cm shown along the couch)     BL.tps3d.meshes(r) (tests)
 */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt;
  const LEN = 16;                                  // cm of couch the slice is repeated over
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

  T3.mount = function (wb) {
    const U = BL.ui, S = Object.assign({ shells: null, body: true, structs: true, beams: true, plane: 'transverse', pos: 0 }, BL.store.get('tps3d', null) || {});
    let st = BL.tps.state();                       // refreshed on every update: a set-up that is loaded replaces the state object
    const save = () => BL.store.set('tps3d', { shells: S.shells, body: S.body, structs: S.structs, beams: S.beams, plane: S.plane, pos: S.pos });
    const box = h('div', { class: 'tps3d-stage screen', id: 'tps-3d-stage' }), bar = h('div', { class: 'wb-toolbar tps3d-bar', role: 'toolbar', 'aria-label': '3D view tools' });
    const foot = h('div', { class: 'wb-stage-foot', id: 'tps-3d-foot' });
    const ctl = h('div', { class: 'tps3d-ctl', id: 'tps-3d-ctl' });
    const pred = U.predict ? U.predict({ id: 'tps-3d-predict', prompt: 'Before you calculate: what will the highest dose in the slice be, as a percentage of the prescription?', unit: '%', tolerance: 3, format: x => fmt.fix(x, 0), label: 'Predict the hot spot' }) : null;
    const note = h('p', { class: 'small dim', id: 'tps-3d-note', text: 'The planning system calculates one transverse slice, and its phantom and strip fields do not change along the couch. This view repeats the calculated slice over ' + LEN + ' cm and fades it at the ends; a real field has a length, and its isodose surfaces close at the field ends.' });
    const panel = U.panel('3D dose view', [pred ? pred.el : null, h('div', { class: 'tps3d-wrap' }, box, ctl), note], { id: 'tps-3d', span: 'all', help: 'Isodose surfaces from the calculated dose by marching cubes, coloured with the dose colour map. Drag to turn, Shift-drag to move, Ctrl and the wheel or a pinch to zoom.' });
    const first = wb.panels.firstChild; wb.panels.insertBefore(panel, first || null);
    box.appendChild(bar);
    const v = BL.gl && BL.gl.view(box, { id: 'tps-3d-view', aspect: 0.58, minH: 280, maxH: 540, radius: 40, dprMax: 2,
      camera: { target: [0, 0, 0], dist: 105, yaw: 48, pitch: 28, fov: 34, minDist: 25, maxDist: 400 }, label: 'Isodose surfaces in 3D', fog: [90, 260, 0.35], vignette: 0.3 });
    box.appendChild(foot);
    const M = { v: v, el: panel, nodes: {}, labels: [], keys: {}, last: 0, pend: 0, predFor: null };
    if (!v) { box.insertBefore(BL.gl ? BL.gl.note('This browser does not offer WebGL 2, so there is no 3D view; the slice above is the calculation.', { id: 'tps-3d-nogl' }) : h('p', { text: '3D view not available.' }), foot); bar.hidden = true; }
    else for (const b of v.tools('tps-3d', 'planning-3d.png')) bar.appendChild(b);
    // controls: which isodose surfaces, the body, the structures, the beams and a slice plane
    function buildCtl() {
      BL.clear(ctl);
      const lv = st.levels.slice();
      if (!Array.isArray(S.shells)) S.shells = lv.filter(l => l >= 95 && l <= 100).slice(0, 1).concat(lv.filter(l => l === 80 || l === 50 || l === 20));
      ctl.appendChild(U.seg({ id: 'tps-3d-levels', label: 'Isodose surfaces (%)', multi: true, size: 'small', items: lv.map(l => [l, String(l)]), value: S.shells.filter(l => lv.indexOf(l) >= 0), onChange: a => { S.shells = a.map(Number); save(); M.keys.dose = ''; update(true); } }));
      ctl.appendChild(U.seg({ id: 'tps-3d-plane', label: 'Slice plane', size: 'small', items: [['none', 'None'], ['transverse', 'Transverse'], ['coronal', 'Coronal'], ['sagittal', 'Sagittal']], value: S.plane, onChange: p => { S.plane = p; S.pos = 0; save(); M.keys.plane = ''; buildCtl(); update(true); } }));
      if (S.plane !== 'none') ctl.appendChild(U.slider({ id: 'tps-3d-pos', label: S.plane === 'transverse' ? 'Plane along the couch' : S.plane === 'coronal' ? 'Plane front to back' : 'Plane left to right', min: -LEN / 2 * (S.plane === 'transverse') - (S.plane !== 'transverse') * 20, max: LEN / 2 * (S.plane === 'transverse') + (S.plane !== 'transverse') * 20, step: 0.5, value: S.pos, unit: 'cm', onChange: x => { S.pos = x; save(); M.keys.plane = ''; update(true); } }));
      ctl.appendChild(U.toggle({ id: 'tps-3d-body', label: 'Body outline', value: S.body, onChange: x => { S.body = x; save(); vis(); } }));
      ctl.appendChild(U.toggle({ id: 'tps-3d-structs', label: 'Structures', value: S.structs, onChange: x => { S.structs = x; save(); vis(); } }));
      ctl.appendChild(U.toggle({ id: 'tps-3d-beams', label: 'Beams', value: S.beams, onChange: x => { S.beams = x; save(); vis(); } }));
    }
    function vis() { const N = M.nodes; if (N.body) N.body.show(S.body); for (const n of N.structs || []) n.show(S.structs); for (const n of N.beams || []) n.show(S.beams); for (const l of M.labels) l.show(l.kind === 'beam' ? S.beams : S.structs); }
    buildCtl();

    // ---- building the scene from the planning system's state
    const ph = () => BL.tps.phantoms[st.phantom] || BL.tps.phantoms.thorax;
    const toW = (x, y, G) => [x - G.nx * G.h / 2, G.ny * G.h / 2 - y];         // slice cm (x right, y down) to view x, y
    function sceneAnatomy(G) {
      const N = M.nodes, gl3 = BL.gl;
      for (const n of [N.body].concat(N.structs || [])) if (n) n.remove();
      for (const l of M.labels.filter(l => l.kind === 'struct')) l.remove();
      M.labels = M.labels.filter(l => l.kind !== 'struct');
      N.structs = [];
      const fade = [0, LEN / 2, LEN * 0.18];
      for (const s of G.structs) {
        if (!s.mask) continue;
        const g3 = grid3(soft(s.mask, G.nx, G.ny), G.nx, G.ny, G.h, G.nx * G.h, G.ny * G.h, 1), mesh = gl3.isosurface(g3, 0.5);
        if (!mesh.idx.length) continue;
        if (s.all) { N.body = v.mesh(mesh, { color: '#9fb0c8', alpha: 0.13, spec: [0.6, 60], rim: 0.55, zfade: fade, order: 0, cast: false, clip: true }); N.body.show(S.body); continue; }
        const tgt = s.kind === 'target', n = v.mesh(mesh, { color: s.col, alpha: tgt ? 0.6 : 0.36, spec: [0.5, 50], rim: 0.3, zfade: fade, order: tgt ? 1 : 2, cast: false, clip: true });
        n.show(S.structs); N.structs.push(n);
        // a label at the structure's centre of area
        let sx = 0, sy = 0, c = 0; for (let i = 0; i < s.mask.length; i++) if (s.mask[i]) { sx += i % G.nx; sy += Math.floor(i / G.nx); c++; }
        if (c && (tgt || s.kind === 'oar')) { const p = toW((sx / c + 0.5) * G.h, (sy / c + 0.5) * G.h, G), l = v.label(s.name, [p[0], p[1], 0], { class: tgt ? null : 'dim', priority: tgt ? 5 : 2 }); l.kind = 'struct'; l.show(S.structs); M.labels.push(l); }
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
        N.shells.push(v.mesh(mesh, { color: BL.ui.isoColor(L, 100), emit: BL.ui.isoColor(L, 100), emitK: 0.2, alpha: hot ? 0.8 : 0.24 + 0.5 * rank * rank, spec: [0.55, 60], rim: 0.45, zfade: fade, order: 10 + L, cast: false, clip: true, data: true }));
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
        const n = v.mesh(geom, { mode: 'glow', color: sel ? '--lamp' : '#9fb0cc', alpha: sel ? 0.24 : 0.14, zfade: [0, LEN / 2, LEN * 0.25], clip: true });
        n.show(S.beams); N.beams.push(n);
        const e = P(sad - 30, b.offset), l = v.label((i + 1) + ': ' + fmt.fix(b.gantry, b.gantry % 1 ? 1 : 0) + '°', [e[0], e[1], LEN / 2 * 0.7], { class: sel ? 'lamp' : null, priority: sel ? 4 : 3 });
        l.kind = 'beam'; l.show(S.beams); M.labels.push(l);
      });
    }
    // the slice plane: the CT number and the dose wash, as the 2D picture shows them
    function planeCanvas(G, r) {
      const c = document.createElement('canvas'), dir = S.plane, nx = G.nx, ny = G.ny;
      const W = dir === 'transverse' ? nx : dir === 'coronal' ? nx : ny, Hh = dir === 'transverse' ? ny : 2;
      c.width = W; c.height = Hh;
      const x = c.getContext('2d'), im = x.createImageData(W, Hh), d = im.data, lut = BL.ui.colormap('dose').lut, k = r ? BL.tps.normK(r) : 0, ref = M.ref || 1;
      const at = (ix, iy) => iy * nx + ix;
      const fixX = clamp(Math.floor((S.pos + nx * G.h / 2) / G.h), 0, nx - 1), fixY = clamp(Math.floor((ny * G.h / 2 - S.pos) / G.h), 0, ny - 1);
      if (!G._soft) G._soft = soft(G.body, nx, ny);                     // the outline's edge, smoothed, so the cut face has no saw-tooth
      for (let jj = 0; jj < Hh; jj++) for (let ii = 0; ii < W; ii++) {
        const cell = dir === 'transverse' ? at(ii, jj) : dir === 'coronal' ? at(ii, fixY) : at(fixX, ny - 1 - ii), o = 4 * (jj * W + ii), edge = clamp((G._soft[cell] - 0.3) / 0.4, 0, 1);
        if (edge <= 0) { d[o + 3] = 0; continue; }
        const hu = G.body[cell] ? G.hu[cell] : 0, gv = clamp((hu + 160) / 400, 0, 1) * 200 + 20;   // just outside the outline: the edge's grey
        let R = gv, Gc = gv, B = gv;
        if (r) { const f = clamp(r.dose[cell] * k / (1.1 * ref), 0, 1); if (f > 0.02) { const q = Math.round(255 * f), a = Math.min(0.85, f * 1.6); R = R * (1 - a) + lut[3 * q] * a; Gc = Gc * (1 - a) + lut[3 * q + 1] * a; B = B * (1 - a) + lut[3 * q + 2] * a; } }
        d[o] = R; d[o + 1] = Gc; d[o + 2] = B; d[o + 3] = Math.round(240 * edge);
      }
      x.putImageData(im, 0, 0);
      return c;
    }
    function scenePlane(r) {
      const N = M.nodes, gl3 = BL.gl, G = BL.tps.grid(), m4 = gl3.m4;
      if (N.plane) { N.plane.remove(); N.plane = null; }
      if (S.plane === 'none') { v.setClip(null); return; }
      const w = G.nx * G.h, hh = G.ny * G.h, tex = planeCanvas(G, r);
      let geom, M4, pl;
      // a plane mesh lies in x-z facing +y, its texture u along x and v along z; everything in front of the plane is cut away
      if (S.plane === 'transverse') { const z = clamp(S.pos, -LEN / 2, LEN / 2); geom = gl3.geo.plane(w, hh, 1, 1); M4 = m4.chain(m4.T(0, 0, z), m4.RX(Math.PI / 2)); pl = [0, 0, 1, -z - 0.01]; }
      else if (S.plane === 'coronal') { const y = clamp(S.pos, -hh / 2, hh / 2); geom = gl3.geo.plane(w, LEN, 1, 1); M4 = m4.T(0, y, 0); pl = [0, 1, 0, -y - 0.01]; }
      else { const x = clamp(S.pos, -w / 2, w / 2); geom = gl3.geo.plane(hh, LEN, 1, 1); M4 = m4.chain(m4.T(x, 0, 0), m4.RZ(Math.PI / 2)); pl = [1, 0, 0, -x - 0.01]; }
      N.plane = v.mesh(geom, { mode: 'tex', texture: tex, transform: M4, cull: false, cast: false, data: true });
      v.setClip(pl);
    }
    // ---- update: called by the planning system after anything changes; cheap when nothing that matters has
    function update(force) {
      st = BL.tps.state();
      if (!v) { reveal(); return; }
      const now = performance.now(), r = BL.tps.current(), ok = r && r.dose && r.dose.length && (r.done || r.running || r.stopped);
      if (!force && r && r.running && now - M.last < 350) { clearTimeout(M.pend); M.pend = setTimeout(() => update(true), 360); return; }
      M.last = now;
      const G = BL.tps.grid(), kA = G, kD = ok ? [r.id, r.ver, BL.tps.normK(r), st.rx.mode, st.rx.dose, st.levels.join(','), S.shells.join(',')].join('|') : 'none', kB = JSON.stringify([st.beams, st.sel]), kP = [kD, S.plane, S.pos, st.phantom].join('|');
      if (M.keys.anat !== kA) { M.keys.anat = kA; sceneAnatomy(G); M.keys.cam = M.keys.cam || (v.setHome({ dist: Math.max(60, 1.45 * Math.max(G.nx, G.ny) * G.h) }), v.reset(false), 'set'); }
      if (M.keys.dose !== kD) { M.keys.dose = kD; sceneDose(ok ? r : null); }
      if (M.keys.beams !== kB) { M.keys.beams = kB; sceneBeams(); }
      if (M.keys.plane !== kP) { M.keys.plane = kP; scenePlane(ok ? r : null); }
      vis();
      foot.textContent = ok ? 'Calculation ' + r.label + '. Surfaces at ' + S.shells.slice().sort((a, b) => b - a).join(', ') + '% of ' + (st.rx.mode === 'none' ? 'the maximum' : 'the prescription (' + fmt.sig(st.rx.dose, 4) + ' cGy)') + '. The slice is repeated over ' + LEN + ' cm along the couch.' : 'No dose yet: press Calculate. The phantom and the beams are shown; the slice is repeated over ' + LEN + ' cm along the couch.';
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
    M.destroy = function () { clearTimeout(M.pend); if (v) v.destroy(); };
    M.predict = pred;
    BL.addStyle('tps3d', '.tps3d-wrap{display:flex;flex-direction:column;gap:14px}.tps3d-stage{position:relative;min-width:0}.tps3d-bar{min-height:44px}.tps3d-ctl{display:flex;flex-wrap:wrap;gap:12px 24px;align-items:flex-end;min-width:0}.tps3d-ctl>.ui-field{min-width:0;max-width:100%}.tps3d-ctl>.ui-slider{flex:1 1 220px}.tps3d-ctl .ui-togglef{flex:0 0 auto}');
    update(true);
    return M;
  };
})();
