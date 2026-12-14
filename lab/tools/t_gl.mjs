// Tests for src/gl.js (BL.gl, the 3D kit) and the 3D views of machines, the planning system, CT and the particle lab.
//   node tools/t_gl.mjs
// The Node stand-in has no WebGL, so this checks: the fallback path (no view, a one-line note, the 2D view, nothing thrown);
// marching cubes against an analytic sphere (area, volume, closed and outward); the matrix, camera and projection maths; the
// volume ray-marching maths (the same as the shader); and the sections' own 3D calculations, predictions and missions.
import { boot } from './dom.mjs';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const MODS = ['mods/a_beams.js', 'mods/a_machines.js', 'mods/machines.js', 'mods/ct.js', 'mods/tps.js', 'mods/tps_3d.js', 'mods/tps_calc.js', 'mods/particles.js', 'mods/particles_3d.js'];
let fails = 0, n = 0;
const ok = (c, msg, extra) => { n++; if (!c) { fails++; console.log('FAIL  ' + msg + (extra !== undefined ? '  (' + extra + ')' : '')); } };
const near = (a, b, tol, msg) => { n++; if (!(Math.abs(a - b) <= tol)) { fails++; console.log('FAIL  ' + msg + ': got ' + a + ', want ' + b + ' +/- ' + tol); } };
// section 10 (the real browser) runs as `node tools/t_gl.mjs --browser`, a child of this test: the Node stand-in below replaces
// globals (Event and others) that Node's own WebSocket needs, so the two cannot share a process
if (process.argv.includes('--browser')) { await browserColourCheck(); await browserSceneCheck(); console.log('browser checks: ' + (n - fails) + ' of ' + n + ' passed'); process.exit(fails ? 1 : 0); }
const app = boot({ mods: MODS, quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, G = BL.gl, m4 = G.m4, v3 = G.v3;
const errs = () => app.errors.length + app.consoleErrors.length;

// ---- the source: no network, no library, no mention of A\x49, small enough
const src = ['gl.js', 'gl_scene.js', 'mods/tps_3d.js', 'mods/particles_3d.js'].map(f => readFileSync(join(here, '..', 'src', f), 'utf8')).join('\n');
ok(!/fetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|importScripts|new Image\(|https?:\/\//.test(src), 'the 3D sources make no network call and name no web address');
ok(!/\b(A\x49|\x61rtificial intelligence|l\x61nguage model)\b/.test(src), 'no mention of A\x49');
ok(!['gl.js', 'gl_scene.js', 'mods/machines.js', 'mods/particles_3d.js'].some(f => readFileSync(join(here, '..', 'src', f), 'utf8').toLowerCase().includes(String.fromCharCode(60) + '/script')), 'no 3D source writes the closing script tag');
ok(readFileSync(join(here, '..', 'src', 'gl.js')).length < 150 * 1024, 'gl.js is under 150 KB (' + (readFileSync(join(here, '..', 'src', 'gl.js')).length / 1024).toFixed(1) + ' KB)');

// ---- 1. without WebGL: supported() is false, view() is null, nothing throws
ok(G.supported() === false, 'no WebGL 2 in the Node stand-in: supported() is false');
ok(G.view(app.document.createElement('div'), {}) === null, 'view() returns null without WebGL');
ok(G.view(null) === null, 'view(null) returns null');
ok(!!G.note('x') && G.note('x').className === 'gl-note', 'note() makes the one-line note');
const routes = ['machines', 'machines-room', 'machines-arc', 'machines-bev', 'tps', 'tps-opposed', 'tps-lung', 'ct-thorax', 'ct-partial', 'particles-tracks'];
for (const r of routes) {
  const e0 = errs();
  try { app.visit(r); app.pump(3); } catch (e) { ok(false, '#' + r + ' opens without WebGL', e.message); continue; }
  ok(errs() === e0, '#' + r + ' opens without WebGL and logs no error');
}
app.visit('machines'); ok(BL.machlab.state.view === 'gallery', 'without WebGL the machines page opens on the gallery (the 2D view)');
app.visit('machines-room'); ok(!!BL.$('machines-room-note') && !!BL.$('machines-room-2d'), 'the room shows the one-line note and its 2D drawing');
app.visit('tps-opposed'); ok(!!BL.$('tps-3d-nogl') && !!BL.$('tps-stage'), 'the planning system keeps its 2D slice and notes that there is no 3D view');
app.visit('particles-tracks'); app.pump(2); ok(!!BL.$('pt-tr-nogl') && !!BL.$('pt-tr-2d'), 'the particle lab draws the tracks in 2D, with the note');

// ---- 2. marching cubes on an analytic sphere
const sphere = (N, r, L) => { const dx = 2 * L / (N - 1), v = new Float32Array(N * N * N); for (let k = 0; k < N; k++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) v[i + N * (j + N * k)] = r - Math.hypot(-L + i * dx, -L + j * dx, -L + k * dx); return { nx: N, ny: N, nz: N, x0: -L, y0: -L, z0: -L, dx: dx, v: v }; };
let prevErr = Infinity;
for (const N of [20, 32, 48]) {
  const g = G.isosurface(sphere(N, 1, 1.5), 0), A = G.meshArea(g), Vv = G.meshVolume(g), eA = Math.abs(A / (4 * Math.PI) - 1), eV = Math.abs(Vv / (4 / 3 * Math.PI) - 1);
  ok(eA < 0.03 && eV < 0.03, 'sphere on ' + N + '^3: area within 3% (' + (100 * eA).toFixed(2) + '%) and volume within 3% (' + (100 * eV).toFixed(2) + '%)');
  ok(eA + eV < prevErr + 1e-9, 'the error falls as the grid gets finer (' + N + '^3)'); prevErr = eA + eV;
  ok(Vv > 0, 'triangles face outwards (positive volume) on ' + N + '^3');
}
{ // a radius-2 sphere off centre, on an anisotropic grid
  const N = 40, L = 3, dx = 2 * L / (N - 1), dz = 1.3 * dx, nz = Math.round(2 * L / dz) + 1, v = new Float32Array(N * N * nz);
  for (let k = 0; k < nz; k++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) v[i + N * (j + N * k)] = 2 - Math.hypot(-L + i * dx - 0.3, -L + j * dx + 0.2, -L + k * dz - 0.1);
  const g = G.isosurface({ nx: N, ny: N, nz: nz, x0: -L, y0: -L, z0: -L, dx: dx, dy: dx, dz: dz, v: v }, 0);
  near(G.meshVolume(g) / (4 / 3 * Math.PI * 8), 1, 0.03, 'an off-centre sphere on a grid with longer z steps: volume');
}
{ // the generated table leaves no holes: every edge of a closed surface from a random field is shared by exactly two triangles
  let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const N = 14, v = new Float32Array(N * N * N);
  for (let k = 0; k < N; k++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) v[i + N * (j + N * k)] = (i === 0 || j === 0 || k === 0 || i === N - 1 || j === N - 1 || k === N - 1) ? -1 : rnd() - 0.45;
  const g = G.isosurface({ nx: N, ny: N, nz: N, x0: 0, y0: 0, z0: 0, dx: 1, v: v }, 0), E = new Map();
  for (let t = 0; t < g.idx.length; t += 3) for (let e = 0; e < 3; e++) { const a = g.idx[t + e], b = g.idx[t + (e + 1) % 3], key = Math.min(a, b) + ',' + Math.max(a, b); E.set(key, (E.get(key) || 0) + 1); }
  let bad = 0; for (const c of E.values()) if (c !== 2) bad++;
  ok(g.idx.length > 300 && bad === 0, 'random field: the surface is closed, every edge in exactly two triangles (' + g.idx.length / 3 + ' triangles, ' + bad + ' bad edges)');
  ok(G.MC.TRI.length === 256 && G.MC.TRI[0].length === 0 && G.MC.TRI[255].length === 0 && G.MC.TRI[1].length === 3, 'the marching-cubes table: 256 cases, empty at both ends, one triangle for one corner');
}

// ---- 3. matrices, camera and projection
const close = (a, b, tol) => a.every((x, i) => Math.abs(x - b[i]) <= (tol || 1e-5));
{
  const A = m4.chain(m4.T(3, -2, 5), m4.RY(0.7), m4.RX(-0.3), m4.S(2, 1, 0.5)), B = m4.chain(m4.RZ(1.1), m4.T(-1, 4, 2));
  ok(close(m4.mul(A, m4.inv(A)), m4.id(), 1e-5), 'inv(A) A is the identity');
  ok(close(m4.inv(m4.mul(A, B)), m4.mul(m4.inv(B), m4.inv(A)), 1e-4), 'inv(AB) = inv(B) inv(A)');
  ok(close(m4.apply(m4.RZ(Math.PI / 2), [1, 0, 0]), [0, 1, 0]) && close(m4.apply(m4.RY(Math.PI / 2), [0, 0, 1]), [1, 0, 0]) && close(m4.apply(m4.RX(Math.PI / 2), [0, 1, 0]), [0, 0, 1]), 'rotations about z, y and x are right-handed');
  const N3 = m4.nm3(m4.S(2, 1, 1)), nrm = [N3[0] * 1 + N3[3] * 1, N3[1] + N3[4], N3[2] + N3[5]];
  ok(Math.abs(nrm[0] / nrm[1] - 0.5) < 1e-6, 'the normal matrix is the inverse transpose (a stretched surface tilts its normal the other way)');
}
{
  const cam = { target: [1, 2, 3], dist: 50, yaw: 0, pitch: 0 };
  ok(close(G.orbitEye(cam), [1, 2, 53]), 'orbit eye at yaw 0 and pitch 0 sits on +z of the target');
  ok(close(G.orbitEye(Object.assign({}, cam, { yaw: 90 })), [51, 2, 3], 1e-4), 'yaw 90 moves the eye to +x');
  ok(close(G.orbitEye(Object.assign({}, cam, { pitch: 90 })), [1, 52, 3], 1e-4), 'pitch 90 puts the eye above');
  const eye = [5, 6, 7], tgt = [1, -2, 0], V = m4.lookAt(eye, tgt, [0, 1, 0]);
  ok(close(m4.apply(V, eye), [0, 0, 0], 1e-4), 'the view matrix takes the eye to the origin');
  const q = m4.apply(V, tgt); near(q[0], 0, 1e-4, 'the target is on the view axis (x)'); near(q[1], 0, 1e-4, 'the target is on the view axis (y)'); near(q[2], -v3.len(v3.sub(eye, tgt)), 1e-4, 'the target lies on -z at its distance');
  const fov = 40 * Math.PI / 180, P = m4.persp(fov, 1.5, 1, 100);
  const c1 = m4.clip(P, [0, 0, -10]); near(c1[0] / c1[3], 0, 1e-6, 'a point on the axis projects to the centre');
  const c2 = m4.clip(P, [0, 10 * Math.tan(fov / 2), -10]); near(c2[1] / c2[3], 1, 1e-5, 'a point at the edge of the field of view projects to the top edge');
  const c3 = m4.clip(P, [1.5 * 10 * Math.tan(fov / 2), 0, -10]); near(c3[0] / c3[3], 1, 1e-5, 'the aspect ratio stretches x');
  near(m4.clip(P, [0, 0, -1])[2] / m4.clip(P, [0, 0, -1])[3], -1, 1e-5, 'the near plane maps to depth -1'); near(m4.clip(P, [0, 0, -100])[2] / m4.clip(P, [0, 0, -100])[3], 1, 1e-5, 'the far plane maps to depth +1');
}

// ---- 4. volume ray marching (the same maths as the shader)
{
  const hit = G.rayBox([-5, 0.5, 0.5], [1, 0, 0], [0, 0, 0], [1, 1, 1]); ok(hit && Math.abs(hit[0] - 5) < 1e-9 && Math.abs(hit[1] - 6) < 1e-9, 'a ray along x enters the unit box at 5 and leaves at 6');
  ok(G.rayBox([-5, 2, 0.5], [1, 0, 0], [0, 0, 0], [1, 1, 1]) === null, 'a ray that passes beside the box misses it');
  const lin = { nx: 8, ny: 8, nz: 8, x0: 0, y0: 0, z0: 0, dx: 1, dy: 1, dz: 1, v: new Float32Array(512) };
  for (let k = 0; k < 8; k++) for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) lin.v[i + 8 * (j + 8 * k)] = 2 * (i + 0.5) + 3 * (j + 0.5) - (k + 0.5);
  near(G.sample3(lin, 3.3, 4.1, 2.7), 2 * 3.3 + 3 * 4.1 - 2.7, 1e-4, 'trilinear sampling is exact for a linear field');
  const N = 48, ball = { nx: N, ny: N, nz: N, x0: -1.2, y0: -1.2, z0: -1.2, dx: 2.4 / N, dy: 2.4 / N, dz: 2.4 / N, v: new Float32Array(N * N * N) };
  for (let k = 0; k < N; k++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = -1.2 + (i + 0.5) * ball.dx, y = -1.2 + (j + 0.5) * ball.dy, z = -1.2 + (k + 0.5) * ball.dz; ball.v[i + N * (j + N * k)] = Math.hypot(x, y, z) < 1 ? 1000 : -1000; }
  near(G.march(ball, [0, 0, -5], [0, 0, 1], { mode: 'mip', lo: -1000, hi: 1000 }).value, 1, 1e-6, 'MIP through the ball: the window maps 1000 HU to 1');
  near(G.march(ball, [1.15, 1.15, -5], [0, 0, 1], { mode: 'mip', lo: -1000, hi: 1000 }).value, 0, 1e-6, 'MIP beside the ball: 0');
  const slab = { nx: 4, ny: 4, nz: 40, x0: 0, y0: 0, z0: 0, dx: 1, dy: 1, dz: 0.25, v: new Float32Array(640).fill(500) };
  for (const [dens, pw] of [[0.3, 1], [1.2, 1], [0.8, 2]]) {
    const w = (500 - 0) / 1000, r = G.march(slab, [2, 2, -1], [0, 0, 1], { lo: 0, hi: 1000, density: dens, opacityPower: pw, steps: 200 });
    near(r.alpha, 1 - Math.exp(-dens * Math.pow(w, pw) * 10), 1e-6, 'composite through 10 cm of a uniform slab: 1 - exp(-k w^p L), k ' + dens + ', p ' + pw);
  }
  const lo = G.march(slab, [2, 2, -1], [0, 0, 1], { lo: 600, hi: 1000, density: 5 });
  near(lo.alpha, 0, 1e-12, 'below the window the volume is clear');
}

// ---- 5. the machines room: geometry, collisions, the field, the missions
{
  const R = BL.machlab.room;
  ok(close(m4.apply(R.beamM(90, 0), [0, 0, 100]), [100, 0, 0], 1e-4), 'gantry 90°: the source is on +x (the patient’s left, head first and supine)');
  ok(close(m4.apply(R.beamM(0, 0), [0, 0, 100]), [0, 100, 0], 1e-4) && close(m4.apply(R.beamM(180, 0), [0, 0, 100]), [0, -100, 0], 1e-4), 'gantry 0° above, 180° below');
  ok(close(m4.dir(R.beamM(0, 90), [1, 0, 0]), [0, 0, -1], 1e-6), 'collimator 90° turns the x jaws to point at the gantry (anticlockwise seen from the source)');
  ok(close(m4.apply(R.couchM(90), [0, 0, 100]), [100, 0, 0], 1e-4), 'couch 90°: the foot of the couch swings to +x');
  ok(R.collide(0, 0, 0) === null && R.arcHit(0, 359, 1, 0) === null, 'couch at 0°: a full turn of the gantry is clear');
  ok(R.arcHit(100, 140, 1, 90) !== null, 'couch at 90°: the head meets the couch on the 100° to 140° arc');
  { const hit30 = R.arcHit(100, 140, 1, 30);      // the panel and the stop message print this angle: it must be a gantry angle, not the point in the room
    ok(!!hit30 && typeof hit30.at === 'number' && hit30.at >= 100 && hit30.at <= 140 && !!hit30.point, 'couch at 30°: the collision is reported at a gantry angle on the arc', hit30 ? String(hit30.at) : 'no collision'); }
  const lim = R.arcLimit(); ok(lim >= 10 && lim <= 40, 'the mission’s arc clears up to a couch angle of ' + lim + '° and not beyond', lim);
  ok(R.arcHit(100, 140, 1, lim) === null && R.arcHit(100, 140, 1, lim + 1) !== null, 'the limit is the edge: clear at ' + lim + '°, a collision 1° further');
  const g90 = R.clearance(90, 0); ok(g90 > 5 && g90 < 30, 'gap at gantry 90°, couch 0°: ' + g90.toFixed(1) + ' cm (boxes, conservative)');
  ok(R.clearance(120, 90) === 0, 'no gap when the parts overlap');
  const fc = R.fieldCover(Object.assign(R.RDEF(), { fx: 14, fy: 14 }));
  ok(fc.ok && fc.best < 14 * 14, 'a 14 × 14 cm field covers the target; a smaller one would (' + fc.best.toFixed(1) + ' cm²)');
  ok(Math.abs(fc.bestC - 30) <= 5 || Math.abs(fc.bestC - 210) <= 5, 'the smallest covering field lines the jaws up with the target’s long axis (collimator ' + fc.bestC + '°, target turned 30°)');
  const R2 = Object.assign(R.RDEF(), { shape: 'target' }), ap = R.aperture(R2), hull = R.targetHull(0, 0, 0);
  let inside = true; for (const p of hull) { const i = Math.floor(p[1] / R.RM.leafW + R.RM.leafN / 2); if (!(p[0] >= ap.leaves[2 * i] - 1e-9 && p[0] <= ap.leaves[2 * i + 1] + 1e-9 && p[1] >= ap.jaws[2] - 1e-9 && p[1] <= ap.jaws[3] + 1e-9)) inside = false; }
  ok(inside && R.aperturePolys(ap).length >= 1, 'the leaves fitted to the target open round every point of its outline');
  const W = R.aperturePolys(R.aperture(Object.assign(R.RDEF(), { fx: 6, fy: 4 }))); ok(W.length === 1 && W[0].length === 4, 'jaws only: one rectangular aperture');
}
const M = BL.missions;
if (M) {
  for (const id of ['machines-lateral', 'machines-field', 'machines-arc', 'ct-tumour3d']) ok(!!M.get(id), 'mission ' + id + ' is registered');
  ok(M.get('machines-arc').title.length <= 48 && M.get('machines-field').title.length <= 48 && M.get('ct-tumour3d').title.length <= 48, 'mission titles are at most 48 characters');
  M.reset();
  M.start('machines-lateral'); app.pump(3);
  app.fire('#view', 'keydown'); // a mission credits nothing until the trainee has acted after Start: one trusted key press stands for that
  ok(BL.machlab.state && BL.machlab.state.view === 'room', 'starting the lateral mission opens the room');
  BL.machlab.roomSet({ g: 90 }); await app.until(() => M.state('machines-lateral').done, 3000);
  ok(M.state('machines-lateral').done && M.state('machines-lateral').stars === 3, 'gantry 90° with collimator and couch at 0°: the lateral mission, 3 stars', M.state('machines-lateral').stars);
  M.start('machines-arc'); app.pump(3);
  app.fire('#view', 'keydown'); // a mission credits nothing until the trainee has acted after Start: one trusted key press stands for that
  ok(BL.machlab.roomState().room.t === 90 && !!BL.machlab.roomState().hit, 'the arc mission starts at couch 90° with the head against the couch');
  BL.machlab.roomSet({ t: 45 }); BL.machlab.roomPlay();
  ok(/collision/i.test(BL.machlab.roomState().status) && !M.state('machines-arc').done, 'at couch 45° the arc stops before the collision and the mission is not met');
  const lim = BL.machlab.room.arcLimit(); BL.machlab.roomSet({ t: Math.floor(lim), g: 100 }); BL.machlab.roomPlay();
  ok(M.state('machines-arc').done && M.state('machines-arc').stars === 3, 'at couch ' + Math.floor(lim) + '° the arc runs clear: 3 stars', JSON.stringify(M.state('machines-arc')));
  M.start('machines-field'); app.pump(3);
  app.fire('#view', 'keydown'); // a mission credits nothing until the trainee has acted after Start: one trusted key press stands for that
  { const R = BL.machlab.room, st = BL.machlab.roomState().room, f = R.fieldCover(st); BL.machlab.roomSet({ c: f.bestC }); const need = R.fieldCover(BL.machlab.roomState().room).need;
    BL.machlab.roomSet({ fx: Math.ceil(need[0] * 2) / 2, fy: Math.ceil(need[1] * 2) / 2 }); await app.until(() => M.state('machines-field').done, 3000);
    ok(M.state('machines-field').done && M.state('machines-field').stars >= 2, 'collimator lined up and the jaws closed in: the field mission, ' + M.state('machines-field').stars + ' stars'); }
  M.stop();
}

// ---- 6. the planning system: the shells are the calculated slice repeated, the prediction reveals the hot spot
{
  app.visit('tps-opposed'); app.pump(2);
  app.input('#tps-3d-predict-input', '110'); app.click('#tps-3d-predict-lock');
  app.click('#tps-calc'); await app.until(() => BL.tps.current() && BL.tps.current().done && /measured/i.test(app.text('#tps-3d-predict-result')), 20000);
  const r = BL.tps.current(), st = BL.tps.state(), k = BL.tps.normK(r); let mx = 0; for (let i = 0; i < r.dose.length; i++) mx = Math.max(mx, r.dose[i] * k);
  const pct = 100 * mx / st.rx.dose, txt = app.text('#tps-3d-predict-result');
  ok(/You said 110/.test(txt) && txt.indexOf(pct.toFixed(0)) >= 0, 'the prediction is revealed against the slice’s hottest dose, ' + pct.toFixed(1) + '% of the prescription', txt.slice(0, 80));
  const mm = BL.tps3d.meshes(r, st), G2 = r.grid, L = BL.tps3d.LEN;
  ok(mm.levels.length === st.levels.length && mm.levels.every(x => x[1].idx.length > 0), 'a surface for every isodose level');
  for (const [lv, mesh] of mm.levels.filter(x => x[0] === 50 || x[0] === 95)) {
    let zOk = true; for (let i = 2; i < mesh.pos.length; i += 3) if (Math.abs(Math.abs(mesh.pos[i]) - L / 2) > 1e-4) zOk = false;
    const segs = BL.tps.isolines(Float32Array.from(r.dose, x => x * k), G2, lv * mm.ref / 100); let per = 0; for (let i = 0; i < segs.length; i += 4) per += Math.hypot(segs[i + 2] - segs[i], segs[i + 3] - segs[i + 1]);
    ok(zOk, lv + '% surface: every vertex at the two ends of the ' + L + ' cm length (the slice repeated, nothing invented between)');
    near(G.meshArea(mesh) / L / per, 1, 0.02, lv + '% surface: its area over its length equals the perimeter of the 2D isodose line');
  }
}

// ---- 7. CT: the volume is the phantom at the model's CT numbers; the mission
{
  const C = BL.ct, vol = C.volume({ phantom: 'thorax', kvp: 120, filt: 8, sfov: 40 });
  const at = (x, y, z) => vol.v[Math.floor((x - vol.x0) / vol.dx) + vol.nx * (Math.floor((y - vol.y0) / vol.dy) + vol.ny * Math.floor((z - vol.z0) / vol.dz))];
  near(at(-7.5, 1, 0.05), C.expectedHU('muscle', 120, 8, 20), 0.5, 'the voxel at the tumour centre has the model’s CT number for muscle-like tissue');
  near(at(-7.5, 1, 2.6), C.expectedHU('lung', 120, 8, 20), 0.5, 'the tumour is a sphere: 2.6 cm along the couch the voxel is lung');
  near(at(-7.5, 1, -2.6), C.expectedHU('lung', 120, 8, 20), 0.5, '... and 2.6 cm the other way');
  ok(at(19.5, 19.5, 0) < -2000, 'outside the phantom the volume is left out (below any window)');
  const vp = C.volume({ phantom: 'partial', sfov: 25 }), atp = (x, y, z) => vp.v[Math.floor((x - vp.x0) / vp.dx) + vp.nx * (Math.floor((y - vp.y0) / vp.dy) + vp.ny * Math.floor((z - vp.z0) / vp.dz))];
  ok(atp(-4, 0, -1) > 1000 && Math.abs(atp(-4, 0, 1) - C.expectedHU('water', 120, 8, 20)) < 1, 'a rod that ends: bone before its end at 0.2 cm, water beyond');
  if (M) {
    M.reset(); BL.store.set('ct3d', { mode: 'composite', clip: 'transverse', pos: 0, slab: true });
    M.start('ct-tumour3d'); await app.until(() => { const v = C.state(); return v && !v.job && v.img; }, 60000);
    ok(C.state().st.phantom === 'thorax', 'the CT mission opens the thorax');
    app.click('#ct-win-soft'); app.pump(2);
    ok(M.state('ct-tumour3d').done && M.state('ct-tumour3d').stars === 2, 'soft-tissue window, composite, cut through the tumour: the mission with 2 stars', JSON.stringify(M.state('ct-tumour3d')));
    app.click('#ct-3d-mode-mip'); app.pump(1); app.click('#ct-3d-mode-composite'); app.pump(1);
    ok(M.state('ct-tumour3d').stars === 3, 'after comparing with a maximum intensity projection: 3 stars');
    M.stop();
  }
}

// ---- 8. the particle lab: the engine's tracks and what they show
{
  const P = BL.particles;
  const jp = P.trackJob({ kind: 'p', E: 150, nTrack: 60, nDose: 0, seed: 5 }).run(), sp = jp.stats();
  near(sp.medianStop, sp.csda, 0.5, '150 MeV protons: the median stopping depth of the traced tracks is the table range (' + sp.medianStop.toFixed(2) + ' against ' + sp.csda.toFixed(2) + ' cm)');
  ok(Array.from(jp.segs()).every((x, i) => i % 6 !== 0 || x === 2), 'a proton beam traces protons only (the engine follows no neutrons or gammas)');
  const je = P.trackJob({ kind: 'e', E: 12, nTrack: 60, nDose: 0, seed: 5 }).run(), se = je.stats();
  ok(se.deepest > 0.4 * 12 && se.deepest < 0.65 * 12, '12 MeV electrons: the deepest primary reaches ' + se.deepest.toFixed(2) + ' cm (about E/2 cm)');
  ok(Array.from(je.segs()).some((x, i) => i % 6 === 0 && x === 0), 'electrons make bremsstrahlung photons, traced too');
  const jg = P.trackJob({ kind: 'g', E: 6, nTrack: 300, nDose: 0, seed: 5 }).run(), sg = jg.stats(), ex = Math.exp(-20 * sg.mu), sd = Math.sqrt(ex * (1 - ex) / sg.nPhot);
  ok(Math.abs(sg.cross - ex) < 3 * sd, '6 MeV photons: ' + (100 * sg.cross).toFixed(1) + '% cross 20 cm without interacting, e^(-20 mu) = ' + (100 * ex).toFixed(1) + '% (within 3 SD)');
  app.visit('particles-tracks'); app.pump(2);
  app.click('#pt-tr-kind-p'); app.input('#pt-tr-predict-input', '16'); app.click('#pt-tr-predict-lock');
  app.click('#pt-tr-run'); await app.until(() => /Done/.test(app.text('#pt-tr-status')), 60000);
  ok(/You said 16/.test(app.text('#pt-tr-predict-result')) && /Median stopping depth/.test(app.text('#pt-tr-tiles')), 'the tracks page reveals the prediction against the median stopping depth');
  app.click('#pt-tab-bragg'); app.pump(2); app.click('#pt-tab-tracks'); app.pump(2);
  ok(app.document.querySelectorAll('.wb-stage-foot').length === 1, 'changing tab leaves one status line under the stage, not one for each visit');
}
app.visit('home');
ok(errs() === 0, 'no error logged anywhere (' + app.errors.length + ' load or page errors, ' + app.consoleErrors.length + ' console errors)', app.consoleErrors.slice(0, 2).join(' | '));

// ---- 9. the post path's maths: the tone curve, the shadow kernel, instance packing, the switches
{
  const T = G.tonemap, K = G.TONE_KNEE;
  let idMax = 0;
  for (let i = 0; i <= 200; i++) for (const hue of [[1, 1, 1], [1, 0.4, 0.1], [0.2, 0.5, 1], [0, 1, 0]]) {
    const s = K * i / 200, c = hue.map(x => x * s), o = T(c);
    for (let k = 0; k < 3; k++) idMax = Math.max(idMax, Math.abs(o[k] - c[k]));
  }
  ok(idMax < 1e-12, 'tone curve: the identity while the brightest channel is at or below the knee (' + K + '); largest change ' + idMax);
  let mono = true, bounded = true, prev = [0, 0, 0], cont = 0;
  for (const hue of [[1, 1, 1], [1, 0.62, 0.2], [0.3, 0.6, 1]]) {
    prev = [0, 0, 0];
    for (let i = 1; i <= 4000; i++) {
      const s = i / 200, o = T(hue.map(x => x * s));
      for (let k = 0; k < 3; k++) { if (o[k] < prev[k] - 1e-12) mono = false; if (o[k] > 1 + 1e-12 || o[k] < 0) bounded = false; }
      prev = o;
    }
    const a = T(hue.map(x => x * K)), b = T(hue.map(x => x * (K + 1e-6)));
    cont = Math.max(cont, Math.max(...[0, 1, 2].map(k => Math.abs(b[k] - a[k]))) / 1e-6);
  }
  ok(mono, 'tone curve: every channel rises (or holds) as the light gets brighter, up to 20 times white');
  ok(bounded, 'tone curve: never above 1 nor below 0');
  ok(cont < 1.001, 'tone curve: meets the identity with the same slope at the knee (slope ' + cont.toFixed(4) + ')');
  const w1 = T([1, 1, 1])[0], core = T([6, 3, 1]);
  ok(w1 > 0.94 && w1 < 0.96, 'tone curve: white (1.0) shows at ' + w1.toFixed(3) + ' (display ' + Math.round(255 * Math.pow(w1, 1 / 2.2)) + ' of 255)');
  ok(core[0] > 0.98 && core[2] / core[0] > 1 / 6 + 0.05, 'tone curve: an overbright amber core leans towards white (' + core.map(x => x.toFixed(3)).join(', ') + ')');
  const pd = G.poisson(16, 7);
  let dmin = Infinity, rmax = 0, cx = 0, cy = 0;
  for (let i = 0; i < pd.length; i++) { rmax = Math.max(rmax, Math.hypot(pd[i][0], pd[i][1])); cx += pd[i][0] / 16; cy += pd[i][1] / 16; for (let j = 0; j < i; j++) dmin = Math.min(dmin, Math.hypot(pd[i][0] - pd[j][0], pd[i][1] - pd[j][1])); }
  ok(pd.length === 16 && rmax <= 1, 'shadow kernel: 16 points inside the unit disc (farthest ' + rmax.toFixed(3) + ')');
  ok(dmin > 0.3, 'shadow kernel: no two points closer than 0.3 (closest ' + dmin.toFixed(3) + ')');
  ok(Math.hypot(cx, cy) < 0.15, 'shadow kernel: centred (centroid ' + Math.hypot(cx, cy).toFixed(3) + ' from the middle)');
  ok(JSON.stringify(G.poisson(16, 7)) === JSON.stringify(pd), 'shadow kernel: the same points every time');
  const I1 = G.instanceData({ positions: [[1, 2, 3], [4, 5, 6]], scales: [2, 3], colors: ['#ff0000', [0, 0, 1]] });
  ok(I1.n === 2 && I1.mat.length === 32 && I1.mat[12] === 1 && I1.mat[13] === 2 && I1.mat[14] === 3 && I1.mat[28] === 4 && I1.mat[0] === 2 && I1.mat[5] === 2 && I1.mat[16] === 3 && I1.mat[26] === 3 && I1.mat[15] === 1 && I1.mat[31] === 1, 'instances: positions and one scale each pack into column-major matrices');
  ok(I1.col.length === 8 && near0(I1.col[0] - 1) && I1.col[1] === 0 && near0(I1.col[6] - 1) && I1.col[3] === 1, 'instances: colours (any form col() takes) become linear RGB with a = 1');
  const I2 = G.instanceData({ positions: new Float32Array([0, 0, 0, 1, 1, 1, 2, 2, 2]), scales: new Float32Array([1, 2, 3, 4, 5, 6, 7, 8, 9]) });
  ok(I2.n === 3 && I2.mat[16] === 4 && I2.mat[21] === 5 && I2.mat[26] === 6 && I2.col === null, 'instances: flat arrays and per-axis scales; no colours means none');
  const M3 = new Float32Array(48); M3.set(m4.T(7, 8, 9), 16);
  const I3 = G.instanceData({ matrices: M3, colors: new Float32Array([0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]) });
  ok(I3.n === 3 && I3.mat[28] === 7 && I3.mat !== M3 && Math.abs(I3.col[4] - 0.4) < 1e-7 && I3.col[7] === 1, 'instances: matrices are copied as given; a Float32Array of colours is taken as linear');
  ok(G.urlFlag('?glbasic', 'glbasic') && G.urlFlag('?fps&glbasic', 'glbasic') && !G.urlFlag('?glbasics', 'glbasic') && !G.urlFlag('?x=glbasic', 'glbasic') && !G.urlFlag('', 'glbasic'), 'the ?glbasic switch: a whole word after ? or &');
  ok(G.basic === false && G.meterOn === false, 'no switch in the address here: not forced to the 8-bit path, no meter');
  ok(G.pickPath(true, false, { samples: 4 }) === 'hdr' && G.pickPath(true, true, { samples: 4 }) === 'basic' && G.pickPath(true, false, null) === 'basic' && G.pickPath(false, false, { samples: 4 }) === 'none', 'path choice: HDR with float buffers; 8-bit when forced or without them; none without WebGL 2');
  ok(G.postCaps() === null, 'no WebGL here: the post path reports no capability and nothing throws');
  ok(G.meter(true) === true && G.meter(false) === false, 'meter(on) switches the frame-time overlay without a view');
}
function near0(x) { return Math.abs(x) < 1e-6; }

// ---- 9b. scene access (src/gl_scene.js): the pure maths of picking, the recording type, and the fallback without a view
{
  const nr = (a, b, tol, msg) => near(a, b, tol, msg);
  // ray against a triangle: from the front, from behind (both faces count), a miss, parallel, and behind the origin
  const A = [0, 0, 0], B = [1, 0, 0], C = [0, 1, 0];
  nr(G.rayTri([0.25, 0.25, 5], [0, 0, -1], A, B, C), 5, 1e-9, 'ray-triangle: hit from the front at 5');
  nr(G.rayTri([0.25, 0.25, -3], [0, 0, 1], A, B, C), 3, 1e-9, 'ray-triangle: a hit from behind counts (both faces)');
  ok(G.rayTri([2, 2, 5], [0, 0, -1], A, B, C) === -1, 'ray-triangle: a miss outside the triangle');
  ok(G.rayTri([0.8, 0.8, 5], [0, 0, -1], A, B, C) === -1, 'ray-triangle: a miss beyond the hypotenuse');
  ok(G.rayTri([0.25, 0.25, 5], [1, 0, 0], A, B, C) === -1, 'ray-triangle: parallel to the plane is a miss');
  ok(G.rayTri([0.25, 0.25, 5], [0, 0, 1], A, B, C) === -1, 'ray-triangle: the triangle behind the origin is a miss');
  const dd = v3.norm([0.1, -0.05, -1]), tt = G.rayTri([0.2, 0.3, 4], dd, A, B, C);
  nr(Math.abs(4 + tt * dd[2]), 0, 1e-9, 'ray-triangle: an oblique ray lands in the plane of the triangle');
  // ray against a box
  const bx = G.rayAABB([-5, 0, 0], [1, 0, 0], [-1, -1, -1], [1, 1, 1]);
  ok(bx && Math.abs(bx[0] - 4) < 1e-9 && Math.abs(bx[1] - 6) < 1e-9, 'ray-box: enters at 4 and leaves at 6', JSON.stringify(bx));
  ok(G.rayAABB([-5, 3, 0], [1, 0, 0], [-1, -1, -1], [1, 1, 1]) === null, 'ray-box: a miss above the box');
  ok(G.rayAABB([5, 0, 0], [1, 0, 0], [-1, -1, -1], [1, 1, 1]) === null, 'ray-box: a box behind the origin is a miss');
  const inb = G.rayAABB([0, 0, 0], [0, 1, 0], [-1, -1, -1], [1, 1, 1]);
  ok(inb && inb[0] === 0 && Math.abs(inb[1] - 1) < 1e-9, 'ray-box: from inside, in at 0 and out at 1');
  // screen to ray and back: a point projected with the view-projection matrix is found again on its ray
  {
    const cam = { target: [3, -2, 5], dist: 90, yaw: 37, pitch: 22 }, eye = G.orbitEye(cam), W = 800, H = 500;
    const view = m4.lookAt(eye, cam.target, [0, 1, 0]), proj = m4.persp(34 * Math.PI / 180, W / H, 5, 400), vp = m4.mul(proj, view), ivp = m4.inv(vp);
    let worst = 0, worstPx = 0;
    for (const p of [[3, -2, 5], [10, 4, -8], [-15, 9, 20], [0, 0, 0], [25, -10, 12]]) {
      const q = G.projectVP(vp, p, W, H); ok(q[3] === true && q[2] > 0, 'projectVP: ' + p + ' is in front of the camera');
      const ray = G.screenRay(ivp, q[0], q[1], W, H), rel = v3.sub(p, ray.o), along = v3.dot(rel, ray.d), off = v3.len(v3.sub(rel, v3.scale(ray.d, along)));
      worst = Math.max(worst, off); worstPx = Math.max(worstPx, Math.hypot(...G.projectVP(vp, v3.add(ray.o, v3.scale(ray.d, along)), W, H).slice(0, 2).map((x, i) => x - q[i])));
    }
    ok(worst < 1e-2, 'screen-to-ray: each point projected to the screen lies on its pixel\'s ray (largest miss ' + worst.toExponential(2) + ' cm)');
    ok(worstPx < 1e-2, 'screen-to-ray: the ray\'s point projects back to the same pixel (largest ' + worstPx.toExponential(2) + ' px)');
    const mid = G.screenRay(ivp, W / 2, H / 2, W, H), toT = v3.norm(v3.sub(cam.target, eye));
    ok(v3.len(v3.sub(mid.d, toT)) < 1e-4, 'screen-to-ray: the centre pixel looks at the camera\'s target');
    ok(G.projectVP(vp, v3.add(eye, v3.scale(v3.sub(eye, cam.target), 1)), W, H)[3] === false, 'projectVP: a point behind the camera is not in front');
    // the same as the view's own project(): the camera now (V.matrices) and the one drawn agree because both come from camMats
    for (const k of [[30, 10], [60, 45], [-20, 80], [0, 0], [200, -30]]) { const a = G.viewAngles(v3.sub(G.orbitEye({ target: [0, 0, 0], dist: 7, yaw: k[0], pitch: k[1] }), [0, 0, 0])); nr(a.yaw, ((k[0] + 180) % 360 + 360) % 360 - 180, 1e-6, 'viewAngles: yaw ' + k[0]); nr(a.pitch, k[1], 1e-6, 'viewAngles: pitch ' + k[1]); }
  }
  // the nodes: a box mesh moved and scaled; a weak object, a translucent one with a front object behind it, a line
  {
    const box = G.geo.box(2, 2, 2), mk = (id, z, extra) => Object.assign({ kind: 'mesh', data: box, M: m4.T(0, 0, z), visible: true, alpha: 1, layer: 'both', mat: { pick: { id: id } } }, extra || {});
    const o = [0, 0, 5], d = [0, 0, -1];
    const a = mk('a', -10), hits = G.pickHits([a], o, d);
    ok(hits.length === 1 && Math.abs(hits[0].t - 14) < 1e-6, 'pickHits: the box 10 behind the origin plane is hit at its near face (t = 14)', hits[0] && hits[0].t);
    ok(G.pickHits([mk('a', -10, { visible: false })], o, d).length === 0 && G.pickHits([mk('a', -10, { layer: 'inset' })], o, d).length === 0 && G.pickHits([mk('a', -10, { mat: {} })], o, d).length === 0, 'pickHits: hidden, inset-only and unmarked nodes are not picked');
    ok(G.pickHits([mk('a', -10, { M: m4.T(20, 0, -10) })], o, d).length === 0, 'pickHits: a box beside the ray is not hit');
    const sc = mk('s', 0, { M: m4.chain(m4.T(0, 0, -10), m4.S(2, 2, 2), m4.RY(0.7)) }), hs = G.pickHits([sc], o, d);
    ok(hs.length === 1 && Math.abs(hs[0].t - (15 - 2 / Math.cos(0.7))) < 1e-4, 'pickHits: a scaled and turned box is hit through its inverse matrix (t = 15 - 2/cos 0.7)', hs[0] && hs[0].t);
    const near1 = mk('near', -4), far1 = mk('far', -10);
    ok(G.pickChoose(G.pickHits([far1, near1], o, d)).id === 'near', 'pickChoose: the nearest object wins');
    const weak = mk('beam', -4); weak.mat.pick.weak = true;
    ok(G.pickChoose(G.pickHits([weak, far1], o, d)).id === 'far', 'pickChoose: a weak object (the beam) yields to anything else the ray meets');
    ok(G.pickChoose(G.pickHits([weak], o, d)).id === 'beam', 'pickChoose: a weak object is picked where nothing else is');
    const glass = mk('glass', -4, { alpha: 0.5 }), inner = mk('inner', -10); inner.mat.pick.front = true;
    ok(G.pickChoose(G.pickHits([glass, inner], o, d)).id === 'inner', 'pickChoose: a translucent object is looked through to a front object behind it');
    ok(G.pickChoose(G.pickHits([glass, far1], o, d)).id === 'glass', 'pickChoose: without a front object the translucent one is still the nearest');
    ok(G.pickChoose([]) === null, 'pickChoose: nothing hit is null');
    // lines: the pointer within 7 px of a segment, in screen space
    const s = G.segs(); s.add([-1, 0, -10], [1, 0, -10], [1, 1, 1], 1, 2);
    const ln = { kind: 'lines', data: s.done(), M: m4.id(), visible: true, layer: 'both', mat: { pick: { id: 'ln' } } };
    const project = p => [p[0] * 10 + 100, 100 - p[1] * 10, 1, true];
    ok(G.pickHits([ln], o, d, { px: [100, 103], tol: 7, project: project }).length === 1, 'pickHits: a line is hit when the pointer is 3 px from it');
    ok(G.pickHits([ln], o, d, { px: [100, 130], tol: 7, project: project }).length === 0, 'pickHits: a line is not hit 30 px away');
    ok(G.pickHits([ln], o, d, { px: [130, 100], tol: 7, project: project }).length === 0, 'pickHits: nor beyond the end of the segment');
    const tl = time => Object.assign({}, ln, { mat: { pick: { id: 'ln' }, timed: true, time: time } });
    ok(G.pickHits([tl(1)], o, d, { px: [100, 100], tol: 7, project: project }).length === 1 && G.pickHits([tl(-1)], o, d, { px: [100, 100], tol: 7, project: project }).length === 0, 'pickHits: a timed line is picked only once its segment has started to be drawn');
    const b1 = G.nodeBounds(a); ok(b1 && Math.abs(b1.lo[2] + 11) < 1e-3 && Math.abs(b1.hi[2] + 9) < 1e-3, 'nodeBounds: the box in the world, z from -11 to -9', JSON.stringify(b1));
  }
  // the recording type: vp9, then vp8, then mp4 (avc1), whatever the browser says it can do
  {
    const sup = list => t => list.indexOf(t) >= 0;
    ok(G.pickMime(sup(['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/mp4;codecs=avc1'])).mime === 'video/webm;codecs=vp9', 'recording type: vp9 is preferred');
    ok(G.pickMime(sup(['video/webm;codecs=vp8', 'video/mp4;codecs=avc1'])).mime === 'video/webm;codecs=vp8', 'recording type: vp8 when there is no vp9');
    const mp = G.pickMime(sup(['video/mp4;codecs=avc1']));
    ok(mp && mp.mime === 'video/mp4;codecs=avc1' && mp.ext === 'mp4', 'recording type: mp4 (avc1) when it is all there is, saved with .mp4');
    ok(G.pickMime(sup([])) === null, 'recording type: none supported is null');
    ok(G.pickMime(() => { throw new Error('no'); }) === null, 'recording type: a throwing check counts as not supported');
    ok(G.pickMime(sup(['video/webm;codecs=vp9'])).ext === 'webm', 'recording type: .webm for webm');
  }
  // without WebGL there is no view, so no list, no presets, no clip button, and nothing throws
  ok(G.canRecord() === false, 'no MediaRecorder in the Node stand-in: canRecord() is false');
  ok(app.document.querySelector('.gl-objs') === null && app.document.querySelector('.gl-presets') === null && app.document.querySelector('.gl-rec') === null, 'without WebGL the pages show no object list, viewpoints or clip button');
  ok(G.views.length === 0, 'without WebGL no view is open');
  for (const r of ['machines-room', 'particles-tracks']) { const e0 = errs(); try { app.visit(r); app.pump(3); app.visit('machines'); } catch (e) { ok(false, '#' + r + ' opens without WebGL (scene access)', e.message); } ok(errs() === e0, '#' + r + ' opens without WebGL (scene access) and logs no error'); }
}

// ---- 10. in a real browser (Edge or Chrome, if found): colour-mapped data shows exactly the colour of its colour bar on both
// paths, even beside a bright glowing beam; a patch of the same colour that is not marked as data shows what the mask prevents
{
  const { spawnSync } = await import('node:child_process');
  const run = () => spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--browser'], { cwd: join(here, '..'), encoding: 'utf8', timeout: 240000 });
  let r = run();
  if (r.status !== 0 && /timed out|ETIMEDOUT/i.test(String(r.error || '') + r.stdout)) r = run();      // a busy machine: once more
  for (const line of String(r.stdout || '').split('\n')) if (line.trim() && !/^browser checks:/.test(line)) console.log(line);
  const m = /browser checks: (\d+) of (\d+) passed/.exec(r.stdout || '');
  n += m ? +m[2] : 1; if (!m) { fails++; console.log('FAIL  the browser checks did not finish  (' + (r.error ? r.error.message : 'exit ' + r.status) + ' ' + String(r.stderr || '').slice(0, 300) + ')'); } else fails += +m[2] - +m[1];
}
async function browserColourCheck() {
  let B;
  try { B = await import('./browser.mjs'); } catch (e) { console.log('skip  the browser colour check: tools/browser.mjs is not usable (' + e.message + ')'); return; }
  if (!B.findBrowser()) { console.log('skip  the browser colour check: no Edge or Chrome found'); return; }
  const { statSync, existsSync } = await import('node:fs');
  const { spawnSync } = await import('node:child_process');
  const page = join(here, '..', 'beamline-lab.html');
  const newest = ['gl.js', 'gl_scene.js', 'ui.js', 'core.js', 'mods/machines.js', 'mods/particles_3d.js'].map(f => statSync(join(here, '..', 'src', f)).mtimeMs).reduce((a, b) => Math.max(a, b), 0);
  if (!existsSync(page) || statSync(page).mtimeMs < newest) spawnSync(process.execPath, [join(here, '..', 'build.mjs')], { cwd: join(here, '..'), stdio: 'ignore' });
  let S;
  try {
    S = await B.launch({ width: 1000, height: 800, dpr: 1 });
    for (const q of ['', 'glbasic']) {
      await S.open(page + (q ? '?' + q : ''), '');
      if (!(await S.eval('!!(BL.gl && BL.gl.supported())'))) { console.log('skip  the browser colour check' + (q ? ' (?' + q + ')' : '') + ': the page reports no WebGL 2'); continue; }
      const r = await S.eval(`(() => {
        const G = BL.gl, box = document.createElement('div');
        box.style.cssText = 'position:fixed;left:0;top:0;width:900px;z-index:99999;background:#000';
        document.body.appendChild(box);
        const v = G.view(box, { id: 't-colour-view', aspect: 0.5, minH: 300, maxH: 600, radius: 30, hint: false, vignette: 0, camera: { target: [2, 0, 0], dist: 62, yaw: 0, pitch: 89, fov: 40, maxPitch: 89.5 } });
        const maps = ['dose', 'hot'], cols = 9, out = [];
        maps.forEach((name, row) => {
          const f = BL.ui.colormap(name), z = row === 0 ? -5 : 5;
          for (let i = 0; i < cols; i++) { const c = f(i / (cols - 1)), x = -16 + 4 * i; v.mesh(G.geo.plane(3.2, 3.2), { mode: 'flat', color: c, data: true, transform: G.m4.T(x, 0, z) }); out.push({ map: name, t: i / (cols - 1), want: c, p: [x, 0, z] }); }
        });
        const ctl = BL.ui.colormap('dose')(0.5);
        v.mesh(G.geo.plane(3.2, 3.2), { mode: 'flat', color: ctl, transform: G.m4.T(20, 0, -5) });
        // the beam: a glowing volume between the rows and bright glowing lines on top of each other (well over white)
        v.mesh(G.geo.cylinder(1.2, 1.2, 44, 32), { mode: 'glow', color: '--lamp', alpha: 1, transform: G.m4.chain(G.m4.T(2, 0.5, 0), G.m4.RZ(Math.PI / 2)) });
        const s = G.segs(), lamp = G.col('--lamp'); for (let k = 0; k < 6; k++) s.add([-20, 0.6, 0], [24, 0.6, 0], lamp, 1, 10);
        v.lines(s.done(), { add: true, glow: 1 });
        v.renderNow();
        const k = v.dpr, pts = out.map(o => { const q = v.project(o.p); return [Math.round(q[0] * k), Math.round(q[1] * k)]; });
        const cq = v.project([20, 0, -5]);
        return { idx: G.views.indexOf(v), path: v.path(), w: v.canvas.width, h: v.canvas.height, out: out, pts: pts, ctl: { want: ctl, px: [Math.round(cq[0] * k), Math.round(cq[1] * k)] }, beam: (q => [Math.round(q[0] * k), Math.round(q[1] * k)])(v.project([2, 0.5, 0])) };
      })()`);
      const px = await S.canvasPixels(r.idx, 0, 0, r.w, r.h), at = (x, y) => { const o = 4 * (y * px.width + x); return [px.data[o], px.data[o + 1], px.data[o + 2]]; };
      let worst = 0, where = '';
      r.out.forEach((o, i) => {
        const [x, y] = r.pts[i];
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
          const got = at(x + dx, y + dy), d = Math.max(...[0, 1, 2].map(c => Math.abs(got[c] - o.want[c])));
          if (d > worst) { worst = d; where = o.map + ' at ' + o.t.toFixed(3) + ': got ' + got.join(',') + ', colour bar ' + o.want.join(','); }
        }
      });
      const beam = at(r.beam[0], r.beam[1]), ctlGot = at(r.ctl.px[0], r.ctl.px[1]), ctlD = Math.max(...[0, 1, 2].map(c => Math.abs(ctlGot[c] - r.ctl.want[c])));
      const label = q ? '?' + q + ' (the 8-bit path)' : 'the default path (' + r.path + ')';
      ok(r.path === (q ? 'basic' : r.path), label + ': the view takes the path asked for', r.path);
      ok(beam[0] > 150, label + ': the beam is drawn and bright (' + beam.join(',') + ')');
      ok(worst <= 2, label + ': every patch of the dose and hot maps shows its colour-bar colour within 2/255 beside the glowing beam', where);
      console.log('      browser colour check, ' + label + ': ' + r.out.length + ' patches, largest difference ' + worst + '/255; an unmarked patch of the same colour differs by ' + ctlD + '/255' + (where ? ' (worst: ' + where + ')' : ''));
      const er = S.errors().filter(e => /BL\.gl|shader|WebGL|GL_/i.test(e));
      ok(er.length === 0, label + ': no shader or WebGL message in the console', er.slice(0, 2).join(' | '));
    }
  } catch (e) { ok(false, 'the browser colour check ran', e.message); }
  finally { if (S) await S.close(); }
}
// ---- 11. in a real browser: scene access (picking and its highlight, the object list, viewpoints, clips) on the room and the tracks
async function browserSceneCheck() {
  let B;
  try { B = await import('./browser.mjs'); } catch (e) { return; }
  if (!B.findBrowser()) { console.log('skip  the scene access checks: no Edge or Chrome found'); return; }
  const { existsSync, statSync } = await import('node:fs');
  const page = join(here, '..', 'beamline-lab.html');
  if (!existsSync(page)) { console.log('skip  the scene access checks: no built page'); return; }
  // the pointer, as a script: a mouse move over a pixel of the canvas, a click, a drag
  const lib = `window.__t = {
    v: () => BL.gl.views[0],
    fire(type, x, y, o) { const v = this.v(), r = v.canvas.getBoundingClientRect(); v.canvas.dispatchEvent(new PointerEvent(type, Object.assign({ clientX: r.left + x, clientY: r.top + y, pointerType: 'mouse', pointerId: 1, buttons: 0, button: 0, bubbles: true }, o || {}))); },
    hover(x, y) { this.fire('pointermove', x, y); return new Promise(r => setTimeout(r, 120)); },
    click(x, y) { this.fire('pointerdown', x, y, { buttons: 1 }); this.fire('pointerup', x, y); },
    drag(x, y, dx) { this.fire('pointerdown', x, y, { buttons: 1 }); this.fire('pointermove', x + dx / 2, y, { buttons: 1 }); this.fire('pointermove', x + dx, y, { buttons: 1 }); this.fire('pointerup', x + dx, y); },
    px(id) { const v = this.v(), o = v.objectsInfo().find(x => x.id === id), q = v.project(o.position); return q; },
    patch(x, y) { const v = this.v(); v.renderNow(); const k = v.dpr, c = document.createElement('canvas'); c.width = 15; c.height = 15; const g = c.getContext('2d'); g.drawImage(v.canvas, Math.round(x * k) - 7, Math.round(y * k) - 7, 15, 15, 0, 0, 15, 15); return Array.from(g.getImageData(0, 0, 15, 15).data); }
  };
  window.__saved = []; BL.save = (f, b, m) => { window.__saved.push({ f: f, size: b.size, type: b.type }); return Promise.resolve(true); };`;
  const diff = (a, b) => { let s = 0; for (let i = 0; i < a.length; i += 4) s += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]); return s; };
  let S;
  try {
    // ---------------- the room, on the default path and on the 8-bit path
    for (const q of ['', 'glbasic']) {
      const label = 'room' + (q ? ' (?' + q + ', the 8-bit path)' : '');
      S = await B.launch({ width: 1280, height: 1000, dpr: 1 });
      await B.openView(S, page, 'machines-room', { query: q });
      if (!(await S.eval('!!(BL.gl && BL.gl.supported())'))) { console.log('skip  the scene access checks: no WebGL 2'); await S.close(); S = null; return; }
      await S.eval(lib);
      const info = JSON.parse(await S.eval('JSON.stringify(__t.v().objectsInfo())'));
      const ids = info.map(o => o.id);
      ok(['gantry', 'head', 'couch', 'phantom', 'target', 'beam', 'lasers', 'field'].every(id => ids.includes(id)), label + ': the scene lists gantry, collimator head, couch, phantom, target, beam, lasers and light field', ids.join(','));
      ok(info.find(o => o.id === 'gantry').state === 'angle 0° (IEC 61217)' && /^beam off/.test(info.find(o => o.id === 'beam').state), label + ': each entry carries live state (gantry angle, beam off)');
      // hover: the head's centre, projected, with a mouse move there
      const q1 = await S.eval('__t.px("head")'), before = await S.eval('__t.patch(' + q1[0] + ',' + q1[1] + ')');
      await S.eval('__t.hover(' + q1[0] + ',' + q1[1] + ')');
      ok((await S.eval('__t.v().hovered()')) === 'head', label + ': a pointer move over the collimator head\'s centre makes it the hovered object');
      const after = await S.eval('__t.patch(' + q1[0] + ',' + q1[1] + ')');
      ok(diff(before, after) > 120, label + ': hovering lifts the head\'s pixels (summed difference ' + diff(before, after) + ')');
      await S.eval('__t.v().canvas.dispatchEvent(new PointerEvent("pointerleave"))');
      ok((await S.eval('__t.v().hovered()')) === null, label + ': leaving the canvas clears the hover');
      if (q) { await S.close(); S = null; continue; }
      const q2 = await S.eval('__t.px("couch")');
      await S.eval('__t.hover(' + q2[0] + ',' + q2[1] + ')');
      ok((await S.eval('__t.v().hovered()')) === 'couch', label + ': and over the couch');
      // click selects; a drag that moves the camera is not a click
      await S.eval('__t.click(' + q1[0] + ',' + q1[1] + ')');
      ok((await S.eval('__t.v().selected()')) === 'head', label + ': a click selects the head');
      const cam0 = await S.eval('JSON.stringify([__t.v().cam.yaw, __t.v().cam.pitch])');
      await S.eval('__t.drag(' + q2[0] + ',' + q2[1] + ', 60)');
      ok((await S.eval('__t.v().selected()')) === 'head' && (await S.eval('JSON.stringify([__t.v().cam.yaw, __t.v().cam.pitch])')) !== cam0, label + ': a drag that turns the camera does not select what it started on');
      await S.eval('__t.click(30, 30)');
      ok((await S.eval('__t.v().selected()')) === null, label + ': a click on nothing clears the selection');
      await S.eval('__t.v().reset(false)');
      // the list in the page
      ok(await S.eval('!!document.querySelector("details.gl-objs") && document.querySelector("details.gl-objs").open === false'), label + ': the object list is there and collapsed');
      ok((await S.eval('document.querySelector(".gl-objs summary").textContent')).includes('Objects in the scene'), label + ': it is called "Objects in the scene"');
      await S.eval('document.querySelector("details.gl-objs").open = true'); await S.wait(300);
      const ent = JSON.parse(await S.eval('JSON.stringify(Array.from(document.querySelectorAll(".gl-obj")).map(b => ({ tag: b.tagName, id: b.dataset.id, tab: b.tabIndex, text: b.textContent, pressed: b.getAttribute("aria-pressed") })))'));
      ok(ent.length === 8 && ent.every(e => e.tag === 'BUTTON' && e.tab >= 0 && e.pressed === 'false'), label + ': 8 entries, each a focusable button with aria-pressed', ent.length);
      ok(/head/i.test(ent.find(e => e.id === 'head').text) && /y 78\.6/.test(ent.find(e => e.id === 'head').text) && /collimator 0°/.test(ent.find(e => e.id === 'head').text), label + ': an entry shows name, position in cm and state', ent.find(e => e.id === 'head').text);
      ok((await S.eval('(document.querySelector(".gl-objs-note") || {}).textContent')).includes('centimetres'), label + ': the axis convention is stated');
      await S.eval('document.querySelector(".gl-obj[data-id=couch]").focus()');
      ok((await S.eval('__t.v().hovered() + " " + __t.v().objectsInfo().find(o => o.id === "couch").level')) === 'couch 1', label + ': focusing an entry lifts its object in 3D');
      await S.eval('document.querySelector(".gl-obj[data-id=couch]").blur()');
      ok((await S.eval('String(__t.v().hovered())')) === 'null', label + ': blurring it puts the object back');
      await S.eval('document.querySelector(".gl-obj[data-id=phantom]").click()'); await S.wait(800);
      ok((await S.eval('__t.v().selected()')) === 'phantom' && (await S.eval('document.querySelector(".gl-obj[data-id=phantom]").getAttribute("aria-pressed")')) === 'true', label + ': pressing an entry selects the object and marks the entry');
      await S.eval('__t.v().reset(false)');
      const q3 = await S.eval('__t.px("couch")'); await S.eval('__t.click(' + q3[0] + ',' + q3[1] + ')');
      ok((await S.eval('document.querySelector(".gl-obj[data-id=couch]").getAttribute("aria-pressed")')) === 'true' && (await S.eval('document.querySelector(".gl-obj[data-id=phantom]").getAttribute("aria-pressed")')) === 'false', label + ': selecting in 3D marks the entry');
      await S.eval('__t.v().select(null)');
      // the list follows the state: turn the gantry to 90° and read the entry
      await S.eval('(() => { const i = document.querySelector("#machines-room-g-field input.num"); i.value = "90"; i.dispatchEvent(new Event("change", { bubbles: true })); })()'); await S.wait(500);
      ok(/angle 90°/.test(await S.eval('document.querySelector(".gl-obj[data-id=gantry] .gl-obj-state").textContent')), label + ': the list follows a change of the model (gantry 90°)');
      // viewpoints: four real buttons, each moves the camera
      const pre = JSON.parse(await S.eval('JSON.stringify(Array.from(document.querySelectorAll("#machines-3d-presets button")).map(b => [b.tagName, b.textContent, b.id]))'));
      ok(pre.length === 4 && pre.every(p => p[0] === 'BUTTON'), label + ': Front, Side, Top and Beam\'s-eye are real buttons', JSON.stringify(pre.map(p => p[1])));
      const cams = {};
      for (const id of ['front', 'side', 'top', 'bev']) {
        await S.eval('document.getElementById("machines-3d-preset-' + id + '").click()'); await S.wait(900);
        cams[id] = JSON.parse(await S.eval('JSON.stringify(__t.v().cam)'));
      }
      ok(Math.abs(cams.front.yaw) < 0.5 && Math.abs(cams.side.yaw - 90) < 0.5 && cams.top.pitch > 88, 'viewpoints: Front looks from the foot of the couch (yaw 0), Side from the right (yaw 90), Top from above', JSON.stringify([cams.front.yaw, cams.side.yaw, cams.top.pitch]));
      ok(Math.abs(cams.bev.yaw - 90) < 1 && Math.abs(cams.bev.pitch) < 1 && Math.abs(cams.bev.dist - 70) < 0.5, 'viewpoints: Beam\'s-eye at gantry 90° looks along the beam from the right (yaw 90, pitch 0)', JSON.stringify([cams.bev.yaw, cams.bev.pitch, cams.bev.dist]));
      ok(new Set(['front', 'side', 'top', 'bev'].map(k => cams[k].yaw + ',' + cams[k].pitch)).size === 4, 'viewpoints: each button gives a different camera');
      ok(!(await S.eval('__t.v().nodes.filter(n => n.mat.pick && n.mat.pick.id === "head").every(n => n.visible)')), 'viewpoints: the head\'s casing is hidden while looking down the beam');
      await S.eval('document.getElementById("machines-3d-preset-front").click()'); await S.wait(800);
      ok(await S.eval('__t.v().nodes.filter(n => n.mat.pick && n.mat.pick.id === "head").every(n => n.visible)'), 'viewpoints: and shown again by the next viewpoint');
      // reduced motion: no animation to a viewpoint
      await S.eval('document.documentElement.setAttribute("data-motion", "reduce")');
      await S.eval('document.getElementById("machines-3d-preset-side").click()');
      ok(Math.abs((await S.eval('__t.v().cam.yaw')) - 90) < 0.01, 'viewpoints: under reduced motion the camera is at the viewpoint at once');
      // clips: the button, the recording state, cancelling, and a saved clip
      ok(await S.eval('!!document.getElementById("machines-3d-clip") && document.getElementById("machines-3d-clip").tagName === "BUTTON"'), 'clip: a Save clip button is on the toolbar');
      await S.eval('document.getElementById("machines-3d-clip").click()'); await S.wait(500);
      ok(/Recording/.test(await S.eval('document.getElementById("machines-3d-rec").textContent')) && (await S.eval('document.getElementById("machines-3d-rec").hidden')) === false && /Cancel/.test(await S.eval('document.getElementById("machines-3d-clip").textContent')), 'clip: a quiet "Recording… n s" state shows and the button offers to cancel');
      await S.eval('document.getElementById("machines-3d-clip").click()'); await S.wait(500);
      ok((await S.eval('__saved.length')) === 0 && (await S.eval('document.getElementById("machines-3d-rec").hidden')) === true && (await S.eval('__t.v().recording()')) === null && !(await S.eval('!!document.querySelector(".gl-rec:not([hidden])")')), 'clip: cancelling saves nothing and clears the state');
      await S.eval('document.documentElement.removeAttribute("data-motion")');
      const rc = JSON.parse(await S.eval('__t.v().recordClip({ seconds: 1.5, fps: 20, file: "orbit-test", start: undefined, isDone: undefined, stop: undefined, check: undefined }).done.then(r => JSON.stringify({ saved: r.saved, bytes: r.bytes, type: r.type, seconds: r.seconds, frames: r.frames, file: r.file }))'));
      ok(rc.saved && rc.bytes > 2000 && /^video\/(webm|mp4)/.test(rc.type) && rc.seconds > 1.3 && rc.frames >= 15, 'clip: a 1.5 s orbit clip is a non-empty video (' + rc.bytes + ' bytes, ' + rc.type + ', ' + rc.frames + ' frames, ' + rc.seconds.toFixed(1) + ' s)', JSON.stringify(rc));
      const sv = JSON.parse(await S.eval('JSON.stringify(__saved)'));
      ok(sv.length === 1 && sv[0].f === 'orbit-test.webm' && sv[0].size === rc.bytes && /^video\//.test(sv[0].type), 'clip: it goes through BL.save with a .webm name and the Blob\'s type', JSON.stringify(sv));
      // the arc: the Save clip button records the arc animation and stops when the arc is done
      await S.eval('__saved.length = 0; (() => { const i = document.querySelector("#machines-room-g-field input.num"); i.value = "0"; i.dispatchEvent(new Event("change", { bubbles: true })); })()');
      await S.eval('document.getElementById("machines-3d-clip").click()');
      await S.waitFor('__saved.length === 1', 30000);
      const sa = JSON.parse(await S.eval('JSON.stringify(__saved[0])'));
      ok(sa.f === 'treatment-room-arc.webm' && sa.size > 2000, 'clip: the Save clip button records the arc and saves treatment-room-arc.webm (' + sa.size + ' bytes)', JSON.stringify(sa));
      ok(!(await S.eval('!!document.querySelector("#machines-room-play .btn-label") && /Stop/.test(document.querySelector("#machines-room-play .btn-label").textContent)')), 'clip: the arc has finished when the clip is saved');
      const er = S.errors();
      ok(er.length === 0, label + ': no console errors', er.slice(0, 3).join(' | '));
      await S.close(); S = null;
    }
    // ---------------- the tracks
    S = await B.launch({ width: 1280, height: 1100, dpr: 1 });
    await B.openView(S, page, 'particles-tracks', {});
    await S.eval(lib);
    const ti = JSON.parse(await S.eval('JSON.stringify(__t.v().objectsInfo())'));
    ok(['source', 'water', 'tracks-p', 'relief'].every(id => ti.some(o => o.id === id)), 'tracks: the list has the beam source, the water, the proton tracks and the relief', ti.map(o => o.id).join(','));
    ok(/^[\d,]+ proton track segments, from 40 histories$/.test(ti.find(o => o.id === 'tracks-p').state), 'tracks: the proton tracks entry carries a count', ti.find(o => o.id === 'tracks-p').state);
    ok(ti.find(o => o.id === 'source').state.includes('150 MeV'), 'tracks: the source entry names the particle and energy');
    // hover a proton track at the middle of one of its segments
    const tp = await S.eval('(() => { const v = __t.v(), n = v.nodes.find(n => n.mat.pick && n.mat.pick.id === "tracks-p"), b = n.data.buf, k = 15 * Math.floor(n.data.n / 2); return v.project([(b[k] + b[k + 3]) / 2, (b[k + 1] + b[k + 4]) / 2, (b[k + 2] + b[k + 5]) / 2]); })()');
    await S.eval('__t.hover(' + tp[0] + ',' + tp[1] + ')');
    ok((await S.eval('__t.v().hovered()')) === 'tracks-p', 'tracks: a pointer move over a proton track makes the proton tracks the hovered object');
    // the relief is data: listed and picked, never tinted
    const rp = await S.eval('(() => { const v = __t.v(), W = v.w, H = v.h; const at = (x, y) => { const p = v.pickAt(x, y); return !!p && p.id === "relief"; }; for (let y = 12; y < H - 12; y += 6) for (let x = 12; x < W - 12; x += 6) if (at(x, y) && at(x - 8, y) && at(x + 8, y) && at(x, y - 8) && at(x, y + 8)) return [x, y]; return null; })()');
    await S.wait(1500);
    ok(!!rp, 'tracks: the relief can be picked');
    if (rp) {
      await S.eval('__t.v().hover(null)');
      const r0 = await S.eval('__t.patch(' + rp[0] + ',' + rp[1] + ')');
      await S.eval('__t.v().hover("relief")');
      const r1 = await S.eval('__t.patch(' + rp[0] + ',' + rp[1] + ')');
      const r2 = await S.eval('__t.patch(' + rp[0] + ',' + rp[1] + ')');
      ok(diff(r1, r2) === 0 && diff(r0, r1) === 0 && !(r0[0] === 15 && r0[1] === 22), 'tracks: hovering the relief (colour-mapped data) does not change a pixel of it (the patch shows the relief, not the background)');
      await S.eval('__t.v().hover(null)');
      await S.eval('__t.v().hover("tracks-p")');
      const t1 = await S.eval('__t.patch(' + tp[0] + ',' + tp[1] + ')');
      await S.eval('__t.v().hover(null)');
      const t0 = await S.eval('__t.patch(' + tp[0] + ',' + tp[1] + ')');
      ok(diff(t0, t1) > 60, 'tracks: hovering the proton tracks brightens them (summed difference ' + diff(t0, t1) + ')');
    }
    await S.eval('document.querySelector("details.gl-objs").open = true'); await S.wait(300);
    ok(await S.eval('Array.from(document.querySelectorAll(".gl-obj")).length >= 4 && Array.from(document.querySelectorAll(".gl-obj")).every(b => b.tagName === "BUTTON" && b.tabIndex >= 0)'), 'tracks: the entries are focusable buttons');
    await S.eval('document.querySelector(".gl-obj[data-id=tracks-p]").focus()');
    ok((await S.eval('__t.v().hovered()')) === 'tracks-p', 'tracks: focusing an entry lifts its object');
    await S.eval('document.querySelector(".gl-obj[data-id=tracks-p]").blur()');
    await S.eval('document.querySelector(".gl-obj[data-id=relief]").click()'); await S.wait(300);
    ok((await S.eval('__t.v().selected()')) === 'relief' && (await S.eval('document.querySelector(".gl-obj[data-id=relief]").getAttribute("aria-pressed")')) === 'true', 'tracks: pressing the relief entry selects it');
    const tc = {};
    for (const id of ['front', 'side', 'top', 'bev']) { await S.eval('document.getElementById("pt-tr-3d-preset-' + id + '").click()'); await S.wait(900); tc[id] = JSON.parse(await S.eval('JSON.stringify(__t.v().cam)')); }
    ok(Math.abs(tc.front.yaw) < 0.5 && Math.abs(tc.side.yaw - 90) < 0.5 && tc.top.pitch > 87.5 && Math.abs(tc.bev.yaw + 90) < 0.5 && Math.abs(tc.bev.pitch) < 0.5, 'tracks: the four viewpoints (the last looks along the incident beam, yaw -90)', JSON.stringify([tc.front.yaw, tc.side.yaw, tc.top.pitch, tc.bev.yaw]));
    const tr = JSON.parse(await S.eval('__saved.length = 0, __t.v().recordClip({ seconds: 1.5, fps: 20, file: "tracks-test" }).done.then(r => JSON.stringify({ saved: r.saved, bytes: r.bytes, type: r.type, seconds: r.seconds, frames: r.frames }))'));
    ok(tr.saved && tr.bytes > 2000 && /^video\//.test(tr.type), 'tracks: a clip of the replay is a non-empty video (' + tr.bytes + ' bytes, ' + tr.type + ', ' + tr.frames + ' frames)', JSON.stringify(tr));
    ok(await S.eval('!!document.getElementById("pt-tr-3d-clip")'), 'tracks: the Save clip button is on the toolbar');
    const er2 = S.errors();
    ok(er2.length === 0, 'tracks: no console errors', er2.slice(0, 3).join(' | '));
    console.log('      scene access checks: the room (default and 8-bit path) and the tracks, with a clip of each');
  } catch (e) { ok(false, 'the scene access checks ran', e.message); }
  finally { if (S) await S.close(); }
}
console.log((fails ? 'FAILED ' + fails + ' of ' : 'ok: all ') + n + ' checks of the 3D kit and views.');
process.exit(fails ? 1 : 0);
