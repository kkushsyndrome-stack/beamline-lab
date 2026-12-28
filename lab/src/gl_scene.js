/* Beamline Lab 3D kit, scene access and clips (extends BL.gl and its views; loaded right after gl.js). Read DESIGN_3D.md, section 5b.
 *
 *   Picking          a node made with pick: { id, name, weak, front, tint, keep(point) } in its material is an object of the scene. The pointer's ray
 *                    is tested on the CPU against the triangles of each pickable mesh (and, for lines, against the segments in
 *                    screen space); hover lifts the object with a warm rim and a lift of its light, a click selects it. A drag
 *                    that moves the camera is not a click. Colour-mapped data (data: true) is listed and picked, never tinted.
 *   Viewpoints       view.presets(['front', 'side', 'top', { id, label, camera }]) puts real buttons in view.tools().
 *   Object list      view.enableObjects({ ... }) adds a collapsed <details> after the view: name, position, state of each object;
 *                    focus or hover on an entry lifts the object in 3D, a press selects it. view.updateObjects() after a change.
 *   Clips            view.clipSource({ seconds, fps, file, start, isDone }) and view.recordClip(opts): the view's own pictures,
 *                    with their labels, recorded with MediaRecorder from a 2D canvas and saved through BL.save.
 * The pure maths (rayTri, rayAABB, screenRay, projectVP, pickHits, pickChoose, pickMime, viewAngles) is on BL.gl for the tests.
 * Without WebGL 2 there is no view, so none of this appears and nothing throws.
 */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, G = BL.gl;
  if (!G || !G.view) return;
  const v3 = G.v3, m4 = G.m4;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const D2R = Math.PI / 180;
  const reduced = () => !!(BL.ui && BL.ui.reduced && BL.ui.reduced());

  // ================================================================ pure maths
  // Moller and Trumbore, both faces: the distance along d to the triangle (a, b, c), or -1
  G.rayTri = function (o, d, a, b, c) {
    const e1x = b[0] - a[0], e1y = b[1] - a[1], e1z = b[2] - a[2], e2x = c[0] - a[0], e2y = c[1] - a[1], e2z = c[2] - a[2];
    const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x, det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-14) return -1;
    const inv = 1 / det, tx = o[0] - a[0], ty = o[1] - a[1], tz = o[2] - a[2], u = (tx * px + ty * py + tz * pz) * inv;
    if (u < 0 || u > 1) return -1;
    const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = (d[0] * qx + d[1] * qy + d[2] * qz) * inv;
    if (v < 0 || u + v > 1) return -1;
    const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
    return t > 1e-9 ? t : -1;
  };
  // the ray against a box: [t in, t out] or null (the kit's rayBox, with a name that says what it is)
  G.rayAABB = (o, d, lo, hi) => G.rayBox(o, d, lo, hi);
  // a world point in CSS pixels for a view-projection matrix and a canvas of w by h: [x, y, depth, in front of the camera]
  G.projectVP = function (vp, p, w, hh) {
    const q = m4.clip(vp, p);
    if (q[3] <= 1e-6) return [0, 0, 0, false];
    return [(q[0] / q[3] * 0.5 + 0.5) * w, (1 - (q[1] / q[3] * 0.5 + 0.5)) * hh, q[3], true];
  };
  // the ray through the pixel (x, y) of a w by h view, from the inverse of the view-projection matrix: { o on the near plane, d unit }
  G.screenRay = function (ivp, x, y, w, hh) {
    const nx = 2 * x / w - 1, ny = 1 - 2 * y / hh, a = m4.apply(ivp, [nx, ny, -1]), b = m4.apply(ivp, [nx, ny, 1]);
    return { o: a, d: v3.norm(v3.sub(b, a)) };
  };
  // the orbit camera's yaw and pitch (degrees) for a camera on the side of d (from the target towards the eye)
  G.viewAngles = function (d) { const u = v3.norm(d); return { yaw: Math.atan2(u[0], u[2]) / D2R, pitch: Math.asin(clamp(u[1], -1, 1)) / D2R }; };
  // the recording type: the first of the browser's choices that isTypeSupported(type) accepts, or null
  const MIMES = [['video/webm;codecs=vp9', 'webm'], ['video/webm;codecs=vp8', 'webm'], ['video/webm', 'webm'], ['video/mp4;codecs=avc1', 'mp4'], ['video/mp4', 'mp4']];
  G.pickMime = function (isSupported) {
    for (const m of MIMES) { let ok = false; try { ok = !!isSupported(m[0]); } catch (e) { ok = false; } if (ok) return { mime: m[0], ext: m[1] }; }
    return null;
  };
  G.canRecord = function () {
    try { return typeof MediaRecorder !== 'undefined' && !!(window.HTMLCanvasElement && HTMLCanvasElement.prototype.captureStream) && !!G.pickMime(t => MediaRecorder.isTypeSupported(t)); } catch (e) { return false; }
  };

  // a mesh node's CPU copy: its inverse matrix and the box of its geometry (cached while the matrix and the data stay the same)
  function meshCache(n) {
    let c = n._pk;
    if (c && c.M === n.M && c.d === n.data) return c;
    const inv = m4.inv(n.M), pos = n.data && n.data.pos;
    if (!inv || !pos || !n.data.idx) return (n._pk = { M: n.M, d: n.data, bad: true });
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < pos.length; i += 3) for (let a = 0; a < 3; a++) { const x = pos[i + a]; if (x < lo[a]) lo[a] = x; if (x > hi[a]) hi[a] = x; }
    for (let a = 0; a < 3; a++) { lo[a] -= 1e-4; hi[a] += 1e-4; }
    return (n._pk = { M: n.M, d: n.data, inv: inv, lo: lo, hi: hi });
  }
  // the box of a node in the world: { lo, hi } or null (meshes, lines and points; instances are not measured)
  G.nodeBounds = function (n) {
    const d = n.data; let lo, hi;
    if (!d) return null;
    if (d.pos && d.pos.length) {
      const c = meshCache(n); if (c.bad) return null; lo = c.lo; hi = c.hi;
    } else if (d.buf && d.n) {
      const st = n.kind === 'lines' ? 15 : 8; lo = [Infinity, Infinity, Infinity]; hi = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < d.n; i++) for (let k = 0; k < (n.kind === 'lines' ? 2 : 1); k++) for (let a = 0; a < 3; a++) { const x = d.buf[i * st + 3 * k + a]; if (x < lo[a]) lo[a] = x; if (x > hi[a]) hi[a] = x; }
    } else return null;
    const wl = [Infinity, Infinity, Infinity], wh = [-Infinity, -Infinity, -Infinity];
    for (let k = 0; k < 8; k++) {
      const q = m4.apply(n.M, [k & 1 ? hi[0] : lo[0], k & 2 ? hi[1] : lo[1], k & 4 ? hi[2] : lo[2]]);
      for (let a = 0; a < 3; a++) { if (q[a] < wl[a]) wl[a] = q[a]; if (q[a] > wh[a]) wh[a] = q[a]; }
    }
    return { lo: wl, hi: wh };
  };
  // keep(t): false for a hit that is not drawn (cut away by a clip plane); the nearest kept hit counts
  function meshHit(n, o, d, keep) {
    if (n.inst) return -1;
    const c = meshCache(n); if (c.bad) return -1;
    const lo = m4.apply(c.inv, o), ld = m4.dir(c.inv, d);
    if (!G.rayBox(lo, ld, c.lo, c.hi)) return -1;
    const pos = n.data.pos, idx = n.data.idx; let best = -1;
    const A = [0, 0, 0], B = [0, 0, 0], C = [0, 0, 0];
    for (let i = 0; i + 2 < idx.length; i += 3) {
      const a = 3 * idx[i], b = 3 * idx[i + 1], k = 3 * idx[i + 2];
      A[0] = pos[a]; A[1] = pos[a + 1]; A[2] = pos[a + 2]; B[0] = pos[b]; B[1] = pos[b + 1]; B[2] = pos[b + 2]; C[0] = pos[k]; C[1] = pos[k + 1]; C[2] = pos[k + 2];
      const t = G.rayTri(lo, ld, A, B, C);
      if (t >= 0 && (best < 0 || t < best) && (!keep || keep(t))) best = t;
    }
    return best;
  }
  // the packed segments of a lines node against the pointer (screen space, tol pixels); the distance along the ray of the nearest, or -1
  function lineHit(n, o, d, ctx) {
    const b = n.data && n.data.buf, N = n.data && n.data.n; if (!b || !N) return -1;
    const px = ctx.px[0], py = ctx.px[1], tol = ctx.tol || 7, timed = n.mat.timed, time = n.mat.time || 0; let best = -1;
    for (let i = 0; i < N; i++) {
      const k = i * 15; if (timed && b[k + 10] > time) continue;
      const A = m4.apply(n.M, [b[k], b[k + 1], b[k + 2]]), B = m4.apply(n.M, [b[k + 3], b[k + 4], b[k + 5]]), pa = ctx.project(A), pb = ctx.project(B);
      if (!pa[3] || !pb[3]) continue;
      const dx = pb[0] - pa[0], dy = pb[1] - pa[1], L2 = dx * dx + dy * dy;
      let u = L2 > 1e-9 ? ((px - pa[0]) * dx + (py - pa[1]) * dy) / L2 : 0; u = clamp(u, 0, 1);
      if (Math.hypot(pa[0] + u * dx - px, pa[1] + u * dy - py) > tol + 0.5 * (b[k + 14] || 1)) continue;
      const t = (A[0] + u * (B[0] - A[0]) - o[0]) * d[0] + (A[1] + u * (B[1] - A[1]) - o[1]) * d[1] + (A[2] + u * (B[2] - A[2]) - o[2]) * d[2];
      if (t > 0 && (best < 0 || t < best)) best = t;
    }
    return best;
  }
  // every pickable node the ray meets, nearest first: [{ node, id, t }]. nodes: the view's nodes (or stand-ins with kind, data, M, visible,
  // mat.pick); ctx: { px: [x, y], tol, project(p) } for lines, clip: [a, b, c, d] the view's clip plane (a mesh with clip: true is
  // not hit where a x + b y + c z + d > 0, the side the plane cuts away). Z-fades and texture cut-outs are not looked at.
  G.pickHits = function (nodes, o, d, ctx) {
    const hits = [], cp = ctx && ctx.clip;
    const kept = t => cp[0] * (o[0] + t * d[0]) + cp[1] * (o[1] + t * d[1]) + cp[2] * (o[2] + t * d[2]) + cp[3] <= 0;
    for (const n of nodes) {
      const pk = n.mat && n.mat.pick; if (!pk || !pk.id || !n.visible || n.layer === 'inset') continue;
      const t = n.kind === 'mesh' ? meshHit(n, o, d, cp && n.mat.clip ? kept : null) : n.kind === 'lines' && ctx && ctx.project ? lineHit(n, o, d, ctx) : -1;
      // pick.keep(point): false where the surface is cut out (a texture that is clear there), so that part is not hit
      if (t >= 0 && pk.keep && n.kind === 'mesh') { let ok = true; try { ok = pk.keep([o[0] + t * d[0], o[1] + t * d[1], o[2] + t * d[2]]); } catch (e) { ok = true; } if (!ok) continue; }
      if (t >= 0) hits.push({ node: n, id: pk.id, t: t });
    }
    return hits.sort((a, b) => a.t - b.t);
  };
  // which hit counts. A weak object (the beam's glow, a slab the tracks lie on) is picked only where nothing else is. A translucent
  // hit with a front object behind it (the target inside the phantom) is looked through. Otherwise the nearest.
  G.pickChoose = function (hits) {
    if (!hits.length) return null;
    const strong = hits.filter(x => !x.node.mat.pick.weak), pool = strong.length ? strong : hits;
    for (let i = 0; i < pool.length; i++) {
      const nd = pool[i].node, tr = nd.alpha !== undefined && nd.alpha < 0.75;
      if (tr && pool.slice(i + 1).some(x => x.node.mat.pick.front)) continue;
      return pool[i];
    }
    return pool[0];
  };

  // ================================================================ styles (the page's tokens; the list sits on the page, not on the stage)
  const CSS = `
.gl-menu-btn .ui-icon:last-child { margin-left: -2px; opacity: .8; }
.gl-rec { font: var(--t-xs)/1.3 var(--font-b); color: var(--screen-dim, var(--ink-2)); font-variant-numeric: tabular-nums; padding: 0 var(--sp-1); white-space: nowrap; }
.gl-rec::before { content: ''; display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: var(--laser, var(--bad)); margin-right: 6px; }
.gl-objs { margin: 0; border-top: 1px solid var(--screen-line); font-size: var(--t-s); color: var(--screen-dim); background: var(--screen); }
.gl-objs > summary { cursor: pointer; padding: var(--sp-2) var(--sp-3); min-height: 32px; display: flex; flex-wrap: wrap; gap: 2px var(--sp-2); align-items: baseline; list-style: none; color: var(--screen-ink); }
.gl-objs > summary::-webkit-details-marker { display: none; }
.gl-objs > summary::before { content: '\\25B8' / ''; display: inline-block; width: 1em; color: var(--screen-dim); }
.gl-objs[open] > summary::before { content: '\\25BE' / ''; }
.gl-objs > summary:focus-visible { outline: 2px solid var(--lamp); outline-offset: -2px; }
.gl-objs-n, .gl-objs-sel { color: var(--screen-dim); font-size: var(--t-xs); }
.gl-objs-list { list-style: none; margin: 0; padding: 0 var(--sp-3) var(--sp-2); display: grid; gap: 2px; }
.gl-obj { width: 100%; display: grid; grid-template-columns: minmax(7em, 11em) minmax(0, 1.2fr) minmax(0, 1.6fr); gap: var(--sp-3); align-items: baseline; text-align: left; background: none; border: 1px solid transparent; border-radius: var(--r-s); padding: 4px 8px; min-height: 28px; font: inherit; color: var(--screen-dim); cursor: pointer; }
.gl-obj:hover { background: var(--screen-3); }
.gl-obj[aria-pressed="true"] { border-color: var(--lamp); background: var(--screen-3); color: var(--screen-ink); }
.gl-obj:focus-visible { outline: 2px solid var(--lamp); outline-offset: 1px; }
.gl-obj-name { font-weight: 600; color: var(--screen-ink); }
.gl-obj-pos { font-variant-numeric: tabular-nums; }
.gl-objs-note { margin: 0; padding: 0 var(--sp-3) var(--sp-3); font-size: var(--t-xs); color: var(--screen-dim); }
@media (max-width: 640px) { .gl-obj { grid-template-columns: minmax(0, 1fr); gap: 0; } }
`;

  // ================================================================ the view's additions
  const view0 = G.view;
  G.view = function (box, opts) {
    const V = view0.call(G, box, opts);
    if (V) { try { extend(V); } catch (e) { console.error(e); } }
    return V;
  };

  function extend(V) {
    BL.addStyle('gl-scene', CSS);
    const cv = V.canvas, objs = new Map(), listeners = { select: [], hover: [] };
    let hovP = null, hovL = null, sel = null, down = null, ptr = null, ptrRaf = 0, det = null, detCfg = null, listTimer = 0;
    let presetList = [], clipSpec = null, rec = null, clipBtn = null, recEl = null, saveBtn = null;
    const emit = (k, a) => { for (const f of listeners[k]) { try { f(a); } catch (e) { console.error(e); } } };
    V.on = (k, f) => { if (listeners[k]) listeners[k].push(f); return () => { const i = listeners[k].indexOf(f); if (i >= 0) listeners[k].splice(i, 1); }; };

    // ---- the objects of the scene
    const ob = (id, name) => {
      let o = objs.get(id);
      if (!o) { o = { id: id, name: name || id, nodes: [], info: {}, level: 0 }; objs.set(id, o); }
      else if (name && o.name === o.id) o.name = name;
      return o;
    };
    const live = o => o.nodes.filter(n => V.nodes.indexOf(n) >= 0);
    const alive = o => (o.info.virtual ? (o.info.visible ? !!o.info.visible() : true) : live(o).length > 0);
    // markPick(node, { id, name, weak, front }): make a node part of an object after it was made (the material's pick: does it at creation)
    V.markPick = function (n, pk) {
      if (!n || !pk || !pk.id) return n;
      n.mat.pick = pk; const o = ob(pk.id, pk.name);
      if (o.nodes.indexOf(n) < 0) { o.nodes.push(n); if (o.nodes.length > 40) o.nodes = live(o); }
      n.hl = pk.tint === false ? 0 : o.level; schedList();
      if (!n.pickWrapped) { n.pickWrapped = true; const rm = n.remove; n.remove = function () { rm.apply(n, arguments); schedList(); }; }
      return n;
    };
    for (const k of ['mesh', 'lines', 'points', 'instances', 'volume']) {
      const f = V[k]; if (!f) continue;
      V[k] = function (a, mat) { const n = f.apply(V, arguments); if (mat && mat.pick) V.markPick(n, mat.pick); return n; };
    }
    // objectInfo(id, { name, state() -> text, position() -> [x, y, z], format(p) -> text, frame: { target, dist } | fn, virtual: true (no node:
    // a laser, a light field), visible() for a virtual one, highlight(level) called when its level changes })
    V.objectInfo = function (id, info) {
      const o = ob(id, info && info.name); Object.assign(o.info, info || {}); if (info && info.name) o.name = info.name;
      schedList(); return o;
    };
    const centre = o => {
      if (o.info.position) { const p = o.info.position(); if (p) return p; }
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; let any = false;
      for (const n of live(o)) { const b = G.nodeBounds(n); if (!b) continue; any = true; for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], b.lo[a]); hi[a] = Math.max(hi[a], b.hi[a]); } }
      return any ? [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2] : null;
    };
    const extent = o => { let r = 0; for (const n of live(o)) { const b = G.nodeBounds(n); if (b) r = Math.max(r, v3.len(v3.sub(b.hi, b.lo))); } return r; };
    // objectsInfo(): what the list shows, for tests and the console
    V.objectsInfo = () => Array.from(objs.values()).filter(alive).map(o => ({ id: o.id, name: o.name, position: centre(o), state: o.info.state ? String(o.info.state()) : '', selected: sel === o.id, hovered: hovP === o.id || hovL === o.id, level: o.level, nodes: live(o).length }));

    // ---- highlight: the pointer's object and the list's object at 1, the selected one at 0.5
    function applyHl() {
      let changed = false;
      for (const o of objs.values()) {
        const L = o.id === hovP || o.id === hovL ? 1 : o.id === sel ? 0.5 : 0;
        if (L === o.level) continue;
        o.level = L; changed = true;
        for (const n of o.nodes) n.hl = n.mat.pick && n.mat.pick.tint === false ? 0 : L;      // tint: false (a slab under data): its label or entry shows it
        if (o.info.highlight) { try { o.info.highlight(L); } catch (e) { console.error(e); } }
      }
      if (changed) V.redraw();
    }
    V.hover = function (id, from) { if (from === 'list') hovL = id || null; else hovP = id || null; applyHl(); };
    V.hovered = () => hovP || hovL;
    V.selected = () => sel;
    V.select = function (id, opt) {
      id = id && objs.has(id) ? id : null;
      if (id === sel && !(opt && opt.frame)) return;
      const changed = id !== sel; sel = id; applyHl(); markList();
      if (id && opt && opt.frame) V.frameObject(id, true);
      if (changed) emit('select', id);
    };
    // move the camera's target to the object, no further out than it is now
    V.frameObject = function (id, animate) {
      const o = objs.get(id); if (!o) return;
      let f = o.info.frame; if (typeof f === 'function') f = f();
      if (!f) { const c = centre(o); if (!c) return; const x = extent(o); f = { target: c, dist: x > 0 ? clamp(x * 2.2, V.cam.minDist, V.cam.dist) : V.cam.dist }; }   // an entry without a node has no size: the camera keeps its distance
      V.setCamera(f, animate !== false);
    };

    // ---- picking
    function insetRect() {
      const f = V.insetFrame && V.insetFrame(); if (!f) return null;
      const r = f.getBoundingClientRect(), c = cv.getBoundingClientRect(); return { x: r.left - c.left, y: r.top - c.top, w: r.width, h: r.height };
    }
    // pickAt(x, y): the object under the pixel (CSS pixels from the canvas's corner): { id, name, t, point, node } or null
    V.pickAt = function (x, y) {
      const ins = insetRect(); if (ins && x >= ins.x && x <= ins.x + ins.w && y >= ins.y && y <= ins.y + ins.h) return null;
      const M = V.matrices(), inv = m4.inv(M.vp); if (!inv) return null;
      const ray = G.screenRay(inv, x, y, V.w, V.h);
      const hits = G.pickHits(V.nodes, ray.o, ray.d, { px: [x, y], tol: 7, project: p => G.projectVP(M.vp, p, V.w, V.h), clip: V.clipPlane ? V.clipPlane() : null });
      const hit = G.pickChoose(hits); if (!hit) return null;
      const o = objs.get(hit.id);
      return { id: hit.id, name: o ? o.name : hit.id, t: hit.t, point: v3.add(ray.o, v3.scale(ray.d, hit.t)), node: hit.node };
    };
    const local = ev => { const r = cv.getBoundingClientRect(); return [(ev.clientX - r.left) * V.w / (r.width || V.w), (ev.clientY - r.top) * V.h / (r.height || V.h)]; };
    function hoverNow() {
      ptrRaf = 0; if (!ptr || V.dead) return;
      const hit = V.pickAt(ptr[0], ptr[1]), id = hit ? hit.id : null;
      if (id !== hovP) { V.hover(id); cv.style.cursor = id ? 'pointer' : ''; emit('hover', id); }
    }
    const onDown = ev => {
      if (down) down.moved = true;          // a second finger: a pinch, not a tap
      else down = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, moved: false, ok: ev.button === 0 && !ev.shiftKey };
      ptr = null; if (hovP) { V.hover(null); cv.style.cursor = ''; }
    };
    const onMove = ev => {
      if (down && ev.pointerId === down.id && Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > 5) down.moved = true;
      if (ev.pointerType !== 'mouse' || ev.buttons !== 0 || down) return;
      ptr = local(ev); if (!ptrRaf) ptrRaf = requestAnimationFrame(hoverNow);
    };
    const onUp = ev => {
      const d = down; if (!d || ev.pointerId !== d.id) return;
      down = null;
      if (d.moved || !d.ok || ev.type === 'pointercancel') return;
      const p = local(ev), hit = V.pickAt(p[0], p[1]);
      V.select(hit ? hit.id : null);
    };
    const onLeave = () => { ptr = null; if (hovP) { V.hover(null); cv.style.cursor = ''; emit('hover', null); } };
    cv.addEventListener('pointerdown', onDown); cv.addEventListener('pointermove', onMove); cv.addEventListener('pointerup', onUp); cv.addEventListener('pointercancel', onUp); cv.addEventListener('pointerleave', onLeave);

    // ---- the list of objects, in the page
    function schedList() { if (!det || listTimer) return; listTimer = setTimeout(() => { listTimer = 0; if (!V.dead) V.updateObjects(true); }, 120); }
    const posText = (p, o) => (o.info.format ? o.info.format(p) : detCfg.format ? detCfg.format(p, o) : 'x ' + BL.fmt.fix(p[0], 1) + ', y ' + BL.fmt.fix(p[1], 1) + ', z ' + BL.fmt.fix(p[2], 1) + (detCfg.units ? ' ' + detCfg.units : ''));
    function markList() {
      if (!det) return;
      for (const b of det.querySelectorAll('.gl-obj')) b.setAttribute('aria-pressed', String(b.dataset.id === sel));
      const o = sel && objs.get(sel); det.querySelector('.gl-objs-sel').textContent = o && alive(o) ? 'Selected: ' + o.name : '';
    }
    // updateObjects(now): bring the list up to date after a change (a short pause first, unless now is true; nothing while it is closed)
    V.updateObjects = function (now) {
      if (!det) return;
      if (!now) { schedList(); return; }
      if (sel && !(objs.get(sel) && alive(objs.get(sel)))) { sel = null; applyHl(); }
      const list = Array.from(objs.values()).filter(alive);
      det.querySelector('.gl-objs-n').textContent = '(' + list.length + ')';
      markList();
      if (!det.open) return;
      const ul = det.querySelector('.gl-objs-list'), have = Array.from(ul.children), ids = list.map(o => o.id);
      if (have.map(li => li.dataset.id).join('|') !== ids.join('|')) {
        ul.textContent = '';
        for (const o of list) {
          const b = h('button', { type: 'button', class: 'gl-obj', 'aria-pressed': String(o.id === sel), 'data-id': o.id }, h('span', { class: 'gl-obj-name' }), h('span', { class: 'gl-obj-pos' }), h('span', { class: 'gl-obj-state' }));
          b.addEventListener('click', () => V.select(o.id === sel && !detCfg.frame ? null : o.id, { frame: detCfg.frame !== false }));
          b.addEventListener('mouseenter', () => V.hover(o.id, 'list')); b.addEventListener('mouseleave', () => V.hover(null, 'list'));
          b.addEventListener('focus', () => V.hover(o.id, 'list')); b.addEventListener('blur', () => V.hover(null, 'list'));
          ul.appendChild(h('li', { 'data-id': o.id }, b));
        }
      }
      for (const o of list) {
        const b = ul.querySelector('button[data-id="' + o.id + '"]'); if (!b) continue;
        const p = centre(o), set = (k, t) => { const e = b.querySelector(k); if (e.textContent !== t) e.textContent = t; };
        set('.gl-obj-name', o.name); set('.gl-obj-pos', p ? posText(p, o) : ''); set('.gl-obj-state', o.info.state ? String(o.info.state()) : '');
      }
    };
    // enableObjects({ title, units, format(p, obj), axes (a sentence on the axes), frame (centre the camera on an object picked in the list; default true), open })
    V.enableObjects = function (cfg) {
      if (det) return det;
      detCfg = Object.assign({ title: 'Objects in the scene', units: '' }, cfg || {});
      det = h('details', { class: 'gl-objs', id: (V.el.id || 'gl') + '-objects' },
        h('summary', null, h('span', { text: detCfg.title }), h('span', { class: 'gl-objs-n' }), h('span', { class: 'gl-objs-sel' })),
        h('ul', { class: 'gl-objs-list', 'aria-label': detCfg.title }),
        detCfg.axes ? h('p', { class: 'gl-objs-note', text: detCfg.axes }) : null);
      det.addEventListener('toggle', () => V.updateObjects(true));
      if (detCfg.open) det.open = true;
      V.el.parentNode.insertBefore(det, V.el.nextSibling);
      V.objectsEl = det; V.updateObjects(true);
      return det;
    };

    // ---- viewpoints
    const home = () => ({ target: V.home.target.slice(), dist: V.home.dist });
    const DEFAULTS = { front: { label: 'Front', title: 'Front view', camera: () => Object.assign(home(), { yaw: 0, pitch: 3 }) },
      side: { label: 'Side', title: 'Side view', camera: () => Object.assign(home(), { yaw: 90, pitch: 3 }) },
      top: { label: 'Top', title: 'Top view', camera: () => Object.assign(home(), { yaw: V.home.yaw, pitch: 89 }) } };
    // presets(['front', 'side', 'top', { id, label, title, camera: params | () => params }]): call before tools(); params are setCamera's
    V.presets = function (list) {
      presetList = (list || []).map(p => (typeof p === 'string' ? Object.assign({ id: p }, DEFAULTS[p]) : p)).filter(p => p && p.id && p.camera);
      return presetList;
    };
    // a preset may have enter() and leave(): the room dims the beam's glow while the camera looks down it. leave() runs when another
    // viewpoint, a zoom or a reset is asked for, or the camera is moved by hand (a drag, a pinch, the wheel, a key that moves it);
    // a click, a tap or Tab on the canvas does not move it, so the viewpoint stays.
    let active = null, inPreset = false;
    const leave = () => { const a = active; active = null; if (a && a.leave) { try { a.leave(); } catch (e) { console.error(e); } } };
    const sc0 = V.setCamera;
    V.setCamera = function (p, a) { if (!inPreset) leave(); return sc0.call(V, p, a); };
    if (V.onCamMove) V.onCamMove.push(leave);
    V.activePreset = () => (active ? active.id : null);
    V.applyPreset = function (id) {
      const p = presetList.find(x => x.id === id); if (!p) return false;
      const c = typeof p.camera === 'function' ? p.camera() : p.camera; if (!c) return false;
      leave(); inPreset = true;
      try { if (p.enter) p.enter(); V.setCamera(c, true); } finally { inPreset = false; }
      active = p; return true;
    };

    // ---- clips
    // clipSource({ seconds (the longest), fps, file, check() -> a reason not to start or null, start(), isDone(), stop(), title }): what the Save clip button records. start begins the
    // page's own sequence (an arc, a replay); the clip ends when isDone() says so or after seconds. Without start the camera makes one turn.
    V.clipSource = function (spec) { clipSpec = spec || null; return clipSpec; };
    V.recording = () => (rec ? { seconds: (performance.now() - rec.t0) / 1000 } : null);
    function recText() { if (recEl) recEl.textContent = 'Recording… ' + Math.floor((performance.now() - rec.t0) / 1000) + ' s'; }
    V.recordClip = function (opt) {
      if (rec) return rec.ctrl;
      const o = Object.assign({ seconds: 6, fps: 30, file: 'view-3d' }, clipSpec || {}, opt || {});
      if (o.check) { const why = o.check(); if (why) { BL.toast(why); return null; } }
      const type = G.canRecord() ? G.pickMime(t => MediaRecorder.isTypeSupported(t)) : null;
      if (!type) { BL.toast('This browser cannot record a clip here.'); return null; }
      const fps = clamp(+o.fps || 30, 5, 60), maxS = clamp(+o.seconds || 6, 0.5, 120), rc = document.createElement('canvas');
      V.renderNow(); V.paint(1, rc);
      let mr, stream, track;
      // the canvas's stream is stopped and the canvas emptied when the clip ends, however it ends (saved, cancelled, the view closed)
      const endStream = () => { try { if (stream) for (const t of stream.getTracks()) t.stop(); } catch (e) { /* gone */ } stream = null; rc.width = 0; rc.height = 0; };
      try {
        // Submit the painted frame explicitly. Timer-driven canvas capture can
        // miss draws when a full-size software renderer occupies the thread.
        stream = rc.captureStream(0); track = stream.getVideoTracks()[0];
        if (!track || typeof track.requestFrame !== 'function') { endStream(); V.paint(1, rc); stream = rc.captureStream(fps); track = null; }
        mr = new MediaRecorder(stream, { mimeType: type.mime, videoBitsPerSecond: 5e6 });
      } catch (e) { console.error(e); endStream(); BL.toast('This browser cannot record a clip here.'); return null; }
      const chunks = [], fileName = /\.(webm|mp4)$/i.test(o.file) ? o.file.replace(/\.(webm|mp4)$/i, '') : o.file;
      let resolve; const done = new Promise(r => { resolve = r; });
      const R = rec = { t0: performance.now(), lastPaint: 0, cancelled: false, ending: false, frames: 0, yaw0: V.cam.yaw, ctrl: null };
      // A canvas stream takes a requested frame on a subsequent paint. Repaint
      // the saved picture without advancing the scene or compositing labels twice.
      const submitPicture = () => {
        if (track) track.requestFrame();
        const ctx = rc.getContext('2d');
        ctx.save(); ctx.globalCompositeOperation = 'copy'; ctx.drawImage(rc, 0, 0); ctx.restore();
      };
      const finish = save => {
        // The last paint may still be travelling to the encoder. Cancel and
        // route leave remain effective until the Save dialog actually opens.
        if (!save) R.cancelled = true;
        if (R.ending) return;
        R.ending = true;
        const i = V.afterDraw.indexOf(hook); if (i >= 0) V.afterDraw.splice(i, 1);
        if (stopAnim) stopAnim();
        if (o.stop) { try { o.stop(); } catch (e) { console.error(e); } }
        // The first chunk can be a one-byte WebM header. A cold software
        // encoder may emit 'start' after the entire animation has finished.
        // Leave one recorder timeslice after start, with a bounded wait.
        const finished = performance.now();
        let repeated = false;
        const stopRecorder = () => {
          if (R.finalized) return;
          const now = performance.now(), elapsed = now - finished;
          if (!R.cancelled && mr.state === 'recording' && elapsed < 2000
              && (elapsed < 150 || !R.startedAt || now - R.startedAt < 250)) {
            if (!repeated || !R.startedAt) { submitPicture(); repeated = true; }
            setTimeout(stopRecorder, 75); return;
          }
          if (mr.state !== 'inactive') { try { mr.requestData(); } catch (e) { /* stop sends the rest */ } mr.stop(); } else mr.onstop();
        };
        setTimeout(stopRecorder, 0);
      };
      mr.onstart = () => { R.startedAt = performance.now(); };
      mr.ondataavailable = ev => { if (ev.data && ev.data.size) chunks.push(ev.data); };
      mr.onstop = async () => {
        if (R.finalized) return;
        R.finalized = true;
        rec = null; recUi(false); endStream();
        const secs = (performance.now() - R.t0) / 1000, blob = new Blob(chunks, { type: type.mime.split(';')[0] });
        const res = { saved: false, cancelled: R.cancelled, blob: blob, bytes: blob.size, type: type.mime, ext: type.ext, seconds: secs, frames: R.frames, file: fileName + '.' + type.ext };
        if (!R.cancelled && blob.size > 0) {
          try {
            // BL.save may wait for a native dialog. A cancelled or failed save
            // must never announce success. Legacy synchronous save hooks have
            // no return value; explicit false is the cancellation contract.
            res.saved = (await BL.save(res.file, blob, blob.type)) !== false;
          } catch (e) { console.error(e); }
          if (res.saved) { try { BL.toast('Clip saved: ' + res.file); } catch (e) { /* no toast layer */ } }
        }
        else if (!R.cancelled) BL.toast('The clip came out empty. Try again.');
        resolve(res);
      };
      const hook = () => {
        const now = performance.now(), el = (now - R.t0) / 1000;
        if (now - R.lastPaint >= 1000 / fps - 2) { R.lastPaint = now; if (track) track.requestFrame(); V.paint(1, rc); R.frames++; if (!(R.frames % 8)) recText(); }
        if (el >= maxS || (o.isDone && el > 0.4 && o.isDone())) { if (!R.hold) R.hold = now; if (now - R.hold > 300 || el >= maxS) finish(true); }
      };
      V.afterDraw.push(hook);
      // the driver: keeps frames coming; without a sequence of the page's own, the camera makes one turn
      const turn = !o.start;
      let stopAnim = V.animate(() => { if (R.ending) return false; if (turn) V.setCamera({ yaw: R.yaw0 + 360 * Math.min(1, (performance.now() - R.t0) / 1000 / maxS) }, false); return true; });
      if (o.start) { try { o.start(); } catch (e) { console.error(e); } }
      mr.start(250);
      submitPicture();
      recUi(true); if (recEl) recText();
      R.ctrl = { done: done, cancel: () => finish(false), stop: () => finish(true) };
      return R.ctrl;
    };

    // while a clip records, the Save menu button gives way to "Cancel clip" (focus follows) and a quiet "Recording… n s"
    function recUi(on) {
      if (recEl) recEl.hidden = !on;
      if (!clipBtn) return;
      const had = document.activeElement === clipBtn || (saveBtn && document.activeElement === saveBtn) || document.activeElement === document.body;
      clipBtn.hidden = !on; if (saveBtn) saveBtn.hidden = on;
      if (had) { try { (on ? clipBtn : saveBtn || cv).focus(); } catch (e) { /* focus is a nicety */ } }
    }
    // ---- the toolbar, one calm row: zoom in, zoom out, "View" (a menu: Reset view, then the viewpoints) and "Save" (a menu of the
    // picture and the clip). Without viewpoints the kit's Reset view button stays; without a clip its Save as PNG button stays.
    // Real buttons with names; the menus are BL.ui.menu: the arrow keys move, Escape closes and puts focus back on the button,
    // and so does choosing an item.
    const tools0 = V.tools;
    const menuButton = (U, id, label, icon, title) => {
      const b = U.button({ id: id, label: label, icon: icon || null, kind: 'quiet', size: 'small', class: 'gl-menu-btn', title: title });
      b.appendChild(U.icon('chevron-down', { size: 14 })); return b;
    };
    const back = b => { try { b.focus(); } catch (e) { /* focus is a nicety */ } };
    V.tools = function (prefix, file) {
      const U = BL.ui, out = tools0.call(V, prefix, file);
      if (presetList.length && U.menu) {
        const vb = menuButton(U, prefix + '-views', 'View', null, 'Reset the view, or look from a set viewpoint');
        const ri = out.findIndex(b => b.id === prefix + '-reset'); if (ri >= 0) out.splice(ri, 1);
        U.menu(vb, { id: prefix + '-views-menu', label: 'View', items: () => [{ label: 'Reset view', sub: 'Also 0, or a double-click', preset: 'home', onSelect: () => { V.reset(true); back(vb); } }]
          .concat(presetList.map(p => ({ label: p.label || p.id, sub: p.sub || null, preset: p.id, current: !!active && active.id === p.id, onSelect: () => { V.applyPreset(p.id); back(vb); } })))
          .concat(BL.desktop?.viewActions?.(vb) || []) });
        out.push(vb);
      }
      if (clipSpec && G.canRecord() && U.menu) {
        const i = out.findIndex(b => b.id === prefix + '-png'), name = (clipSpec.file || file || prefix).replace(/\.[a-z0-9]+$/i, '');
        saveBtn = menuButton(U, prefix + '-save', 'Save', 'download', 'Save a picture or a clip of the view');
        U.menu(saveBtn, { id: prefix + '-save-menu', label: 'Save', items: () => [
          { label: 'Picture (PNG)', sub: 'The view as it is now, with its labels', preset: 'png', onSelect: () => { V.png(file || prefix + '.png'); back(saveBtn); } },
          { label: 'Clip (video)', sub: clipSpec.title || 'Record the animation and save it', preset: 'clip', onSelect: () => { V.recordClip({ file: name }); if (!rec) back(saveBtn); } }] });
        if (i >= 0) out.splice(i, 1);
        clipBtn = U.button({ id: prefix + '-clip-cancel', label: 'Cancel clip', kind: 'quiet', size: 'small', title: 'Stop recording; nothing is saved', onClick: () => { if (rec) rec.ctrl.cancel(); } });
        clipBtn.hidden = true;
        recEl = h('span', { class: 'gl-rec', id: prefix + '-rec', hidden: true });
        out.push(saveBtn, clipBtn, recEl);
      }
      return out;
    };

    const destroy0 = V.destroy;
    V.destroy = function () {
      if (rec) { try { rec.ctrl.cancel(); } catch (e) { /* going anyway */ } }
      if (ptrRaf) cancelAnimationFrame(ptrRaf); clearTimeout(listTimer); listTimer = 0;
      cv.removeEventListener('pointerdown', onDown); cv.removeEventListener('pointermove', onMove); cv.removeEventListener('pointerup', onUp); cv.removeEventListener('pointercancel', onUp); cv.removeEventListener('pointerleave', onLeave);
      if (det) det.remove(); det = null; objs.clear();
      destroy0.call(V);
    };
  }
})();
