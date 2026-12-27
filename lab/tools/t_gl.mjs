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
const MODS = ['mods/mrphys.js', 'mods/mrphys_bloch.js', 'mods/mrphys_spins.js', 'mods/a_beams.js', 'mods/a_machines.js', 'mods/machines.js', 'mods/ct.js', 'mods/tps.js', 'mods/tps_3d.js', 'mods/tps_calc.js', 'mods/particles.js', 'mods/particles_3d.js'];
let fails = 0, n = 0;
const ok = (c, msg, extra) => { n++; if (!c) { fails++; console.log('FAIL  ' + msg + (extra !== undefined ? '  (' + extra + ')' : '')); } };
const near = (a, b, tol, msg) => { n++; if (!(Math.abs(a - b) <= tol)) { fails++; console.log('FAIL  ' + msg + ': got ' + a + ', want ' + b + ' +/- ' + tol); } };
// Camera steps advance by at most 100 ms per frame. On a slow software renderer even a
// 450 ms transition can outlast a fixed 900 ms wait. Let the queued camera frame run
// before checking 'moving', which can still be false immediately after a menu click.
async function waitForCamera(S, view = 'BL.gl.views[0]') {
  await S.eval('window.__cameraFrame = false; requestAnimationFrame(() => { window.__cameraFrame = true; }); true');
  await S.waitFor('window.__cameraFrame && (' + view + ').moving === false', 15000);
}
// section 10 (the real browser) runs as `node tools/t_gl.mjs --browser`, a child of this test: the Node stand-in below replaces
// globals (Event and others) that Node's own WebSocket needs, so the two cannot share a process
if (process.argv.includes('--browser-views')) { await browserViewsCheck(); console.log('browser checks: ' + (n - fails) + ' of ' + n + ' passed'); process.exit(fails ? 1 : 0); }
if (process.argv.includes('--browser-inset')) { await browserInsetCheck(); console.log('browser checks: ' + (n - fails) + ' of ' + n + ' passed'); process.exit(fails ? 1 : 0); }
if (process.argv.includes('--browser')) { await browserColourCheck(); await browserSceneCheck(); await browserInsetCheck(); console.log('browser checks: ' + (n - fails) + ' of ' + n + ' passed'); process.exit(fails ? 1 : 0); }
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
app.visit('ct-thorax'); app.pump(3); ok(!!BL.$('ct-3d-nogl') && !!BL.$('ct-room-nogl') && !!BL.$('ct-room') && BL.$('ct-room').textContent.includes('Generic CT scanner, schematic: not any manufacturer’s machine. Sizes are typical'), 'the CT page keeps its image and notes that there is no 3D room (one line), and the room panel and its label are still there');
{ const kids = Array.from(BL.$('ct-room').parentNode.children); ok(kids.indexOf(BL.$('ct-room')) === kids.indexOf(BL.$('ct-3d')) + 1, 'the room panel comes right after "The phantom in 3D"'); }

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
    ok(!M.state('ct-tumour3d').steps.some(Boolean), 'the start (composite, nothing cut away, the preset window) ticks no step');
    app.click('#ct-3d-clip-transverse'); app.pump(2);          // the trainee cuts through the tumour: the start has nothing cut away
    ok(M.state('ct-tumour3d').steps.join() === 'false,true,false', 'cutting through the tumour ticks step 2 alone', M.state('ct-tumour3d').steps.join());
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
    // a clip plane: a mesh with clip: true is not hit on the side the plane cuts away (z > -9.5 here), so the far face counts
    const cut = mk('cut', -10); cut.mat.clip = true; const pl = [0, 0, 1, 9.5];
    const hc = G.pickHits([cut], o, d, { clip: pl });
    ok(hc.length === 1 && Math.abs(hc[0].t - 16) < 1e-6, 'pickHits: a clipped mesh is hit where it is drawn (its far face, t = 16), not where the plane cut it away', hc[0] && hc[0].t);
    ok(Math.abs(G.pickHits([mk('cut', -10)], o, d, { clip: pl })[0].t - 14) < 1e-6 && Math.abs(G.pickHits([cut], o, d)[0].t - 14) < 1e-6, 'pickHits: a mesh without clip: true, or no plane, is hit at its near face');
    ok(G.pickHits([cut], o, d, { clip: [0, 0, 1, 20] }).length === 0, 'pickHits: a mesh cut away whole is not hit');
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
  // pick.keep: a part of a surface the material says is cut out (a texture that is clear there) is not hit
  {
    const bx2 = G.geo.box(2, 2, 2), nk = { kind: 'mesh', data: bx2, M: m4.T(0, 0, -10), visible: true, alpha: 1, layer: 'both', mat: { pick: { id: 'k', keep: p => p[0] < 0 } } };
    ok(G.pickHits([nk], [-0.5, 0, 5], [0, 0, -1]).length === 1 && G.pickHits([nk], [0.5, 0, 5], [0, 0, -1]).length === 0, 'pickHits: pick.keep(point) false means the part is not hit (a cut-out corner of a slice plane)');
    nk.mat.pick.keep = () => { throw new Error('x'); };
    ok(G.pickHits([nk], [0.5, 0, 5], [0, 0, -1]).length === 1, 'pickHits: a pick.keep that throws counts as keep');
  }
  // the words of the planning view's object list (BL.tps3d): positions in the slice's own frame, levels in percent and cGy
  {
    const T3 = BL.tps3d, Gd = { nx: 176, ny: 120, h: 0.25 };
    ok(T3.posText([-11, 3, 0.04], Gd) === 'x 11.0, y 12.0, z 0.0 cm', 'planning list: a position is x from the left edge and y down from the top, in cm', T3.posText([-11, 3, 0.04], Gd));
    const used = new Set(), a1 = T3.structId('Right lung (less the tumour)', 1, used), a2 = T3.structId('Right lung (less the tumour)', 3, used);
    ok(a1 === 'struct-right-lung-less-the-tumour' && a2 === a1 + '-3' && T3.structId('!!', 5) === 'struct-n5', 'planning list: structure ids are made from the name, and are unique', a1 + ' ' + a2);
    ok(T3.structState({ kind: 'oar', area: 7.43 }, 104.2) === 'organ at risk, 7.4 cm² in the slice, highest dose 104% of the reference' && T3.structState({ kind: 'target', area: 13.06 }, null) === 'target, 13.1 cm² in the slice', 'planning list: a structure reads its kind, area and highest dose (none before a calculation)');
    ok(T3.beamState({ gantry: 320, width: 6, mu: 100 }, '6 MV') === 'gantry 320° (IEC 61217), field 6.0 cm at the isocentre, 100 MU, 6 MV' && /^gantry 92\.5°/.test(T3.beamState({ gantry: 92.5, width: 4, mu: 80 })), 'planning list: a beam reads its gantry angle, field size, MU and model');
    ok(T3.shellState(95, 200, 'point') === '95% of the prescription, 190 cGy: the surface encloses the dose at or above it' && /^50% of the highest dose, 61\.5 cGy/.test(T3.shellState(50, 123, 'none')), 'planning list: an isodose surface reads its level and what it is of, with the dose in cGy');
    ok(T3.planeState('transverse', 1.5, Gd) === 'transverse plane, 1.5 cm along the couch' && /^coronal plane at y 12\.0 cm/.test(T3.planeState('coronal', 3, Gd)) && /^sagittal plane at x 22\.0 cm/.test(T3.planeState('sagittal', 0, Gd)) && T3.planeState('none', 0, Gd) === 'none', 'planning list: the slice plane reads its kind and place');
    ok(T3.planeLim('transverse', Gd) === 8 && T3.planeLim('coronal', Gd) === 15 && T3.planeLim('sagittal', Gd) === 22 && T3.planeLim('none', Gd) === 0, 'planning list: the plane reaches 8 cm along the couch and half the slice across it (the slider, the plane and the text share the limit)');
    ok(T3.planeState('coronal', 18, Gd) === T3.planeState('coronal', 15, Gd) && /^coronal plane at y 0\.0 cm/.test(T3.planeState('coronal', 18, Gd)) && /^transverse plane, 8\.0 cm/.test(T3.planeState('transverse', 30, Gd)) && /^sagittal plane at x 0\.0 cm/.test(T3.planeState('sagittal', -40, Gd)), 'planning list: a position beyond the slice reads as the plane at its edge, where the plane is drawn');
    const lut = BL.ui.colormap('dose').lut, tx = T3.texel(0, 0.5, lut), q = Math.round(255 * 0.5);
    near(tx[0], 100 * 0.2 + lut[3 * q] * 0.8, 1e-9, 'slice plane texel: grey from the CT number, washed 80% with the dose colour map at the dose fraction (red)');
    near(tx[2], 100 * 0.2 + lut[3 * q + 2] * 0.8, 1e-9, 'slice plane texel: and blue');
    ok(T3.texel(1000, 0, lut)[0] === 220 && T3.texel(-1000, 0.01, lut)[1] === 20, 'slice plane texel: no dose below 2% of the scale leaves the CT grey (20 to 220)');
  }
  // the words of the CT volume's object list
  {
    const T = BL.ct.vol3dText, c = { phantom: 'Thorax', mode: 'mip', wl: -600, ww: 1500, slice: 5, sfov: 40, len: 12, clip: 'transverse', pos: 1.5 };
    ok(T.phantom(c) === 'Thorax, maximum intensity projection, window 1500 HU at -600 HU' && /composite rendering/.test(T.phantom(Object.assign({}, c, { mode: 'composite' }))), 'CT list: the phantom reads its name, rendering and window');
    ok(T.slice(c) === 'thickness 5.0 mm, centred at z 0 cm (the scan position)' && T.box(c) === 'field of view 40.0 × 40.0 cm, 12.0 cm long along the couch', 'CT list: the slice outline and the scan field read their sizes');
    ok(/^transverse plane at z 1\.5 cm/.test(T.cut(c)) && /^coronal plane at y -2\.0 cm/.test(T.cut(Object.assign({}, c, { clip: 'coronal', pos: -2 }))) && /^sagittal plane at x 0\.0 cm/.test(T.cut(Object.assign({}, c, { clip: 'sagittal', pos: 0 }))) && /^none/.test(T.cut(Object.assign({}, c, { clip: 'none' }))), 'CT list: the cut plane reads which plane and where, or none');
  }
  // the words of the CT room's object list, and its numbers (BL.ct.room3dText)
  {
    const T = BL.ct.room3dText, R = BL.ct.ROOM, c = { phantom: 'Thorax', a: 17, b: 12, slice: 5, sfov: 40, kvp: 120, angle: 20, mode: 'rest', view: 0, nproj: 720 };
    near(T.fanHalf(40), Math.asin(20 / R.src) * 180 / Math.PI, 1e-9, 'CT room: the fan half-angle covers the page\'s scan field from the tube (asin(field/2 / source distance))');
    ok(T.fanHalf(25) < T.fanHalf(40) && T.fanHalf(40) < T.fanHalf(50) && T.fanHalf(50) < 30, 'CT room: a larger scan field gives a wider fan (' + [25, 40, 50].map(x => T.fanHalf(x).toFixed(1)).join(', ') + '°)');
    ok(T.angle(0, 720) === 0 && T.angle(180, 720) === 90 && T.angle(720, 720) === 360 && T.angle(5, 0) === 0, 'CT room: the tube angle is 360° times the projection acquired over the number of projections');
    ok(T.outline('thorax').a === 17 && T.outline('thorax').b === 12 && T.outline('head').a === 7.5 && T.outline('head').b === 9.5 && T.outline('nonsense').a === 10, 'CT room: the phantom is drawn with the outline the page\'s model uses (its first shape), water for an unknown name');
    ok(T.drawn(5) === 2 && T.drawn(1) === 0.4, 'CT room: the slice is drawn ' + R.exag + ' times thicker than its thickness (5 mm: 2 cm)');
    ok(/^bore 70 cm across, housing 184 cm across and 72 cm deep/.test(T.gantry()) && /^x-ray tube at 20° \(0° is straight above the patient, clockwise seen from the foot of the couch\), 57 cm from the isocentre, 120 kV; at rest, no scan running$/.test(T.tube(c)), 'CT room: the gantry reads its bore and the tube its angle, distance, potential and motion', T.tube(c));
    ok(/turning with the scan: projection 180 of 720$/.test(T.tube(Object.assign({}, c, { mode: 'turning', view: 180 }))) && /not animated, because motion is reduced$/.test(T.tube(Object.assign({}, c, { mode: 'still', view: 9 }))) && /stopped after the last projection of 720$/.test(T.tube(Object.assign({}, c, { mode: 'done' }))), 'CT room: the tube reads whether it is turning, still because motion is reduced, or stopped');
    ok(T.fan(c) === 'fan of ±20.5° from the tube to the detector, drawn as light (x-rays are invisible); the page’s model traces parallel rays' && /±20\.5°\.?$/.test(T.detector(c)) && T.sfov(c) === 'diameter 40.0 cm: the scan field of view set on this page', 'CT room: the fan, the detector and the scan field read the page\'s scan field', T.fan(c));
    ok(T.scanplane(c) === 'slice thickness 5.0 mm (drawn 4 times thicker so that it shows), centred at z 0 cm, the scan position' && T.phantom(c) === 'Thorax, drawn as an elliptic cylinder 34.0 × 24.0 cm and 100 cm long (the model scans one slice of it)' && /surface 12\.0 cm below it\)$/.test(T.couch(c)) && /^on: three planes/.test(T.lasers()), 'CT room: the scan plane, the phantom, the couch and the lasers read the page\'s numbers', T.phantom(c));
    ok(!/(Siemens|Philips|Canon|Toshiba|Hitachi|Somatom|Revolution|Aquilion|Varian|Elekta)/i.test(Object.values(T).filter(f => typeof f === 'function').map(f => { try { return f(c); } catch (e) { return ''; } }).join(' ')), 'CT room: no manufacturer is named in its text');
  }
  // the words of the MR spins list (BL.mrSpins3d), when that section is loaded
  if (BL.mrSpins3d) {
    const T = BL.mrSpins3d;
    ok(JSON.stringify(T.toPhys([1, 2, 3])) === '[1,-3,2]', 'MR list: the view\'s axes (y up) turn back into physics (z along B0)');
    ok(T.mText([0.5, 0.25, 0.9], false) === 'Mx′ 0.50, My′ 0.25, Mz 0.90' && /^Mx 0\.50, My 0\.25/.test(T.mText([0.5, 0.25, 0.9], true)), 'MR list: the magnetisation reads Mx, My, Mz in the frame shown (primed in the rotating frame)');
    ok(T.net([0.3, 0.4, 0.5], false) === '|Mxy| 0.50, Mz 0.50, rotating frame' && /laboratory frame$/.test(T.net([0, 0, 1], true)), 'MR list: the net magnetisation reads |Mxy|, Mz and the frame');
    ok(/^16 isochromats drawn/.test(T.fan(16)) && T.b1(null, false) === 'off: no RF pulse now' && /^on, 90° from x′/.test(T.b1([0, 1, 0], false)) && /switched off/.test(T.trace(0, false)) && /12 points/.test(T.trace(12, true)), 'MR list: the fan, B1 (on or off) and the path of the tip read their state');
  }
  // without WebGL there is no view, so no list, no presets, no clip button, and nothing throws
  ok(G.canRecord() === false, 'no MediaRecorder in the Node stand-in: canRecord() is false');
  ok(app.document.querySelector('.gl-objs') === null && app.document.querySelector('.gl-presets') === null && app.document.querySelector('.gl-rec') === null, 'without WebGL the pages show no object list, viewpoints or clip button');
  ok(G.views.length === 0, 'without WebGL no view is open');
  for (const r of ['machines-room', 'particles-tracks']) { const e0 = errs(); try { app.visit(r); app.pump(3); app.visit('machines'); } catch (e) { ok(false, '#' + r + ' opens without WebGL (scene access)', e.message); } ok(errs() === e0, '#' + r + ' opens without WebGL (scene access) and logs no error'); }
}

// a child that timed out is killed by Node, but not the Edge it started (Windows): its profile folder is named bl-browser-<its pid>-, so
// the leftovers are found by it and stopped (only that child's; nothing else's)
function reapBrowsers(pid) {
  if (process.platform !== 'win32' || !pid) return;
  try { spawnSyncTop('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', "Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -like '*bl-browser-" + pid + "-*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"], { stdio: 'ignore', timeout: 30000 }); } catch (e) { /* nothing to stop */ }
}
const spawnSyncTop = (await import('node:child_process')).spawnSync;
// ---- 10. in a real browser (Edge or Chrome, if found): colour-mapped data shows exactly the colour of its colour bar on both
// paths, even beside a bright glowing beam; a patch of the same colour that is not marked as data shows what the mask prevents
{
  const { spawnSync } = await import('node:child_process');
  const run = () => spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--browser'], { cwd: join(here, '..'), encoding: 'utf8', timeout: 240000 });
  let r = run();
  if (r.status !== 0 && /timed out|ETIMEDOUT/i.test(String(r.error || '') + r.stdout)) { reapBrowsers(r.pid); r = run(); }      // a busy machine: once more
  for (const line of String(r.stdout || '').split('\n')) if (line.trim() && !/^browser checks:/.test(line)) console.log(line);
  const m = /browser checks: (\d+) of (\d+) passed/.exec(r.stdout || '');
  n += m ? +m[2] : 1; if (!m) { fails++; console.log('FAIL  the browser checks did not finish  (' + (r.error ? r.error.message : 'exit ' + r.status) + ' ' + String(r.stderr || '').slice(0, 300) + ')'); } else fails += +m[2] - +m[1];
}
// ---- 12. (a second child) the five views' colour checks and the scene access of the planning view, the CT volume and the MR spins
{
  const { spawnSync } = await import('node:child_process');
  const run = () => spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--browser-views'], { cwd: join(here, '..'), encoding: 'utf8', timeout: 900000 });
  let r = run();
  if (r.status !== 0 && /timed out|ETIMEDOUT/i.test(String(r.error || '') + r.stdout)) { reapBrowsers(r.pid); r = run(); }
  if (r.error) reapBrowsers(r.pid);
  for (const line of String(r.stdout || '').split('\n')) if (line.trim() && !/^browser checks:/.test(line)) console.log(line);
  const m = /browser checks: (\d+) of (\d+) passed/.exec(r.stdout || '');
  n += m ? +m[2] : 1; if (!m) { fails++; console.log('FAIL  the views checks did not finish  (' + (r.error ? r.error.message : 'exit ' + r.status) + ' ' + String(r.stderr || '').slice(0, 300) + ')'); } else fails += +m[2] - +m[1];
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
  const dmax = (a, b) => Math.max(...[0, 1, 2].map(c => Math.abs(a[c] - b[c])));
  let S; const cross = {};
  try {
    S = await B.launch({ width: 1000, height: 800, dpr: 1 });
    // These checks observe animation; do not inherit the desktop's reduced-motion preference.
    await S.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
    for (const q of ['', 'glbasic']) {
      await S.open(page + (q ? '?' + q : ''), '');
      if (!(await S.eval('!!(BL.gl && BL.gl.supported())'))) { console.log('skip  the browser colour check' + (q ? ' (?' + q + ')' : '') + ': the page reports no WebGL 2'); continue; }
      const label = q ? '?' + q + ' (the 8-bit path)' : 'the default path';
      // ---- A: two rows of colour-map patches marked as data beside a bright glowing beam; two unmarked patches of the same colour
      const r = await S.eval(`(() => {
        const G = BL.gl, box = document.createElement('div');
        box.id = 't-colour-box'; box.style.cssText = 'position:fixed;left:0;top:0;width:900px;z-index:99999;background:#000';
        document.body.appendChild(box);
        const v = G.view(box, { id: 't-colour-view', aspect: 0.5, minH: 300, maxH: 600, radius: 30, hint: false, vignette: 0, camera: { target: [2, 0, 0], dist: 62, yaw: 0, pitch: 89, fov: 40, maxPitch: 89.5 } });
        const maps = ['dose', 'hot'], cols = 9, out = [];
        maps.forEach((name, row) => {
          const f = BL.ui.colormap(name), z = row === 0 ? -5 : 5;
          for (let i = 0; i < cols; i++) { const c = f(i / (cols - 1)), x = -16 + 4 * i; v.mesh(G.geo.plane(3.2, 3.2), { mode: 'flat', color: c, data: true, transform: G.m4.T(x, 0, z) }); out.push({ map: name, t: i / (cols - 1), want: c, p: [x, 0, z] }); }
        });
        const ctl = BL.ui.colormap('dose')(0.5), ctlP = [[20, 0, -5], [20, 0, -2.6]];
        for (const p of ctlP) v.mesh(G.geo.plane(3.2, 1.6), { mode: 'flat', color: ctl, transform: G.m4.T(p[0], p[1], p[2]) });
        // the beam: a glowing volume between the rows and bright glowing lines on top of each other (well over white)
        v.mesh(G.geo.cylinder(1.2, 1.2, 44, 32), { mode: 'glow', color: '--lamp', alpha: 1, transform: G.m4.chain(G.m4.T(2, 0.5, 0), G.m4.RZ(Math.PI / 2)) });
        const s = G.segs(), lamp = G.col('--lamp'); for (let k = 0; k < 6; k++) s.add([-20, 0.6, 0], [24, 0.6, 0], lamp, 1, 10);
        v.lines(s.done(), { add: true, glow: 1 });
        v.renderNow();
        const k = v.dpr, px = p => { const q = v.project(p); return [Math.round(q[0] * k), Math.round(q[1] * k)]; };
        window.__tA = { v: v, out: out, ctl: ctl, ctlP: ctlP };
        return { idx: G.views.indexOf(v), path: v.path(), w: v.canvas.width, h: v.canvas.height, out: out, pts: out.map(o => px(o.p)), ctl: { want: ctl, px: ctlP.map(px) }, beam: px([2, 0.5, 0]) };
      })()`);
      const readA = async () => {
        const px = await S.canvasPixels(r.idx, 0, 0, r.w, r.h), at = (x, y) => { const o = 4 * (y * px.width + x); return [px.data[o], px.data[o + 1], px.data[o + 2]]; };
        let worst = 0, where = '';
        r.out.forEach((o, i) => {
          const [x, y] = r.pts[i];
          for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
            const got = at(x + dx, y + dy), d = dmax(got, o.want);
            if (d > worst) { worst = d; where = o.map + ' at ' + o.t.toFixed(3) + ': got ' + got.join(',') + ', colour bar ' + o.want.join(','); }
          }
        });
        return { worst: worst, where: where, beam: at(r.beam[0], r.beam[1]), ctlD: Math.max(...r.ctl.px.map(p => dmax(at(p[0], p[1]), r.ctl.want))) };
      };
      const a = await readA();
      ok(r.path === (q ? 'basic' : r.path), label + ': the view takes the path asked for', r.path);
      ok(a.beam[0] > 150, label + ': the beam is drawn and bright (' + a.beam.join(',') + ')');
      ok(a.worst <= 2, label + ': every patch of the dose and hot maps shows its colour-bar colour within 2/255 beside the glowing beam', a.where);
      // the control: the same colour unmarked takes the bloom, so the check above could fail (on the 8-bit path there is no bloom)
      if (r.path === 'hdr') ok(a.ctlD >= 4, label + ': an unmarked patch of the same colour beside the beam differs by at least 4/255 (' + a.ctlD + '/255), so the data check can fail');
      console.log('      browser colour check, ' + label + ' (' + r.path + '): ' + r.out.length + ' patches, largest difference ' + a.worst + '/255; an unmarked patch of the same colour differs by ' + a.ctlD + '/255' + (a.where ? ' (worst: ' + a.where + ')' : ''));
      // after a lost and restored context the same holds
      await S.eval('(() => { const v = __tA.v, x = v.gl.getExtension("WEBGL_lose_context"); __tA.x = x; x.loseContext(); })()');
      await S.waitFor('__tA.v.lost === true', 5000).catch(() => {});
      await S.eval('__tA.x.restoreContext()');
      await S.waitFor('__tA.v.lost === false', 8000).catch(() => {});
      await S.wait(200);
      const a2 = await readA();
      ok(a2.worst <= 2 && a2.beam[0] > 150 && (r.path !== 'hdr' || a2.ctlD >= 4), label + ': after a lost and restored context the data patches still show their colour-bar colours (largest ' + a2.worst + '/255)', a2.where);
      await S.eval('__tA.v.destroy(); document.getElementById("t-colour-box").remove()');
      // ---- B: fog, a tex patch, a lit textured patch, translucent data over the beam, and data under a selected translucent cover
      const rb = await S.eval(`(() => {
        const G = BL.gl, box = document.createElement('div');
        box.id = 't-colour-box2'; box.style.cssText = 'position:fixed;left:0;top:0;width:900px;z-index:99999;background:#000';
        document.body.appendChild(box);
        const v = G.view(box, { id: 't-colour-view2', aspect: 0.5, minH: 300, maxH: 600, radius: 30, hint: false, vignette: 0, fog: [20, 70, 0.6], camera: { target: [0, 0, 0], dist: 62, yaw: 0, pitch: 89, fov: 40, maxPitch: 89.5 } });
        const f = BL.ui.colormap('dose'), c1 = f(0.3), c2 = f(0.7), c3 = f(0.55), c4 = f(0.85), P = {};
        const flat = (c, p, extra) => v.mesh(G.geo.plane(3.2, 3.2), Object.assign({ mode: 'flat', color: c, transform: G.m4.T(p[0], p[1], p[2]) }, extra || {}));
        flat(c1, P.fogData = [-16, 0, -6], { data: true }); flat(c1, P.fogCtl = [-11, 0, -6]);
        const cv = document.createElement('canvas'); cv.width = 4; cv.height = 4; const g = cv.getContext('2d'); g.fillStyle = 'rgb(' + c2.join(',') + ')'; g.fillRect(0, 0, 4, 4);
        v.mesh(G.geo.plane(3.2, 3.2), { mode: 'tex', texture: cv, data: true, transform: G.m4.T(-6, 0, -6) }); P.tex = [-6, 0, -6];
        const cv2 = document.createElement('canvas'); cv2.width = 4; cv2.height = 4; const g2 = cv2.getContext('2d'); g2.fillStyle = 'rgb(' + c3.join(',') + ')'; g2.fillRect(0, 0, 4, 4);
        v.mesh(G.geo.plane(3.2, 3.2), { mode: 'litTex', texture: cv2, data: true, transform: G.m4.T(-1, 0, -6) }); P.litTex = [-1, 0, -6];
        // the beam along z = 2, and a translucent data patch over it
        const s = G.segs(), lamp = G.col('--lamp'); for (let k = 0; k < 6; k++) s.add([-20, 0.3, 2], [24, 0.3, 2], lamp, 1, 14);
        v.lines(s.done(), { add: true, glow: 1 });
        flat(c3, P.overBeam = [6, 1.5, 2], { data: true, alpha: 0.5 });
        // opaque data under a translucent cover that is picked, hovered and selected (the cover is above it, nearer the camera)
        flat(c4, P.under = [14, 0, -6], { data: true });
        v.mesh(G.geo.plane(5, 5), { mode: 'lit', color: '#88aaff', alpha: 0.4, transform: G.m4.T(14, 3, -6), cull: false, pick: { id: 'cover', name: 'Cover' } });
        v.renderNow();
        const k = v.dpr, px = p => { const q = v.project(p); return [Math.round(q[0] * k), Math.round(q[1] * k)]; }, pts = {};
        for (const key of Object.keys(P)) pts[key] = px(P[key]);
        window.__tB = v;
        return { idx: G.views.indexOf(v), w: v.canvas.width, h: v.canvas.height, pts: pts, c1: c1, c2: c2, c4: c4 };
      })()`);
      const readB = async () => { const px = await S.canvasPixels(rb.idx, 0, 0, rb.w, rb.h), at = p => { const o = 4 * (p[1] * px.width + p[0]); return [px.data[o], px.data[o + 1], px.data[o + 2]]; }; const o = {}; for (const key of Object.keys(rb.pts)) o[key] = at(rb.pts[key]); return o; };
      const b0 = await readB();
      ok(dmax(b0.fogData, rb.c1) <= 2, label + ': in fog, a data patch keeps its colour-bar colour (got ' + b0.fogData + ', want ' + rb.c1 + ')');
      ok(dmax(b0.fogCtl, rb.c1) >= 10, label + ': the same colour unmarked is fogged (differs by ' + dmax(b0.fogCtl, rb.c1) + '/255), so fog is on and data is spared');
      ok(dmax(b0.tex, rb.c2) <= 2, label + ': a tex data patch in fog shows its texel colour exactly (got ' + b0.tex + ', want ' + rb.c2 + ')');
      ok(dmax(b0.under, rb.c4) <= 2, label + ': opaque data under a translucent cover shows its colour-bar colour (got ' + b0.under + ', want ' + rb.c4 + ')');
      await S.eval('__tB.hover("cover")'); const b1 = await readB();
      await S.eval('__tB.hover(null); __tB.select("cover")'); const b2 = await readB();
      ok(__same(b0.under, b1.under) && __same(b0.under, b2.under), label + ': hovering and selecting the cover over it leave the data pixel unchanged (' + [b0.under, b1.under, b2.under].map(x => x.join(',')).join(' / ') + ')');
      await S.eval('__tB.select(null)');
      cross[q || 'hdr'] = { litTex: b0.litTex, overBeam: b0.overBeam, path: r.path };
      const er = S.errors().filter(e => /BL\.gl|shader|WebGL|GL_/i.test(e));
      ok(er.length === 0, label + ': no shader or WebGL message in the console', er.slice(0, 2).join(' | '));
      await S.eval('__tB.destroy(); document.getElementById("t-colour-box2").remove()');
      // ---- C (default path only): the post path fails at a new size; the 8-bit fallback in the same canvas keeps a depth buffer
      if (r.path === 'hdr') {
        const rc = await S.eval(`(() => {
          const G = BL.gl, box = document.createElement('div'), P2 = WebGL2RenderingContext.prototype;
          box.id = 't-drop-box'; box.style.cssText = 'position:fixed;left:0;top:0;width:900px;z-index:99999;background:#000';
          document.body.appendChild(box);
          const v = G.view(box, { id: 't-drop-view', aspect: 0.5, minH: 300, maxH: 600, radius: 30, hint: false, vignette: 0, camera: { target: [0, 0, 0], dist: 62, yaw: 0, pitch: 89, fov: 40, maxPitch: 89.5 } });
          // near (red, higher, drawn first) over far (blue, larger, drawn second): only a depth test keeps the red in front
          v.mesh(G.geo.plane(6, 6), { mode: 'flat', color: [220, 30, 30], transform: G.m4.T(0, 4, 0) });
          v.mesh(G.geo.plane(14, 14), { mode: 'flat', color: [30, 60, 220], transform: G.m4.T(0, 0, 0) });
          const dc = BL.ui.colormap('dose')(0.6); v.mesh(G.geo.plane(3.2, 3.2), { mode: 'flat', color: dc, data: true, transform: G.m4.T(-14, 0, 0) });
          v.renderNow();
          window.__tC = { v: v, dc: dc, del: 0, fail: 1 };
          const cfs = P2.checkFramebufferStatus, dp = P2.deleteProgram;
          P2.checkFramebufferStatus = function (t) { if (__tC.fail > 0) { __tC.fail--; return 0; } return cfs.call(this, t); };
          P2.deleteProgram = function (p) { __tC.del++; return dp.call(this, p); };
          __tC.undo = () => { P2.checkFramebufferStatus = cfs; P2.deleteProgram = dp; };
          box.style.width = '860px'; v.renderNow(); __tC.undo();
          const k = v.dpr, px = p => { const q = v.project(p); return [Math.round(q[0] * k), Math.round(q[1] * k)]; };
          return { idx: G.views.indexOf(v), w: v.canvas.width, h: v.canvas.height, path: v.path(), stats: v.stats(), del: __tC.del, mid: px([0, 4, 0]), data: px([-14, 0, 0]), dc: dc };
        })()`);
        const px = await S.canvasPixels(rc.idx, 0, 0, rc.w, rc.h), at = p => { const o = 4 * (p[1] * px.width + p[0]); return [px.data[o], px.data[o + 1], px.data[o + 2]]; };
        const mid = at(rc.mid);
        ok(rc.path === 'basic' && rc.stats.depth === true, 'post-path failure at run time: the view falls back to the 8-bit path with a depth buffer', JSON.stringify({ path: rc.path, depth: rc.stats.depth, samples: rc.stats.samples }));
        ok(mid[0] > 150 && mid[2] < 100, 'post-path failure: occlusion holds afterwards (the near red patch stays in front of the far blue one: ' + mid.join(',') + ')');
        ok(rc.del >= 9, 'post-path failure: the first set of programs is freed before the second is made (' + rc.del + ' deleted)');
        ok(dmax(at(rc.data), rc.dc) <= 2, 'post-path failure: a data patch still shows its colour-bar colour (' + at(rc.data) + ')');
        ok(S.errors().some(e => /BL\.gl post target/.test(e)), 'post-path failure: the reason is logged once (BL.gl post target ...)');
        await S.eval('__tC.v.destroy(); document.getElementById("t-drop-box").remove()');
      }
    }
    // the lit textured patch and the translucent data over the beam give the same pixels on both paths
    if (cross.hdr && cross.glbasic && cross.hdr.path === 'hdr') {
      ok(dmax(cross.hdr.litTex, cross.glbasic.litTex) <= 2, 'a lit textured data patch (litTex) gives the same pixel on the HDR and 8-bit paths (' + cross.hdr.litTex + ' / ' + cross.glbasic.litTex + ')');
      ok(dmax(cross.hdr.overBeam, cross.glbasic.overBeam) <= 2, 'translucent data over the glowing beam gives the same pixel on the HDR and 8-bit paths (' + cross.hdr.overBeam + ' / ' + cross.glbasic.overBeam + ')');
    }
  } catch (e) { ok(false, 'the browser colour check ran', e.message); }
  finally { if (S) await S.close(); }
}
function __same(a, b) { return a[0] === b[0] && a[1] === b[1] && a[2] === b[2]; }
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
  window.__saved = []; BL.save = (f, b, m) => { window.__saved.push({ f: f, size: b.size, type: b.type }); return Promise.resolve(true); };
  // the toolbar's menus, as a person uses them: press the button, press the item (BL.ui.menu builds the items on opening)
  window.__menu = (btnId, item) => { const b = document.getElementById(btnId); b.click(); const m = document.getElementById(b.getAttribute('aria-controls')); const it = m && m.querySelector('.ui-menu-item[data-preset="' + item + '"]'); if (!it) return false; it.click(); return true; };
  // every capture stream a clip makes, to see that each one is stopped
  window.__streams = []; (() => { const cs = HTMLCanvasElement.prototype.captureStream; HTMLCanvasElement.prototype.captureStream = function (f) { const st = cs.call(this, f); __streams.push(st); return st; }; })();
  window.__live = () => __streams.reduce((k, st) => k + st.getTracks().filter(t => t.readyState === 'live').length, 0);`;
  const axName = async (S, sel) => {
    try {
      await S.send('DOM.enable'); await S.send('Accessibility.enable');
      const d = await S.send('DOM.getDocument', { depth: 0 }), q = await S.send('DOM.querySelector', { nodeId: d.root.nodeId, selector: sel });
      const ax = await S.send('Accessibility.getPartialAXTree', { nodeId: q.nodeId, fetchRelatives: false }), nd = ax.nodes.find(x => !x.ignored) || ax.nodes[0];
      return nd && nd.name ? String(nd.name.value) : '';
    } catch (e) { return 'unreadable: ' + e.message; }
  };
  const diff = (a, b) => { let s = 0; for (let i = 0; i < a.length; i += 4) s += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]); return s; };
  let S;
  try {
    // ---------------- the room, on the default path and on the 8-bit path
    for (const q of ['', 'glbasic']) {
      const label = 'room' + (q ? ' (?' + q + ', the 8-bit path)' : '');
      S = await B.launch({ width: 1280, height: 1000, dpr: 1 });
      // These checks observe animation; do not inherit the desktop's reduced-motion preference.
      await S.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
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
      // the toolbar: one calm row at 1280 and at 1024 px; real buttons with names; text of 12 px or more
      const row = async () => JSON.parse(await S.eval('(() => { const bar = document.getElementById("machines-3d-views").parentNode, els = Array.from(bar.children).filter(e => !e.hidden && e.offsetParent), mids = els.map(e => { const r = e.getBoundingClientRect(); return Math.round(r.top + r.height / 2); }); return JSON.stringify({ n: els.length, mids: mids, small: Math.min.apply(null, Array.from(bar.querySelectorAll("button, span")).filter(e => e.offsetParent).map(e => parseFloat(getComputedStyle(e).fontSize))), unnamed: Array.from(bar.querySelectorAll("button")).filter(b => !b.hidden && !(b.getAttribute("aria-label") || b.textContent.trim())).length }); })()'));
      const r1280 = await row();
      ok(Math.max(...r1280.mids) - Math.min(...r1280.mids) <= 6, 'toolbar: the room\'s toolbar is one row at 1280 px (' + r1280.n + ' items)', JSON.stringify(r1280.mids));
      ok(r1280.small >= 12 && r1280.unnamed === 0, 'toolbar: every button has a name and no text is under 12 px (smallest ' + r1280.small + ' px)');
      await S.send('Emulation.setDeviceMetricsOverride', { width: 1024, height: 1000, deviceScaleFactor: 1, mobile: false }); await S.wait(400);
      const r1024 = await row();
      ok(Math.max(...r1024.mids) - Math.min(...r1024.mids) <= 6, 'toolbar: and at 1024 px', JSON.stringify(r1024.mids));
      await S.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 1000, deviceScaleFactor: 1, mobile: false }); await S.wait(400);
      // viewpoints: one "View" menu button; its items are real buttons; Escape closes and puts focus back
      const vb = JSON.parse(await S.eval('(() => { const b = document.getElementById("machines-3d-views"); return JSON.stringify({ tag: b.tagName, pop: b.getAttribute("aria-haspopup"), exp: b.getAttribute("aria-expanded"), text: b.textContent.trim() }); })()'));
      ok(vb.tag === 'BUTTON' && vb.pop === 'menu' && vb.exp === 'false' && vb.text === 'View', 'viewpoints: a "View" menu button (aria-haspopup menu, closed)', JSON.stringify(vb));
      const items = JSON.parse(await S.eval('(() => { const b = document.getElementById("machines-3d-views"); b.focus(); b.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })); const m = document.getElementById("machines-3d-views-menu"); return JSON.stringify({ open: b.getAttribute("aria-expanded"), items: Array.from(m.querySelectorAll(".ui-menu-item")).map(i => [i.tagName, i.getAttribute("role"), i.textContent, i.dataset.preset]), focus: document.activeElement === m.querySelector(".ui-menu-item") }); })()'));
      ok(items.open === 'true' && items.items.length === 5 && items.items[0][3] === 'home' && items.items.every(i => i[0] === 'BUTTON' && i[1] === 'menuitem') && items.focus, 'viewpoints: the arrow key opens the menu with Reset view, Front, Side, Top and Beam\'s-eye as menu items, focus on the first', JSON.stringify(items.items.map(i => i[2])));
      // the focus and the button's state change at once; the menu itself leaves the page when its exit has ended
      const shut = await S.eval('(() => { document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); const b = document.getElementById("machines-3d-views"); return b.getAttribute("aria-expanded") === "false" && document.activeElement === b; })()');
      await S.wait(500);
      ok(shut && await S.eval('!document.getElementById("machines-3d-views-menu") && document.activeElement === document.getElementById("machines-3d-views")'), 'viewpoints: Escape closes the menu and focus goes back to the View button');
      const cams = {};
      for (const id of ['front', 'side', 'top', 'bev']) {
        ok(await S.eval('__menu("machines-3d-views", "' + id + '")'), 'viewpoints: the ' + id + ' item is in the menu'); await waitForCamera(S);
        cams[id] = JSON.parse(await S.eval('JSON.stringify(__t.v().cam)'));
      }
      ok(await S.eval('document.activeElement === document.getElementById("machines-3d-views")'), 'viewpoints: choosing an item puts focus back on the View button');
      ok(Math.abs(cams.front.yaw) < 0.5 && Math.abs(cams.side.yaw - 90) < 0.5 && cams.top.pitch > 88, 'viewpoints: Front looks from the foot of the couch (yaw 0), Side from the right (yaw 90), Top from above', JSON.stringify([cams.front.yaw, cams.side.yaw, cams.top.pitch]));
      ok(Math.abs(cams.bev.yaw - 90) < 1 && Math.abs(cams.bev.pitch) < 1 && Math.abs(cams.bev.dist - 70) < 0.5, 'viewpoints: Beam\'s-eye at gantry 90° looks along the beam from the right (yaw 90, pitch 0)', JSON.stringify([cams.bev.yaw, cams.bev.pitch, cams.bev.dist]));
      ok(new Set(['front', 'side', 'top', 'bev'].map(k => cams[k].yaw + ',' + cams[k].pitch)).size === 4, 'viewpoints: each item gives a different camera');
      const headHidden = 'Promise.resolve(__t.v().renderNow()).then(() => __t.v().nodes.filter(n => n.mat.pick && n.mat.pick.id === "head").every(n => !n.visible))';
      ok(await S.eval(headHidden), 'viewpoints: the head\'s casing is hidden while looking down the beam');
      ok(await S.eval('(() => { const b = document.getElementById("machines-3d-views"); b.click(); const cur = document.querySelector("#machines-3d-views-menu .ui-menu-item[aria-current=true]"); b.click(); return !!cur && cur.dataset.preset === "bev"; })()'), 'viewpoints: the menu marks the viewpoint in use (aria-current)');
      // Beam's-eye stays through a click, a tap and Tab on the canvas (none moves the camera); a key that turns the camera leaves it
      const W2 = await S.eval('__t.v().w'), H2 = await S.eval('__t.v().h');
      await S.eval('__t.click(' + Math.round(W2 / 2) + ',' + Math.round(H2 / 2) + ')'); await S.wait(200);
      ok((await S.eval('__t.v().activePreset()')) === 'bev' && (await S.eval(headHidden)) && (await S.eval('String(__t.v().selected())')) !== 'head', 'Beam\'s-eye: a click on the canvas keeps the viewpoint (the casing stays hidden, the head is not picked)');
      await S.eval('__t.v().canvas.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }))'); await S.wait(100);
      ok((await S.eval('__t.v().activePreset()')) === 'bev' && (await S.eval(headHidden)), 'Beam\'s-eye: Tab on the canvas keeps it too');
      await S.eval('__t.v().canvas.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }))'); await S.wait(200);
      ok((await S.eval('__t.v().activePreset()')) === null && (await S.eval('__t.v().nodes.find(n => n.mat.pick && n.mat.pick.id === "beam").alpha')) > 0.9 && (await S.eval(headHidden)), 'Beam\'s-eye: turning the camera by a key leaves it (the beam glows again); the casing stays hidden while the camera is still inside the head');
      await S.eval('__t.v().setCamera({ dist: 500 }, false)'); await S.wait(300);
      ok(!(await S.eval(headHidden)), 'Beam\'s-eye: the casing comes back once the camera is out of the head');
      ok(await S.eval('__menu("machines-3d-views", "bev")') && (await waitForCamera(S), await S.eval(headHidden)), 'viewpoints: Beam\'s-eye again hides it');
      ok(await S.eval('__menu("machines-3d-views", "front")'), 'viewpoints: Front from the menu'); await waitForCamera(S);
      ok(!(await S.eval(headHidden)), 'viewpoints: and the next viewpoint shows it again');
      await S.eval('__t.v().setCamera({ yaw: 120, dist: 900 }, false)');
      ok(await S.eval('__menu("machines-3d-views", "home")') && (await waitForCamera(S), Math.abs((await S.eval('__t.v().cam.dist')) - (await S.eval('__t.v().home.dist'))) < 0.5), 'viewpoints: Reset view, the first item of the View menu, brings the camera home');
      // reduced motion: no animation to a viewpoint
      await S.eval('document.documentElement.setAttribute("data-motion", "reduce")');
      await S.eval('__menu("machines-3d-views", "side")');
      ok(Math.abs((await S.eval('__t.v().cam.yaw')) - 90) < 0.01, 'viewpoints: under reduced motion the camera is at the viewpoint at once');
      // saving: one "Save" menu button with the picture and the clip
      const sm = JSON.parse(await S.eval('(() => { const b = document.getElementById("machines-3d-save"); b.click(); const m = document.getElementById("machines-3d-save-menu"), it = Array.from(m.querySelectorAll(".ui-menu-item")).map(i => [i.dataset.preset, i.querySelector(".ui-menu-label").textContent]); b.click(); return JSON.stringify({ tag: b.tagName, pop: b.getAttribute("aria-haspopup"), it: it, png: !!document.getElementById("machines-3d-png") }); })()'));
      ok(sm.tag === 'BUTTON' && sm.pop === 'menu' && sm.it.length === 2 && sm.it[0][0] === 'png' && sm.it[1][0] === 'clip' && !sm.png, 'save: a "Save" menu button holds "Picture (PNG)" and "Clip (video)" (no separate PNG button)', JSON.stringify(sm));
      await S.eval('__menu("machines-3d-save", "png")'); await S.waitFor('__saved.length === 1', 10000).catch(() => {});
      ok((await S.eval('__saved.length && __saved[0].f')) === 'treatment-room.png', 'save: the picture item saves treatment-room.png', await S.eval('JSON.stringify(__saved)'));
      await S.eval('__saved.length = 0');
      // clips: the Save menu's clip item records; the toolbar shows "Cancel clip" (focused) and a quiet "Recording… n s"
      await S.eval('__menu("machines-3d-save", "clip")'); await S.wait(500);
      ok(/Recording/.test(await S.eval('document.getElementById("machines-3d-rec").textContent')) && (await S.eval('document.getElementById("machines-3d-rec").hidden')) === false && (await S.eval('document.getElementById("machines-3d-clip-cancel").hidden')) === false && (await S.eval('document.getElementById("machines-3d-save").hidden')) === true && (await S.eval('document.activeElement === document.getElementById("machines-3d-clip-cancel")')), 'clip: a quiet "Recording… n s" shows, "Cancel clip" takes the Save button\'s place and focus');
      await S.eval('document.getElementById("machines-3d-clip-cancel").click()'); await S.wait(500);
      ok((await S.eval('__saved.length')) === 0 && (await S.eval('document.getElementById("machines-3d-rec").hidden')) === true && (await S.eval('__t.v().recording()')) === null && (await S.eval('document.getElementById("machines-3d-save").hidden')) === false && (await S.eval('document.activeElement === document.getElementById("machines-3d-save")')), 'clip: cancelling saves nothing, clears the state and puts focus back on Save');
      ok((await S.eval('__streams.length')) >= 1 && (await S.eval('__live()')) === 0, 'clip: the cancelled clip\'s capture stream is stopped (' + (await S.eval('__streams.length')) + ' streams, ' + (await S.eval('__live()')) + ' live tracks)');
      await S.eval('document.documentElement.removeAttribute("data-motion")');
      // Capture correctness is independent of fill rate. Keep the real scene and recorder, at a modest
      // render size so software WebGL can meet the same 15-frame requirement as hardware rendering.
      const capture = await S.eval('(() => { const v = __t.v(); window.__captureSize = { width: v.el.style.width, fill: v.opts.fill, maxH: v.opts.maxH }; window.__orbitYaw = [v.cam.yaw]; window.__orbitSetCamera = v.setCamera; v.setCamera = function (p, a) { if (p.yaw !== undefined) __orbitYaw.push(p.yaw); return __orbitSetCamera.call(this, p, a); }; v.el.style.width = "320px"; v.opts.fill = false; v.opts.maxH = 240; v.renderNow(); return { yaw: v.cam.yaw, width: v.canvas.width, height: v.canvas.height }; })()');
      const rc = JSON.parse(await S.eval('__t.v().recordClip({ seconds: 1.5, fps: 20, file: "orbit-test", start: undefined, isDone: undefined, stop: undefined, check: undefined }).done.then(r => JSON.stringify({ saved: r.saved, bytes: r.bytes, type: r.type, seconds: r.seconds, frames: r.frames, file: r.file }))'));
      ok(rc.saved && rc.bytes > 2000 && /^video\/(webm|mp4)/.test(rc.type) && rc.seconds > 1.3 && rc.frames >= 15, 'clip: a 1.5 s orbit clip is a non-empty video (' + rc.bytes + ' bytes, ' + rc.type + ', ' + rc.frames + ' frames, ' + rc.seconds.toFixed(1) + ' s)', JSON.stringify(rc));
      const orbit = await S.eval('(() => { const ys = __orbitYaw.map(y => y - __orbitYaw[0]); return { quadrants: new Set(ys.map(y => Math.min(3, Math.floor(y / 90)))).size, monotone: ys.every((y, i) => !i || y >= ys[i - 1]), end: ys[ys.length - 1] }; })()');
      ok(orbit.quadrants === 4 && orbit.monotone && orbit.end <= 360.01, 'clip: the camera moves through all four orbit quadrants without reversing or overshooting', JSON.stringify(orbit));
      console.log('      orbit clip: ' + capture.width + ' x ' + capture.height + ', ' + rc.frames + ' frames, ' + rc.seconds.toFixed(3) + ' s, ' + rc.bytes + ' bytes');
      await S.eval('(() => { const v = __t.v(), o = __captureSize; v.setCamera = __orbitSetCamera; v.el.style.width = o.width; v.opts.fill = o.fill; v.opts.maxH = o.maxH; v.renderNow(); return true; })()');
      const sv = JSON.parse(await S.eval('JSON.stringify(__saved)'));
      ok(sv.length === 1 && sv[0].f === 'orbit-test.webm' && sv[0].size === rc.bytes && /^video\//.test(sv[0].type), 'clip: it goes through BL.save with a .webm name and the Blob\'s type', JSON.stringify(sv));
      ok((await S.eval('__live()')) === 0, 'clip: after a saved clip no capture track is left live');
      // the arc: the clip item records the arc animation and stops when the arc is done
      await S.eval('__saved.length = 0; (() => { const i = document.querySelector("#machines-room-g-field input.num"); i.value = "0"; i.dispatchEvent(new Event("change", { bubbles: true })); })()');
      await S.eval('__menu("machines-3d-save", "clip")');
      await S.waitFor('__saved.length === 1', 30000);
      const sa = JSON.parse(await S.eval('JSON.stringify(__saved[0])'));
      ok(sa.f === 'treatment-room-arc.webm' && sa.size > 2000, 'clip: the clip item records the arc and saves treatment-room-arc.webm (' + sa.size + ' bytes)', JSON.stringify(sa));
      ok(!(await S.eval('!!document.querySelector("#machines-room-play .btn-label") && /Stop/.test(document.querySelector("#machines-room-play .btn-label").textContent)')), 'clip: the arc has finished when the clip is saved');
      await S.wait(300);
      ok((await S.eval('__live()')) === 0, 'clip: after the arc clip no capture track is left live');
      // a view closed while it records: the recording is cancelled and its stream stopped
      await S.eval('(() => { const box = document.createElement("div"); box.id = "t-rec-box"; box.style.cssText = "position:fixed;left:0;top:0;width:400px"; document.body.appendChild(box); const v = BL.gl.view(box, { id: "t-rec-view", hint: false }); v.mesh(BL.gl.geo.box(2, 2, 2), {}); window.__rv = v.recordClip({ seconds: 5, fps: 20, file: "x" }); setTimeout(() => v.destroy(), 300); })()');
      await S.wait(1200);
      ok((await S.eval('__live()')) === 0 && (await S.eval('__saved.length')) === 1, 'clip: closing a view while it records stops the stream and saves nothing');
      // the object list's summary is named without its arrow glyph
      const nm = await axName(S, 'details.gl-objs > summary');
      ok(/^Objects in the scene/.test(nm), 'the object list\'s summary is named "Objects in the scene…" without the arrow glyph', JSON.stringify(nm));
      const er = S.errors();
      ok(er.length === 0, label + ': no console errors', er.slice(0, 3).join(' | '));
      await S.close(); S = null;
    }
    // ---------------- the tracks
    S = await B.launch({ width: 1280, height: 1100, dpr: 1 });
    // These checks observe animation; do not inherit the desktop's reduced-motion preference.
    await S.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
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
    // the replay of the tracks (about 6 s) moves the glow that shows through the relief, so a patch read while it runs drifts by a
    // unit or two whichever way the pointer is; read the patches once the replay has ended
    await S.waitFor('__t.v().nodes.every(n => !n.mat.timed || n.mat.time >= 1e8)', 40000).catch(() => {});
    await S.wait(500);
    ok(!!rp, 'tracks: the relief can be picked');
    // "Pause motion" and reduced motion: the replay of the tracks starts by itself after a Run, so it must stand still on request,
    // and pausing during a replay freezes it on the complete tracks (a recorded clip is the exception: it was asked for)
    {
      const st = () => S.eval('JSON.stringify((() => { const v = __t.v(); return { anims: v.anims.size, done: v.nodes.filter(n => n.mat.timed).every(n => n.mat.time >= 1e8) }; })())').then(JSON.parse);
      await S.eval('BL.ui.setMotionPaused(true); document.getElementById("pt-tr-replay").click()'); await S.wait(300);
      const p1 = await st();
      ok(p1.anims === 0 && p1.done, 'tracks: with motion paused, Replay shows the complete tracks at once and starts no animation ' + JSON.stringify(p1));
      await S.eval('BL.ui.setMotionPaused(false); document.getElementById("pt-tr-replay").click()'); await S.wait(300);
      const p2 = await st();
      ok(p2.anims === 1 && !p2.done, 'tracks: with motion running, Replay animates ' + JSON.stringify(p2));
      await S.eval('BL.ui.setMotionPaused(true)'); await S.wait(300);
      const p3 = await st();
      ok(p3.anims === 0 && p3.done, 'tracks: pressing Pause motion during a replay freezes it on the complete tracks ' + JSON.stringify(p3));
      await S.eval('BL.ui.setMotionPaused(false)');
    }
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
      // the blocker of the review: the water slab under the relief must not tint it. Read the relief's pixels from the canvas with
      // nothing hovered, with the water hovered (pointer and list), and with the water selected: all the same, to the last bit.
      const rd = () => S.canvasPixels(0, rp[0] - 4, rp[1] - 4, 9, 9).then(x => Array.from(x.data));
      await S.eval('__t.v().hover(null); __t.v().select(null)');
      const w0 = await rd();
      await S.eval('__t.v().hover("water")'); const w1 = await rd();
      const lampLabel = await S.eval('Array.from(document.querySelectorAll("#pt-tr-view .gl-label")).some(l => l.textContent === "Water" && l.classList.contains("lamp"))');
      await S.eval('__t.v().hover(null); __t.v().hover("water", "list")'); const w2 = await rd();
      await S.eval('__t.v().hover(null, "list"); __t.v().select("water")'); const w3 = await rd();
      await S.eval('__t.v().select(null)');
      ok(diff(w0, w1) === 0 && diff(w0, w2) === 0 && diff(w0, w3) === 0 && diff(w0, w0.map(() => 0)) > 0, 'tracks: hovering (pointer or list) or selecting the water leaves every pixel of the relief over it unchanged (summed differences ' + [diff(w0, w1), diff(w0, w2), diff(w0, w3)].join(', ') + ')');
      ok(lampLabel, 'tracks: hovering the water lights its label instead (the slab lies under the data)');
    }
    await S.eval('document.querySelector("details.gl-objs").open = true'); await S.wait(300);
    ok(await S.eval('Array.from(document.querySelectorAll(".gl-obj")).length >= 4 && Array.from(document.querySelectorAll(".gl-obj")).every(b => b.tagName === "BUTTON" && b.tabIndex >= 0)'), 'tracks: the entries are focusable buttons');
    await S.eval('document.querySelector(".gl-obj[data-id=tracks-p]").focus()');
    ok((await S.eval('__t.v().hovered()')) === 'tracks-p', 'tracks: focusing an entry lifts its object');
    await S.eval('document.querySelector(".gl-obj[data-id=tracks-p]").blur()');
    await S.eval('document.querySelector(".gl-obj[data-id=relief]").click()'); await S.wait(300);
    ok((await S.eval('__t.v().selected()')) === 'relief' && (await S.eval('document.querySelector(".gl-obj[data-id=relief]").getAttribute("aria-pressed")')) === 'true', 'tracks: pressing the relief entry selects it');
    const tc = {};
    for (const id of ['front', 'side', 'top', 'bev']) { await S.eval('__menu("pt-tr-3d-views", "' + id + '")'); await waitForCamera(S); tc[id] = JSON.parse(await S.eval('JSON.stringify(__t.v().cam)')); }
    ok(Math.abs(tc.front.yaw) < 0.5 && Math.abs(tc.side.yaw - 90) < 0.5 && tc.top.pitch > 87.5 && Math.abs(tc.bev.yaw + 90) < 0.5 && Math.abs(tc.bev.pitch) < 0.5, 'tracks: the four viewpoints (the last looks along the incident beam, yaw -90)', JSON.stringify([tc.front.yaw, tc.side.yaw, tc.top.pitch, tc.bev.yaw]));
    const tr = JSON.parse(await S.eval('__saved.length = 0, __t.v().recordClip({ seconds: 1.5, fps: 20, file: "tracks-test" }).done.then(r => JSON.stringify({ saved: r.saved, bytes: r.bytes, type: r.type, seconds: r.seconds, frames: r.frames }))'));
    ok(tr.saved && tr.bytes > 2000 && /^video\//.test(tr.type), 'tracks: a clip of the replay is a non-empty video (' + tr.bytes + ' bytes, ' + tr.type + ', ' + tr.frames + ' frames)', JSON.stringify(tr));
    ok(await S.eval('!!document.getElementById("pt-tr-3d-save") && !!document.getElementById("pt-tr-3d-clip-cancel") && !!document.getElementById("pt-tr-3d-views")'), 'tracks: the View and Save menu buttons are on the toolbar');
    ok((await S.eval('__live()')) === 0, 'tracks: after the clip no capture track is left live');
    const tb = JSON.parse(await S.eval('(() => { const bar = document.getElementById("pt-tr-3d-views").parentNode, els = Array.from(bar.children).filter(e => !e.hidden && e.offsetParent); return JSON.stringify(els.map(e => { const r = e.getBoundingClientRect(); return Math.round(r.top + r.height / 2); })); })()'));
    ok(Math.max(...tb) - Math.min(...tb) <= 6, 'tracks: the toolbar is one row at 1280 px', JSON.stringify(tb));
    const er2 = S.errors();
    ok(er2.length === 0, 'tracks: no console errors', er2.slice(0, 3).join(' | '));
    console.log('      scene access checks: the room (default and 8-bit path) and the tracks, with a clip of each');
  } catch (e) { ok(false, 'the scene access checks ran', e.message); }
  finally { if (S) await S.close(); }
}
// ---- 12. in a real browser: the room's beam's-eye inset. The bloom of the main view must not cross the inset's border, nor the
// inset's bloom the other way (two blur chains while an inset is on), data stays exact on both sides, a view without an inset
// pays nothing, and the real room in Beam's-eye logs no error. BL_INSET_PAGE=<built page> runs the same scene on another build
// (the check then reports the leak it measures; used once against the build from before the fix to see that the test can fail).
async function browserInsetCheck() {
  let B;
  try { B = await import('./browser.mjs'); } catch (e) { return; }
  if (!B.findBrowser()) { console.log('skip  the inset checks: no Edge or Chrome found'); return; }
  const { existsSync } = await import('node:fs');
  const page = process.env.BL_INSET_PAGE || join(here, '..', 'beamline-lab.html');
  if (!existsSync(page)) { console.log('skip  the inset checks: no built page'); return; }
  const dmax = (a, b) => Math.max(...[0, 1, 2].map(c => Math.abs(a[c] - b[c])));
  let S;
  try {
    S = await B.launch({ width: 1000, height: 800, dpr: 1 });
    // These checks observe animation; do not inherit the desktop's reduced-motion preference.
    await S.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
    await S.open(page, '');
    if (!(await S.eval('!!(BL.gl && BL.gl.supported())'))) { console.log('skip  the inset checks: the page reports no WebGL 2'); return; }
    // the scene: a main view with an inset in its top right corner (top-down cameras, 10 and 6.9 px per world unit). M: a glowing
    // line in the main view 8 px outside the inset's left edge; I: a glowing line in the inset 8 px inside it. A data patch beside
    // each (30 and 25 px away, inside the glow's skirt). withInset false: the same main scene with no inset (the control).
    const r = await S.eval(`(() => {
      const G = BL.gl, m4 = G.m4, out = {};
      const build = withInset => {
        const box = document.createElement('div'); box.id = 't-inset-box' + (withInset ? 'A' : 'B'); box.style.cssText = 'position:fixed;left:0;top:0;width:900px;z-index:99999;background:#000';
        document.body.appendChild(box);
        const v = G.view(box, { id: 't-inset-view' + (withInset ? 'A' : 'B'), aspect: 0.5, minH: 300, maxH: 600, radius: 30, hint: false, vignette: 0, camera: { target: [0, 0, 0], dist: 62, yaw: 0, pitch: 89, fov: 40, maxPitch: 89.5 } });
        const rc = { x: 900 - 250, y: 30, w: 230, h: 200 }, ic = { eye: [0, 40, 0], target: [0, 0, 0], up: [0, 0, -1], fov: 40, near: 5, far: 200 };
        if (withInset) v.setInset({ title: 'Inset', rect: () => rc, camera: () => ic });
        v.renderNow();
        const view = m4.lookAt(ic.eye, ic.target, ic.up), proj = m4.persp(ic.fov * Math.PI / 180, rc.w / rc.h, ic.near, ic.far), VPm = m4.mul(proj, view);
        const ip = p => { const o = [0, 1, 2, 3].map(i => VPm[i] * p[0] + VPm[4 + i] * p[1] + VPm[8 + i] * p[2] + VPm[12 + i]); return [rc.x + (o[0] / o[3] * 0.5 + 0.5) * rc.w, rc.y + (0.5 - o[1] / o[3] * 0.5) * rc.h]; };
        const solve = (f, px) => { const a = f(0), b = f(10); return 10 * (px - a) / (b - a); };
        const xm = solve(x => v.project([x, 0.6, 0])[0], rc.x - 8), xi = solve(x => ip([x, 0.6, 0])[0], rc.x + 8);
        const xdm = solve(x => v.project([x, 0, 0])[0], rc.x - 8 - 30), xdi = solve(x => ip([x, 0, 0])[0], rc.x + 8 + 25);
        const lamp = G.col('--lamp'), line = (x, layer) => { const s = G.segs(); for (let k = 0; k < 6; k++) s.add([x, 0.6, -40], [x, 0.6, 40], lamp, 1, 10); return v.lines(s.done(), { add: true, glow: 1, layer: layer }); };
        const nM = line(xm, 'main'), nI = withInset ? line(xi, 'inset') : null;
        const f = BL.ui.colormap('dose'), cm = f(0.35), ci = f(0.8);
        v.mesh(G.geo.plane(3.2, 3.2), { mode: 'flat', color: cm, data: true, layer: 'main', transform: m4.T(xdm, 0, 0) });
        if (withInset) v.mesh(G.geo.plane(3.2, 3.2), { mode: 'flat', color: ci, data: true, layer: 'inset', transform: m4.T(xdi, 0, 0) });
        v.renderNow();
        const k = v.dpr, px = q => [Math.round(q[0] * k), Math.round(q[1] * k)];
        return { v: v, nM: nM, nI: nI, idx: G.views.indexOf(v), w: v.canvas.width, h: v.canvas.height, rect: [rc.x * k, rc.y * k, (rc.x + rc.w) * k, (rc.y + rc.h) * k], dpr: k, path: v.path(),
          dm: px(v.project([xdm, 0, 0])), di: px(ip([xdi, 0, 0])), cm: cm, ci: ci };
      };
      window.__ti = { A: build(true), B: build(false) };
      const strip = o => ({ idx: o.idx, w: o.w, h: o.h, rect: o.rect, dpr: o.dpr, path: o.path, dm: o.dm, di: o.di, cm: o.cm, ci: o.ci });
      return { A: strip(__ti.A), B: strip(__ti.B) };
    })()`);
    if (r.A.path !== 'hdr') { console.log('skip  the inset checks: the view is not on the post path (' + r.A.path + ')'); return; }
    const set = async (o, m, i) => { await S.eval('(() => { const o = __ti.' + o + '; o.nM.show(' + m + '); if (o.nI) o.nI.show(' + i + '); })()'); };
    const cap = async o => S.canvasPixels(r[o].idx, 0, 0, r[o].w, r[o].h);
    const [x0, y0, x1, y1] = r.A.rect;
    const inRect = (x, y) => x >= x0 && x < x1 && y >= y0 && y < y1;
    // the largest difference per channel over the pixels chosen by sel(x, y)
    const worst = (a, b, sel) => { let m = 0, at = ''; for (let y = 0; y < a.height; y++) for (let x = 0; x < a.width; x++) { if (!sel(x, y)) continue; const o = 4 * (y * a.width + x), d = Math.max(Math.abs(a.data[o] - b.data[o]), Math.abs(a.data[o + 1] - b.data[o + 1]), Math.abs(a.data[o + 2] - b.data[o + 2])); if (d > m) { m = d; at = x + ',' + y; } } return { d: m, at: at }; };
    await set('A', true, true); const both = await cap('A');
    await set('A', false, true); const noM = await cap('A');
    await set('A', true, false); const noI = await cap('A');
    await set('A', true, true);
    const leakIn = worst(both, noM, inRect), leakOut = worst(both, noI, (x, y) => !inRect(x, y));
    // the glow is really there and strong enough to leak: the pixels just inside the left edge differ by a lot where the inset's own glow is removed, and the pixels
    // just outside by a lot where the main glow is removed
    const selNearIn = (x, y) => inRect(x, y) && x < x0 + 22, selNearOut = (x, y) => !inRect(x, y) && x >= x0 - 22 && x < x0 && y >= y0 && y < y1;
    const ownIn = worst(both, noI, selNearIn), ownOut = worst(both, noM, selNearOut);
    // the control: without an inset the same main glow reaches the pixels where the inset would be (what the two chains prevent)
    await set('B', true, true); const cB1 = await cap('B'); await set('B', false, true); const cB0 = await cap('B'); await set('B', true, true);
    const reach = worst(cB1, cB0, selNearIn);
    console.log('      inset bloom check: main glow leaks into the inset by ' + leakIn.d + '/255 (largest, at ' + leakIn.at + '), inset glow out of it by ' + leakOut.d + '/255 (at ' + leakOut.at + '); the same main glow reaches ' + reach.d + '/255 into where an inset would be without one; own glow beside the border: ' + ownIn.d + ' (inset) and ' + ownOut.d + ' (main) /255');
    if (process.env.BL_INSET_PAGE) return;       // another build: the numbers only
    ok(leakIn.d <= 1, 'inset: with the main view\'s glow present or removed, every pixel inside the inset is the same within 1/255 (largest ' + leakIn.d + ' at ' + leakIn.at + ')');
    ok(leakOut.d <= 1, 'inset: with the inset\'s glow present or removed, every pixel outside the inset is the same within 1/255 (largest ' + leakOut.d + ' at ' + leakOut.at + ')');
    ok(ownIn.d >= 40 && ownOut.d >= 40, 'inset: each side\'s own glow shows beside the border (inside ' + ownIn.d + '/255, outside ' + ownOut.d + '/255), so the test sees glow');
    ok(reach.d >= 8, 'inset: control, a view with no inset: the main glow reaches the pixels where the inset would be by ' + reach.d + '/255 (well over the 1/255 allowed), so the two checks above can fail');
    // data is exact on both sides with both glows beside it
    const at = (px, p) => { const o = 4 * (p[1] * px.width + p[0]); return [px.data[o], px.data[o + 1], px.data[o + 2]]; };
    let dw = 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) dw = Math.max(dw, dmax(at(both, [r.A.dm[0] + dx, r.A.dm[1] + dy]), r.A.cm), dmax(at(both, [r.A.di[0] + dx, r.A.di[1] + dy]), r.A.ci));
    ok(dw <= 2, 'inset: a colour-map data patch outside and one inside the inset, each 25 to 30 px from a bright glow, show their colour-bar colours within 2/255 (largest ' + dw + ')');
    // a view without an inset pays nothing: the same GL calls as before (two resolves, no new program, texture or framebuffer), and an inset adds one resolve-sized copy
    const cnt = await S.eval(`(() => {
      const P = WebGL2RenderingContext.prototype, names = ['blitFramebuffer', 'createProgram', 'createTexture', 'createFramebuffer', 'drawArrays', 'scissor'], saved = {}, c = {};
      for (const n of names) { saved[n] = P[n]; P[n] = function () { c[n] = (c[n] || 0) + 1; return saved[n].apply(this, arguments); }; }
      const run = o => { for (const n of names) c[n] = 0; __ti[o].v.renderNow(); const x = {}; for (const n of names) x[n] = c[n] || 0; return x; };
      let res; try { res = { B: run('B'), A: run('A') }; } finally { for (const n of names) P[n] = saved[n]; }
      return res; })()`);
    ok(cnt.B.blitFramebuffer === 2 && cnt.B.createProgram === 0 && cnt.B.createTexture === 0 && cnt.B.createFramebuffer === 0 && cnt.B.scissor === 0, 'inset: a view with no inset resolves twice and makes no program, texture, framebuffer or scissor of the second chain', JSON.stringify(cnt.B));
    ok(cnt.A.blitFramebuffer === 3 && cnt.A.createProgram === 0 && cnt.A.createTexture === 0 && cnt.A.createFramebuffer === 0 && cnt.A.drawArrays > cnt.B.drawArrays, 'inset: a view with an inset, once it has run, adds one copy and the second chain\'s passes and allocates nothing', JSON.stringify(cnt.A));
    ok(S.errors().filter(e => /BL\.gl|shader|WebGL|GL_/i.test(e)).length === 0, 'inset: the synthetic views log no shader or WebGL message', S.errors().slice(0, 2).join(' | '));
    // a lost and restored context: the second chain is made again, and the border still holds
    await S.eval('(() => { const x = __ti.A.v.gl.getExtension("WEBGL_lose_context"); __ti.x = x; x.loseContext(); })()');
    await S.waitFor('__ti.A.v.lost === true', 5000).catch(() => {});
    await S.eval('__ti.x.restoreContext()');
    await S.waitFor('__ti.A.v.lost === false', 8000).catch(() => {});
    await S.wait(300);
    await set('A', true, true); const both2 = await cap('A'); await set('A', false, true); const noM2 = await cap('A'); await set('A', true, true);
    const leak2 = worst(both2, noM2, inRect);
    ok(leak2.d <= 1 && worst(both2, noM2, (x, y) => !inRect(x, y)).d >= 40, 'inset: after a lost and restored context the second chain holds again (inside differs by ' + leak2.d + '/255)');
    await S.eval('__ti.A.v.destroy(); __ti.B.v.destroy(); document.getElementById("t-inset-boxA").remove(); document.getElementById("t-inset-boxB").remove()');
    // the real room, Beam's-eye: the inset is there, drawn, and the console stays clean
    await S.close(); S = await B.launch({ width: 1280, height: 1000, dpr: 1 });
    // These checks observe animation; do not inherit the desktop's reduced-motion preference.
    await S.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
    await B.openView(S, page, 'machines-room', {});
    await S.eval('(() => { const b = document.getElementById("machines-3d-views"); b.click(); const m = document.getElementById(b.getAttribute("aria-controls")), it = m.querySelector(".ui-menu-item[data-preset=bev]"); it.click(); })()');
    await S.wait(1500); await S.eval('BL.gl.views.forEach(v => { v.renderNow(); v.renderNow(); })');
    ok(await S.eval('!!BL.gl.views[0].insetFrame() && BL.gl.views[0].path() === "hdr"'), 'inset: the room in Beam\'s-eye shows its inset on the post path');
    const rp = await S.canvasPixels(0, 0, 0, 1, 1);
    ok(rp.width > 0, 'inset: the room in Beam\'s-eye renders');
    ok(S.errors().length === 0, 'inset: the room in Beam\'s-eye logs no console error', S.errors().slice(0, 3).join(' | '));
    console.log('      inset checks: two chains in a synthetic view with an inset, the control view, the data patches and the room in Beam\'s-eye');
  } catch (e) { ok(false, 'the inset checks ran', e.message); }
  finally { if (S) await S.close(); }
}
// ---- 12. in a real browser: the colour rules and the scene access on the planning view, the CT volume and the MR spins, and the
// colour rules on all five views, on both paths. Into each real view a flat data patch of a known colour is put beside a bright
// glowing strip (with an unmarked control patch of the same colour); the data patch must read as its exact sRGB value.
async function browserViewsCheck() {
  let B;
  try { B = await import('./browser.mjs'); } catch (e) { return; }
  if (!B.findBrowser()) { console.log('skip  the views checks: no Edge or Chrome found'); return; }
  const { existsSync } = await import('node:fs');
  const page = join(here, '..', 'beamline-lab.html');
  if (!existsSync(page)) { console.log('skip  the views checks: no built page'); return; }
  const dmax = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));
  const at = (px, x, y) => { const o = 4 * (y * px.width + x); return [px.data[o], px.data[o + 1], px.data[o + 2]]; };
  const diffSum = (a, b) => { let s = 0; for (let i = 0; i < a.length; i += 4) s += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]); return s; };
  // the page's side: __un(vi) maps a pixel of the view to a point on a plane in front of everything (so a patch drawn there is never hidden);
  // __inj(vi) puts three data patches and one control patch in a row between two glowing strips; __injDone removes them
  const LIB = `
  window.__un = vi => { const G = BL.gl, v = G.views[vi], m4 = G.m4, v3 = G.v3, M = v.matrices(), inv = m4.inv(M.vp), eye = M.eye, fwd = v3.norm(v3.sub(v.cam.target, eye)), Dz = M.near * 1.05 + 0.02;
    const f = (x, y) => { const r = G.screenRay(inv, x, y, v.w, v.h); return v3.add(eye, v3.scale(r.d, Dz / v3.dot(r.d, fwd))); }; f.n = v3.scale(fwd, -1); return f; };
  window.__inj = vi => {
    const G = BL.gl, v = G.views[vi], cm = BL.ui.colormap('dose'); v.renderNow();
    const un = __un(vi), n3 = un.n, W = v.w, H = v.h, nodes = [];
    const quad = (x0, y0, x1, y1, col, data) => { const a = un(x0, y0), b = un(x1, y0), c = un(x1, y1), d = un(x0, y1);
      nodes.push(v.mesh({ pos: new Float32Array([].concat(a, b, c, d)), nrm: new Float32Array([].concat(n3, n3, n3, n3)), uv: new Float32Array(8), idx: new Uint32Array([0, 1, 2, 0, 2, 3]) }, Object.assign({ mode: 'flat', color: col, cull: false }, data ? { data: true } : {}))); };
    const ts = [0.25, 0.55, 0.85, 0.55], cols = ts.map(t => cm(t)), cx = Math.round(W * 0.42), cy = Math.round(H * 0.5), P = 36, GAP = 10, x0 = cx - Math.round((4 * P + 3 * GAP) / 2), y0 = cy - P / 2;
    ts.forEach((t, i) => quad(x0 + i * (P + GAP), y0, x0 + i * (P + GAP) + P, y0 + P, cols[i], i < 3));
    const S = G.segs(), lamp = G.col('--lamp'), xa = x0 - 30, xb = x0 + 4 * P + 3 * GAP + 30;
    for (let k = 0; k < 6; k++) { S.add(un(xa, y0 - 12), un(xb, y0 - 12), lamp, 1, 12); S.add(un(xa, y0 + P + 12), un(xb, y0 + P + 12), lamp, 1, 12); }
    nodes.push(v.lines(S.done(), { add: true, glow: 1 }));
    window.__injNodes = nodes; v.renderNow();
    const k = v.dpr;
    return { path: v.path(), w: v.canvas.width, h: v.canvas.height, want: cols, pts: ts.map((t, i) => [Math.round((x0 + i * (P + GAP) + P / 2) * k), Math.round((y0 + P / 2) * k)]), strip: [Math.round(cx * k), Math.round((y0 - 12) * k)] };
  };
  window.__injDone = vi => { for (const n of window.__injNodes || []) n.remove(); window.__injNodes = []; BL.gl.views[vi].renderNow(); };
  // two glowing strips above and below a pixel, 6 px clear of it (CSS px)
  window.__glowAround = (vi, x, y) => { const G = BL.gl, un = __un(vi), S = G.segs(), lamp = G.col('--lamp'); for (let k = 0; k < 6; k++) { S.add(un(x - 45, y - 14), un(x + 45, y - 14), lamp, 1, 12); S.add(un(x - 45, y + 14), un(x + 45, y + 14), lamp, 1, 12); }
    window.__injNodes = [BL.gl.views[vi].lines(S.done(), { add: true, glow: 1 })]; BL.gl.views[vi].renderNow(); };
  window.__t = {
    v: () => BL.gl.views[0],
    fire(type, x, y, o) { const v = this.v(), r = v.canvas.getBoundingClientRect(); v.canvas.dispatchEvent(new PointerEvent(type, Object.assign({ clientX: r.left + x, clientY: r.top + y, pointerType: 'mouse', pointerId: 1, buttons: 0, button: 0, bubbles: true }, o || {}))); },
    hover(x, y) { this.fire('pointermove', x, y); return new Promise(r => setTimeout(r, 120)); },
    click(x, y) { this.fire('pointerdown', x, y, { buttons: 1 }); this.fire('pointerup', x, y); }
  };
  window.__saved = []; BL.save = (f, b, m) => { window.__saved.push({ f: f, size: b.size, type: b.type }); return Promise.resolve(true); };
  window.__menu = (btnId, item) => { const b = document.getElementById(btnId); b.click(); const m = document.getElementById(b.getAttribute('aria-controls')); const it = m && m.querySelector('.ui-menu-item[data-preset="' + item + '"]'); if (!it) return false; it.click(); return true; };
  true;`;
  const VIEWS5 = [['machines-room', 'the room'], ['particles-tracks', 'the tracks'], ['tps3d', 'the planning view'], ['ct3d', 'the CT volume'], ['mrspins', 'the MR spins'], ['ctroom', 'the CT scanner room']].filter(x => !process.env.BL_VIEWS_ONLY || process.env.BL_VIEWS_ONLY.split(',').includes(x[0]));      // BL_VIEWS_ONLY=ctroom: one view while developing
  const cross = {}; let S;
  try {
    for (const q of ['', 'glbasic']) {
      S = await B.launch({ width: 1280, height: 1000, dpr: 1 });
      // These checks observe animation; do not inherit the desktop's reduced-motion preference.
      await S.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
      for (const [name, nice] of VIEWS5) {
        const label = nice + (q ? ' (?glbasic, the 8-bit path)' : ' (the default path)');
        await B.openView(S, page, name, { query: q });
        if (!(await S.eval('!!(BL.gl && BL.gl.supported())'))) { console.log('skip  the views checks: no WebGL 2'); await S.close(); S = null; return; }
        await S.eval(LIB);
        // ---- (i) a data patch of a known colour beside a glowing strip, in this real view
        const vi = (B.VIEWS[name] && B.VIEWS[name].vi) || 0;       // the CT room is the CT page's second view
        const r = await S.eval('__inj(' + vi + ')');
        const px = await S.canvasPixels(vi, 0, 0, r.w, r.h);
        let worst = 0, where = '', ctlD = 0;
        r.pts.forEach((p, i) => { for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const got = at(px, p[0] + dx, p[1] + dy), d = dmax(got, r.want[i]); if (i < 3 && d > worst) { worst = d; where = 'patch ' + i + ': got ' + got.join(',') + ', colour bar ' + r.want[i].join(','); } if (i === 3 && d > ctlD) ctlD = d; } });
        const strip = at(px, r.strip[0], r.strip[1]);
        ok(!q ? r.path === 'hdr' : r.path === 'basic', label + ': the view takes the path asked for', r.path);
        ok(strip[0] > 150, label + ': the glowing strip beside the patches is drawn and bright (' + strip.join(',') + ')');
        ok(worst <= 2, label + ': three data patches of the dose map show their exact colour within 2/255 beside the glowing strip', where);
        if (r.path === 'hdr') ok(ctlD >= 4, label + ': the same colour unmarked differs by at least 4/255 (' + ctlD + '/255), so the data check can fail');
        console.log('      views colour check, ' + nice + ', ' + r.path + ' path: data patches largest difference ' + worst + '/255; unmarked control differs by ' + ctlD + '/255');
        await S.eval('__injDone(' + vi + ')');
        // ---- (ii) the views' own data, and their scene access
        if (name === 'tps3d') await tpsChecks(S, q, label);
        else if (name === 'ct3d') await ctChecks(S, q, label);
        else if (name === 'mrspins') await mrChecks(S, q, label);
        else if (name === 'ctroom') await ctRoomChecks(S, q, label);
        const er = S.errors().filter(e => !/favicon/i.test(e));
        ok(er.length === 0, label + ': no console error', er.slice(0, 2).join(' | '));
      }
      await S.close(); S = null;
    }
    if (cross.tps && cross.tps.hdr && cross.tps.basic) {
      let w = 0, cnt = 0; for (const key of Object.keys(cross.tps.basic)) { const x = cross.tps.hdr[key].vals, y = cross.tps.basic[key].vals; x.forEach((v, i) => { w = Math.max(w, dmax(v, y[i])); cnt++; }); }
      ok(cnt >= 8 && w <= 2, 'planning view: ' + cnt + ' pixels of isodose surfaces and the slice plane, with the beam glow over them, are the same on the default and 8-bit paths within 2/255 (largest ' + w + '/255)');
      console.log('      planning view data pixels, default against 8-bit path: largest difference ' + w + '/255 over ' + cnt + ' pixels');
    }
  } catch (e) { ok(false, 'the views checks ran', e.stack ? e.stack.split('\n').slice(0, 3).join(' / ') : e.message); }
  finally { if (S) await S.close(); }

  // ---------------- the planning view
  async function tpsChecks(S, q, label) {
    const hdr = !q;
    // the list: every kind of object, with real numbers in its state
    const info = JSON.parse(await S.eval('JSON.stringify(BL.gl.views[0].objectsInfo())')), ids = info.map(o => o.id), st = id => (info.find(o => o.id === id) || {}).state || '';
    if (hdr) {
      ok(ids.includes('plane') && ids.includes('body') && ids.includes('beam-1') && ids.includes('beam-2') && ids.some(i => /^struct-/.test(i)) && ids.some(i => /^iso-\d+$/.test(i)), label + ': the list holds the slice plane, the body, the beams, the structures and the isodose surfaces', ids.join(','));
      ok(/^gantry \d+° \(IEC 61217\), field [\d.]+ cm at the isocentre, \d+ MU/.test(st('beam-1')) && /^\d+% of the prescription, [\d.]+ cGy/.test(st(ids.find(i => /^iso-/.test(i)))) && /^(target|organ at risk|bone|lung|metal insert), [\d.]+ cm² in the slice/.test(st(ids.find(i => /^struct-/.test(i)))), label + ': entries state a gantry angle, a level in % and cGy, and a structure\'s kind and area', st('beam-1') + ' | ' + st(ids.find(i => /^iso-/.test(i))));
      await S.eval('document.querySelector("#tps-3d-view details.gl-objs, details.gl-objs").open = true'); await S.wait(300);
      const ent = JSON.parse(await S.eval('JSON.stringify(Array.from(document.querySelectorAll(".gl-obj")).map(b => [b.tagName, b.tabIndex >= 0, b.getAttribute("aria-pressed"), b.textContent.length > 8]))'));
      ok(ent.length === ids.length && ent.every(e => e[0] === 'BUTTON' && e[1] && e[2] === 'false' && e[3]), label + ': each entry is a focusable button with a name', ent.length + ' of ' + ids.length);
      ok((await S.eval('document.querySelector(".gl-objs-note").textContent')).includes('y down from the slice'), label + ': the axes sentence says where x, y and z point');
      ok(/^x [\d.]+, y [\d.]+, z -?[\d.]+ cm$/.test(await S.eval('document.querySelector(".gl-obj[data-id=beam-1] .gl-obj-pos").textContent')), label + ': a position is written in the slice\'s own cm');
      // toolbar: View menu (home, front, side, top), a plain picture button, one row
      const tb = JSON.parse(await S.eval('(() => { const b = document.getElementById("tps-3d-views"); b.click(); const m = document.getElementById(b.getAttribute("aria-controls")), items = Array.from(m.querySelectorAll(".ui-menu-item")).map(i => i.dataset.preset); b.click(); const bar = b.parentNode, els = Array.from(bar.children).filter(e => !e.hidden && e.offsetParent), mids = els.map(e => { const r = e.getBoundingClientRect(); return Math.round(r.top + r.height / 2); }); return JSON.stringify({ items: items, png: !!document.getElementById("tps-3d-png"), save: !!document.getElementById("tps-3d-save"), mids: mids, small: Math.min.apply(null, Array.from(bar.querySelectorAll("button, span")).filter(e => e.offsetParent).map(e => parseFloat(getComputedStyle(e).fontSize))) }); })()'));
      ok(tb.items.join() === 'home,front,side,top' && tb.png && !tb.save, label + ': the View menu has Reset view, Front, Side and Top; Save stays a plain picture button (no clip)', JSON.stringify(tb.items));
      ok(Math.max(...tb.mids) - Math.min(...tb.mids) <= 6 && tb.small >= 12, label + ': the toolbar is one row, text 12 px or more (' + tb.mids.length + ' items, smallest ' + tb.small + ' px)', JSON.stringify(tb.mids));
      const cams = {};
      for (const id of ['front', 'side', 'top']) { await S.eval('__menu("tps-3d-views", "' + id + '")'); await waitForCamera(S); cams[id] = JSON.parse(await S.eval('JSON.stringify(BL.gl.views[0].cam)')); }
      ok(Math.abs(cams.front.yaw) < 0.5 && Math.abs(cams.front.pitch) < 0.5 && Math.abs(cams.side.yaw - 90) < 0.5 && cams.top.pitch > 87.5, label + ': Front looks along the couch (yaw 0, pitch 0), Side across it (yaw 90) and Top from above', JSON.stringify([cams.front.yaw, cams.side.yaw, cams.top.pitch]));
    }
    // the slice plane: the texels are the CT grey washed with the dose colour map (BL.ui.colormap('dose')), and the screen shows them exactly.
    // Beams hidden (their glow is light over the plane), the camera along the couch so the plane is seen straight on.
    const pl = await S.eval(`(() => {
      const v = BL.gl.views[0], T = BL.tps3d.active, G = BL.tps.grid(), r = BL.tps.current(), k = BL.tps.normK(r), ref = T.ref, lut = BL.ui.colormap('dose').lut;
      T.nodes.beams.forEach(n => n.show(false)); v.setCamera({ yaw: 0, pitch: 0 }, false); v.renderNow();
      const node = v.nodes.find(n => n.mat.pick && n.mat.pick.id === 'plane'), nx = G.nx, ny = G.ny, h = G.h, tex = node.mat.texture, arr = tex.data, tx = c => [arr[4 * c], arr[4 * c + 1], arr[4 * c + 2]], want = c => BL.tps3d.texel(G.body[c] ? G.hu[c] : 0, r.dose[c] * k / (1.1 * ref), lut);
      // every texel that is drawn (alpha above 0, the rim's included: no skipping of the low-alpha ones) holds the colour map's colour; rim: the part-alpha ones
      let cnt = 0, worstF = 0, nRim = 0, nImg = tex.constructor.name === 'ImageData' ? 1 : 0; const cand = [], rimC = [];
      for (let c = 0; c < nx * ny; c++) { if (arr[4 * c + 3] === 0) continue; const e = want(c), t = tx(c); cnt++; worstF = Math.max(worstF, Math.abs(e[0] - t[0]), Math.abs(e[1] - t[1]), Math.abs(e[2] - t[2])); if (arr[4 * c + 3] < 255) { nRim++; if (arr[4 * c + 3] >= 200 && c % nx > 1 && c % nx < nx - 2 && Math.floor(c / nx) > 1 && Math.floor(c / nx) < ny - 2) rimC.push(c); } }
      for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
        const c = j * nx + i; if (arr[4 * c + 3] < 254) continue;       // (only the picks below need clean neighbours; the exactness loop above skips nothing)
        const f = r.dose[c] * k / (1.1 * ref), t = tx(c);
        let g = 0, good = true; for (const d of [-1, 1, -nx, nx]) { if (arr[4 * (c + d) + 3] < 254) { good = false; break; } const u = tx(c + d); g = Math.max(g, Math.abs(u[0] - t[0]), Math.abs(u[1] - t[1]), Math.abs(u[2] - t[2])); }
        if (good && f > 0.25) cand.push({ c: c, i: i, j: j, f: f, g: g, t: t });
      }
      const bands = [[0.25, 0.5], [0.5, 0.75], [0.75, 0.95], [0.95, 9]], picks = [];
      // the expected colour at a screen pixel is the texture filtered linearly at the point of the plane under the pixel's centre
      const Mx = v.matrices(), inv = BL.gl.m4.inv(Mx.vp), kd = v.dpr, bil = (X, Y) => { const u = (X + nx * h / 2) / h - 0.5, w = (ny * h / 2 - Y) / h - 0.5, i0 = Math.floor(u), j0 = Math.floor(w), fu = u - i0, fw = w - j0, o = [0, 0, 0];
        for (const [di, dj, wt] of [[0, 0, (1 - fu) * (1 - fw)], [1, 0, fu * (1 - fw)], [0, 1, (1 - fu) * fw], [1, 1, fu * fw]]) { const c = Math.min(ny - 1, Math.max(0, j0 + dj)) * nx + Math.min(nx - 1, Math.max(0, i0 + di)); for (let q = 0; q < 3; q++) o[q] += wt * arr[4 * c + q]; } return o; };
      for (const b of bands) { const l = cand.filter(x => x.f >= b[0] && x.f < b[1]).sort((a, c) => a.g - c.g).slice(0, 2); for (const m of l) { const q = v.project([-nx * h / 2 + (m.i + 0.5) * h, ny * h / 2 - (m.j + 0.5) * h, 0]), px = [Math.round(q[0] * kd), Math.round(q[1] * kd)], r = BL.gl.screenRay(inv, (px[0] + 0.5) / kd, (px[1] + 0.5) / kd, v.w, v.h), s = -r.o[2] / r.d[2]; picks.push({ f: m.f, g: m.g, t: bil(r.o[0] + s * r.d[0], r.o[1] + s * r.d[1]), px: px }); } }
      // the rim: texels of part alpha, seen on the screen; the expected colour is the colour map's, filtered linearly (not read from the texture);
      // in a narrow pane the plane may reach past the sides of the picture, so only texels inside it are read
      const bilE = (X, Y) => { const u = (X + nx * h / 2) / h - 0.5, w = (ny * h / 2 - Y) / h - 0.5, i0 = Math.floor(u), j0 = Math.floor(w), fu = u - i0, fw = w - j0, o = [0, 0, 0];
        for (const [di, dj, wt] of [[0, 0, (1 - fu) * (1 - fw)], [1, 0, fu * (1 - fw)], [0, 1, (1 - fu) * fw], [1, 1, fu * fw]]) { const e = want(Math.min(ny - 1, Math.max(0, j0 + dj)) * nx + Math.min(nx - 1, Math.max(0, i0 + di))); for (let q = 0; q < 3; q++) o[q] += wt * e[q]; } return o; };
      const rimPicks = []; for (let q0 = 0; q0 < rimC.length && rimPicks.length < 12; q0 += Math.max(1, Math.floor(rimC.length / 12))) { const c = rimC[q0], i = c % nx, j = Math.floor(c / nx), q = v.project([-nx * h / 2 + (i + 0.5) * h, ny * h / 2 - (j + 0.5) * h, 0]), px = [Math.round(q[0] * kd), Math.round(q[1] * kd)], r2 = BL.gl.screenRay(inv, (px[0] + 0.5) / kd, (px[1] + 0.5) / kd, v.w, v.h), s2 = -r2.o[2] / r2.d[2]; if (px[0] > 2 && px[1] > 2 && px[0] < v.canvas.width - 3 && px[1] < v.canvas.height - 3) rimPicks.push({ a: arr[4 * c + 3], t: bilE(r2.o[0] + s2 * r2.d[0], r2.o[1] + s2 * r2.d[1]), px: px }); }
      const hu = G.hu; v.renderNow();
      return { cnt: cnt, nRim: nRim, nImg: nImg, rimPicks: rimPicks, worstF: worstF, picks: picks, w: v.canvas.width, h: v.canvas.height, corner: v.project([-nx * h / 2 + 0.5, ny * h / 2 - 0.5, 0]), centre: v.project([0, 0, 0]) };
    })()`);
    const ppx = await S.canvasPixels(0, 0, 0, pl.w, pl.h);
    const per = pl.picks.map(p => dmax(at(ppx, p.px[0], p.px[1]), p.t)), wAll = Math.max(...per);
    await S.eval('BL.tps3d.active.nodes.shells.forEach(n => n.show(false))');
    const ppx2 = await S.canvasPixels(0, 0, 0, pl.w, pl.h); let wp = 0; for (const p of pl.picks) wp = Math.max(wp, dmax(at(ppx2, p.px[0], p.px[1]), p.t));
    await S.eval('BL.tps3d.active.nodes.shells.forEach(n => n.show(true))');
    ok(pl.picks.length >= 3, label + ': the slice plane has texels at several dose levels to compare (' + pl.picks.length + ')');
    ok(pl.nRim > 50 && pl.nImg === 1, label + ': the plane\'s texture has a rim of part-alpha texels (' + pl.nRim + ') and keeps them unpremultiplied (an ImageData), so the next check covers them');
    ok(pl.worstF <= 2 / 255 * 255 && pl.worstF <= 1, label + ': every drawn texel of the slice plane (' + pl.cnt + ', ' + pl.nRim + ' of them on the rim, none skipped) equals the CT grey washed with BL.ui.colormap(\'dose\') to within one level (largest ' + pl.worstF.toFixed(2) + ')');
    let wrim = 0; for (const p of pl.rimPicks) wrim = Math.max(wrim, dmax(at(ppx2, p.px[0], p.px[1]), p.t));
    ok(pl.rimPicks.length >= 6 && wrim <= 2, label + ': the plane\'s rim texels (alpha 200 to 254, ' + pl.rimPicks.length + ' of them) show the colour map\'s colour on the screen within 2/255 (largest ' + wrim.toFixed(1) + ')');
    console.log('      planning plane rim, ' + (q ? '8-bit' : 'default') + ' path: ' + pl.nRim + ' of ' + pl.cnt + ' drawn texels are rim texels; texel against colour map ' + pl.worstF.toFixed(2) + ' levels; ' + pl.rimPicks.length + ' rim texels on screen against the colour map ' + wrim.toFixed(1) + '/255');
    ok(wp <= 2, label + ': the plane seen straight on (isodose surfaces hidden, as they are drawn over it) shows its texels within 2/255 at ' + pl.picks.length + ' dose levels (' + pl.picks.map(p => (100 * p.f).toFixed(0) + '%').join(', ') + ' of the scale), largest ' + wp + '/255');
    console.log('      planning plane, ' + (q ? '8-bit' : 'default') + ' path: texel against colour map ' + pl.worstF.toFixed(2) + ' levels; screen against texel ' + wp + '/255 at ' + pl.picks.length + ' dose levels (' + wAll + '/255 with the isodose surfaces drawn over it, per pick ' + per.join(',') + ')');
    if (hdr) {
      // picking the plane: inside the body it is the plane; in the corner outside the outline (cut out by the texture) it is not
      const pc = await S.eval('(() => { const v = BL.gl.views[0], c = ' + JSON.stringify(pl.centre) + ', k = ' + JSON.stringify(pl.corner) + ', a = v.pickAt(c[0], c[1]), b = v.pickAt(k[0], k[1]); return { centre: a && a.id, corner: b && b.id }; })()');
      ok(pc.centre === 'plane' && pc.corner !== 'plane', label + ': the plane is picked inside the body outline and not in the cut-out corner (' + pc.centre + ', ' + pc.corner + ')');
    }
    // the data in the scene, with the beams' glow over it: the plane (default view), then the isodose surfaces (plane off). Bloom on and
    // off, and a hover or a selection of the body or a structure (translucent covers), must not change a pixel of the data.
    await S.eval('(() => { const v = BL.gl.views[0], T = BL.tps3d.active; T.nodes.beams.forEach(n => n.show(true)); v.reset(false); v.renderNow(); })()');
    const scan = async kindOf => S.eval('(() => { const v = BL.gl.views[0], W = v.w, H = v.h, out = []; const kind = ' + kindOf + ';' +
      ' for (let y = 24; y < H - 24; y += 16) for (let x = 24; x < W - 24; x += 16) { if (out.length >= 10) return out; const a = v.pickAt(x, y), k = a && kind(a.id); if (!k) continue; if ([[5, 0], [-5, 0], [0, 5], [0, -5]].every(d => { const b = v.pickAt(x + d[0], y + d[1]); return b && b.id === a.id; })) out.push([x, y, a.id]); } return out; })()');
    const dpr = await S.eval('BL.gl.views[0].dpr'), dev = p => [Math.round(p[0] * dpr), Math.round(p[1] * dpr)], W = await S.eval('BL.gl.views[0].canvas.width'), H = await S.eval('BL.gl.views[0].canvas.height');
    const read = async () => S.canvasPixels(0, 0, 0, W, H);
    const nb = (pts, a, b) => { let w = 0; for (const p of pts) { const [x, y] = dev(p); for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) w = Math.max(w, dmax(at(a, x + dx, y + dy), at(b, x + dx, y + dy))); } return w; };
    const hv = async (id, how) => { await S.eval('(() => { const v = BL.gl.views[0]; v.hover(null); v.select(null); ' + (how === 'select' ? 'v.select("' + id + '")' : how === 'list' ? 'v.hover("' + id + '", "list")' : 'v.hover("' + id + '")') + '; v.renderNow(); })()'); const p = await read(); await S.eval('(() => { const v = BL.gl.views[0]; v.hover(null); v.select(null); })()'); return p; };
    const stage = async (key, what) => {
      let pts;
      if (hdr) pts = await scan(key === 'plane' ? 'id => id === "plane"' : 'id => /^iso-/.test(id)'); else pts = ((cross.tps || {}).hdr || {})[key] ? cross.tps.hdr[key].pts : [];
      const base = await read();
      if (hdr) {
        ok(pts.length >= 4, label + ': ' + what + ' can be found by picking in the default view (' + pts.length + ' points)');
        await S.eval('BL.gl.views[0].setBloom(0)'); const noBloom = await read(); await S.eval('BL.gl.views[0].setBloom(1)');
        const wb = nb(pts, base, noBloom); let bloomPx = 0; for (let i = 0; i < base.data.length; i += 4) if (Math.abs(base.data[i] - noBloom.data[i]) + Math.abs(base.data[i + 1] - noBloom.data[i + 1]) + Math.abs(base.data[i + 2] - noBloom.data[i + 2]) > 6) bloomPx++;
        ok(wb <= 1, label + ': switching the bloom off changes no pixel of ' + what + ' beside the beams\' glow (largest ' + wb + '/255 over ' + pts.length + ' points)');
        ok(bloomPx > 50, label + ': the same switch changes the picture elsewhere (' + bloomPx + ' pixels), so the bloom is on and the check can fail');
        // the covers (body, structures) and the beams' glow: hovered by the pointer, hovered in the list and selected. A beam's glow is light added over
        // the data, so its highlight must not lift it (tint: false: the beam's label shows it); the unhovered glow is still there, in base and in every state
        const covers = ['body'].concat(ids.filter(i => /^struct-/.test(i)), ids.filter(i => /^beam-/.test(i)));
        let wc = 0, wBeam = 0; for (const id of covers) for (const how of ['hover', 'list', 'select']) { const d = nb(pts, base, await hv(id, how)); wc = Math.max(wc, d); if (/^beam-/.test(id)) wBeam = Math.max(wBeam, d); }
        ok(wc === 0, label + ': hovering (pointer or list) or selecting the body, any structure or any beam leaves every pixel of ' + what + ' unchanged (' + covers.length + ' objects, largest ' + wc + '/255, beams ' + wBeam + '/255)');
        console.log('      planning view, ' + what + ' beside the beams\' glow: bloom on against off changes them by ' + wb + '/255 (' + bloomPx + ' other pixels change); hovering or selecting a cover changes them by ' + wc + '/255');
        if (key === 'shell') {
          // the control: the same hover on a beam that is not marked tint: false does lift its glow over the data, so the check above can fail
          await S.eval('BL.tps3d.active.nodes.beams.forEach(n => { n.mat.pick.tint = true; })');
          const bm = await hv('beam-1', 'list'); let bc = 0, bw = 0; for (const p of pts) { const [x, y] = dev(p); const d = dmax(at(base, x, y), at(bm, x, y)); if (d > 0) bc++; bw = Math.max(bw, d); }
          await S.eval('BL.tps3d.active.nodes.beams.forEach(n => { n.mat.pick.tint = false; })');
          ok(bc >= 4 && bw >= 4, label + ': a beam that is not tint: false does lift its glow over the isodose surfaces when hovered (' + bc + ' of ' + pts.length + ' points change, up to ' + bw + '/255), so the beam check above can fail');
          console.log('      planning view, isodose surfaces: hovering or selecting a beam changes them by ' + wBeam + '/255 (a beam left tinted changes ' + bc + ' of ' + pts.length + ' points, up to ' + bw + '/255)');
          // the beam's label shows the hover and the selection instead
          const lb = async (how, id) => { await S.eval('(() => { const v = BL.gl.views[0]; v.hover(null); v.hover(null, "list"); v.select(null); ' + (how === 'select' ? 'v.select("' + id + '")' : how === 'list' ? 'v.hover("' + id + '", "list")' : 'v.hover("' + id + '")') + '; })()'); const c = await S.eval('(BL.tps3d.active.labels.find(l => l.bid === "' + id + '") || { el: { className: "?" } }).el.className'); await S.eval('(() => { const v = BL.gl.views[0]; v.hover(null); v.hover(null, "list"); v.select(null); })()'); return c; };
          const bid = await S.eval('(BL.tps3d.active.labels.find(l => l.kind === "beam" && !l.base) || {}).bid');
          const cH = await lb('hover', bid), cL = await lb('list', bid), cS = await lb('select', bid), c0 = await S.eval('(BL.tps3d.active.labels.find(l => l.bid === "' + bid + '")).el.className');
          ok(/lamp/.test(cH) && /lamp/.test(cL) && /lamp/.test(cS) && !/lamp/.test(c0), label + ': a beam\'s label turns to the lamp colour when it is hovered, hovered in the list or selected, and back afterwards (' + bid + ': ' + [cH, cL, cS, c0].join(' | ') + ')');
          await S.eval('__t.click(' + pts[0][0] + ',' + pts[0][1] + ')');
          ok((await S.eval('BL.gl.views[0].selected()')) === pts[0][2], label + ': a click on an isodose surface selects it (' + pts[0][2] + ')');
          await S.eval('BL.gl.views[0].select(null)');
        }
        cross.tps = cross.tps || {}; (cross.tps.hdr = cross.tps.hdr || {})[key] = { pts: pts, vals: pts.map(p => { const d = dev(p); return at(base, d[0], d[1]); }) };
      } else if (pts.length) { (cross.tps.basic = cross.tps.basic || {})[key] = { vals: pts.map(p => { const d = dev(p); return at(base, d[0], d[1]); }) }; }
    };
    await stage('plane', 'the slice plane');
    await S.eval('document.getElementById("tps-3d-plane-none").click()'); await S.wait(500); await S.eval('BL.gl.views[0].reset(false); BL.gl.views[0].renderNow()');
    await stage('shell', 'the isodose surfaces');
    if (hdr) {
      // the structures can be picked too (the target is looked through the translucent body)
      const prostate = ids.find(i => /struct-(prostate|tumour|target|gtv)/.test(i)) || ids.find(i => /^struct-/.test(i));
      const pick = await S.eval('(() => { const v = BL.gl.views[0], o = v.objectsInfo().find(x => x.id === "' + prostate + '"), q = v.project(o.position), a = v.pickAt(q[0], q[1]); return a && a.id; })()');
      ok(!!pick, label + ': a point at the centre of ' + prostate + ' picks something in the scene (' + pick + ')');
      // the coronal and sagittal planes: the slider's range, the plane's limit and the list's text are one and the same
      for (const dir of ['coronal', 'sagittal']) {
        const pp = JSON.parse(await S.eval('(() => { document.getElementById("tps-3d-plane-' + dir + '").click(); const i = document.getElementById("tps-3d-pos-range"), v = BL.gl.views[0], G = BL.tps.grid(); const lim = BL.tps3d.planeLim("' + dir + '", G), smax = +i.max, smin = +i.min; i.value = i.max; i.dispatchEvent(new Event("input", { bubbles: true })); v.renderNow(); const n = v.nodes.find(n => n.mat.pick && n.mat.pick.id === "plane"), o = v.objectsInfo().find(x => x.id === "plane"); const at = "' + dir + '" === "coronal" ? G.ny * G.h / 2 - n.M[13] : n.M[12] + G.nx * G.h / 2; return JSON.stringify({ lim: lim, smax: smax, smin: smin, half: "' + dir + '" === "coronal" ? G.ny * G.h / 2 : G.nx * G.h / 2, at: at, state: o.state, want: BL.fmt.fix(at, 1) }); })()'));
        ok(pp.smax === pp.lim && pp.smin === -pp.lim && pp.lim <= pp.half && pp.lim > pp.half - 0.5 && pp.state.includes(' ' + pp.want + ' cm'), label + ': the ' + dir + ' plane at the slider\'s end: the slider reaches ' + pp.smax + ' cm, the limit is ' + pp.lim + ' (half the slice ' + pp.half + '), the plane is at ' + pp.want + ' cm and the list says "' + pp.state + '"');
      }
    }
  }

  // ---------------- the CT volume
  async function ctChecks(S, q, label) {
    const hdr = !q;
    const info = JSON.parse(await S.eval('JSON.stringify(BL.gl.views[0].objectsInfo())')), ids = info.map(o => o.id), st = id => (info.find(o => o.id === id) || {}).state || '';
    if (hdr) {
      ok(['phantom', 'slice', 'cut', 'box'].every(i => ids.includes(i)), label + ': the list holds the phantom, the scanned slice, the cut plane and the scan field', ids.join(','));
      ok(/^Thorax, (composite rendering|maximum intensity projection), window \d+ HU at -?\d+ HU$/.test(st('phantom')) && /^thickness [\d.]+ mm/.test(st('slice')) && /^field of view [\d.]+ × [\d.]+ cm/.test(st('box')) && /^(none|transverse|coronal|sagittal)/.test(st('cut')), label + ': entries state the rendering and window, the slice thickness, the field and the cut', [st('phantom'), st('slice')].join(' | '));
      await S.eval('document.querySelector("details.gl-objs").open = true'); await S.wait(300);
      ok((await S.eval('document.querySelector(".gl-objs-note").textContent')).includes('ray marching'), label + ': the list says the volume is ray marched and cannot be clicked');
      ok(await S.eval('Array.from(document.querySelectorAll(".gl-obj")).length === ' + ids.length + ' && Array.from(document.querySelectorAll(".gl-obj")).every(b => b.tagName === "BUTTON" && b.tabIndex >= 0)'), label + ': each entry is a focusable button');
      const tb = JSON.parse(await S.eval('(() => { const b = document.getElementById("ct-3d-views"); b.click(); const m = document.getElementById(b.getAttribute("aria-controls")), items = Array.from(m.querySelectorAll(".ui-menu-item")).map(i => i.dataset.preset); b.click(); const bar = b.parentNode, els = Array.from(bar.children).filter(e => !e.hidden && e.offsetParent), mids = els.map(e => { const r = e.getBoundingClientRect(); return Math.round(r.top + r.height / 2); }); return JSON.stringify({ items: items, png: !!document.getElementById("ct-3d-png"), save: !!document.getElementById("ct-3d-save"), mids: mids }); })()'));
      ok(tb.items.join() === 'home,front,side,top' && tb.png && !tb.save && Math.max(...tb.mids) - Math.min(...tb.mids) <= 6, label + ': View menu (Reset view, Front, Side, Top), a plain picture button, one row', JSON.stringify(tb));
      // the amber slice outline and the scan field can be picked (they are lines); the volume cannot
      const pk = await S.eval('(() => { const v = BL.gl.views[0], R = BL.ct.state().st.sfov / 2, t = BL.ct.state().st.slice / 20, p = (q) => { const x = v.pickAt(q[0], q[1]); return x && x.id; }; const edges = [[R, R], [-R, R], [R, -R], [-R, -R]].map(e => p(v.project([e[0], e[1], 4.5]))).concat([[R, R], [-R, R], [R, -R], [-R, -R]].map(e => p(v.project([e[0], e[1], -4.5])))); return { slice: p(v.project([0, R, t])), box: edges.includes("box") ? "box" : edges.join(), middle: p(v.project([0, 0, 0])) }; })()');
      ok(pk.slice === 'slice' && pk.box === 'box' && pk.middle === null, label + ': a point on the amber outline picks "slice", on the field\'s edge "box", and the middle of the volume picks nothing (' + JSON.stringify(pk) + ')');
      const cams = {};
      for (const id of ['front', 'side', 'top']) { await S.eval('__menu("ct-3d-views", "' + id + '")'); await waitForCamera(S); cams[id] = JSON.parse(await S.eval('JSON.stringify(BL.gl.views[0].cam)')); }
      ok(Math.abs(cams.front.yaw) < 0.5 && Math.abs(cams.front.pitch) < 0.5 && Math.abs(cams.side.yaw - 90) < 0.5 && cams.top.pitch > 87.5, label + ': Front looks along the couch, Side across it, Top from above', JSON.stringify([cams.front.yaw, cams.side.yaw, cams.top.pitch]));
      // the open list keeps up with the page's own controls: the window, the rendering and the cut
      await S.eval('(() => { const Vc = BL.ct.state(); Vc.st.wl = 40; Vc.st.ww = 400; document.getElementById("ct-3d-mode-mip").click(); document.getElementById("ct-3d-clip-coronal").click(); })()'); await S.wait(450);
      const ls = JSON.parse((await S.eval('JSON.stringify({ phantom: document.querySelector(".gl-obj[data-id=phantom] .gl-obj-state").textContent, cut: document.querySelector(".gl-obj[data-id=cut] .gl-obj-state").textContent })')).replace(/\u00a0/g, ' '));
      ok(/maximum intensity projection, window 400 HU at 40 HU$/.test(ls.phantom) && /^coronal plane at y 0\.0 cm/.test(ls.cut), label + ': the open list follows a new window, rendering and cut (' + ls.phantom + ' | ' + ls.cut + ')');
      // an entry without a node (the volume, the cut plane) looks at its place and keeps the camera's distance, it does not zoom to the minimum
      const fr = {};
      for (const id of ['phantom', 'cut']) { fr[id] = JSON.parse(await S.eval('(() => { const v = BL.gl.views[0]; v.select(null); v.setCamera({ target: [3, 2, 1], dist: 70, yaw: 38, pitch: 22 }, false); document.querySelector(".gl-obj[data-id=' + id + ']").click(); return JSON.stringify({ home: v.home.dist }); })()')); await waitForCamera(S); fr[id].cam = JSON.parse(await S.eval('JSON.stringify({ dist: BL.gl.views[0].cam.dist, target: Array.from(BL.gl.views[0].cam.target) })')); }
      ok(['phantom', 'cut'].every(id => fr[id].cam.dist > 0.8 * fr[id].home && Math.hypot.apply(null, fr[id].cam.target) < 0.5), label + ': pressing "Phantom (volume)" or "Cut plane" in the list centres the camera on it at the page\'s own distance, not at the nearest zoom (' + JSON.stringify([fr.phantom.cam.dist, fr.cut.cam.dist, fr.phantom.home]) + ')');
      const nd = JSON.parse(await S.eval('(() => { const v = BL.gl.views[0]; v.objectInfo("t-virt", { name: "A virtual entry", virtual: true, position: () => [2, 0, 0] }); v.select(null); v.setCamera({ target: [0, 0, 0], dist: 70 }, false); v.select("t-virt", { frame: true }); return JSON.stringify({ a: v.cam.dist }); })()'));
      await waitForCamera(S); const nd2 = JSON.parse(await S.eval('JSON.stringify({ dist: BL.gl.views[0].cam.dist, x: BL.gl.views[0].cam.target[0] })'));
      ok(Math.abs(nd2.dist - 70) < 0.5 && Math.abs(nd2.x - 2) < 0.2, label + ': a virtual entry with no frame of its own is looked at without changing the distance (' + JSON.stringify(nd2) + ')');
      await S.eval('(() => { const v = BL.gl.views[0]; v.select(null); v.reset(false); })()');
    }
    // the volume against the CPU's ray march: maximum intensity projection, so the pixel is s + (1 - s) times the background, with s the
    // windowed maximum along the ray (BL.gl.march). A window across soft tissue puts the pixels at mid grey.
    const cp = await S.eval(`(() => {
      const G = BL.gl, v = G.views[0], Vc = BL.ct.state(), M = Vc.vol3d, vol = M.vol, hu = vol.hu, mats = Object.keys(hu).filter(k => k !== 'air');
      document.getElementById('ct-3d-mode-mip').click(); document.getElementById('ct-3d-clip-none').click();
      const soft = mats.slice().sort((a, b) => Math.abs(hu[a] - 40) - Math.abs(hu[b] - 40))[0];
      Vc.st.wl = 0; Vc.st.ww = 2200; M.update(); v.setCamera({ yaw: 0, pitch: 0 }, false); v.renderNow();
      const node = v.nodes.find(n => n.kind === 'volume'), lo = node.mat.lo, hi = node.mat.hi, Mx = v.matrices(), inv = G.m4.inv(Mx.vp), eye = Mx.eye, W = v.w, H = v.h;
      const val = (x, y) => { const r = G.screenRay(inv, x, y, W, H); return G.march(vol, eye, r.d, { mode: 'mip', lo: lo, hi: hi, steps: 512 }).value; };
      const cand = [];
      // a 4 px grid (5 px until v4): the view is 14 px narrower beside the 248 px sidebar, and a 5 px grid then missed the third grey level
      for (let y = 30; y < H - 30; y += 4) for (let x = 30; x < W - 30; x += 4) { const m = val(x, y); if (m < 0.1 || m > 0.9) continue; if ([[4, 0], [-4, 0], [0, 4], [0, -4]].every(d => Math.abs(val(x + d[0], y + d[1]) - m) < 0.012)) cand.push({ x: x, y: y, m: m }); }
      cand.sort((a, b) => a.m - b.m); const picks = []; for (const c of cand) if (!picks.length || c.m - picks[picks.length - 1].m > 0.03) picks.push(c);
      const op = []; for (let y = 30; y < H - 30; y += 5) for (let x = 30; x < W - 30; x += 5) { if (op.length) break; if (val(x, y) > 0.995 && [[4, 0], [-4, 0], [0, 4], [0, -4]].every(d => val(x + d[0], y + d[1]) > 0.995)) op.push({ x: x, y: y, m: 1 }); }
      const k = v.dpr; return { soft: soft, hu: hu[soft], lo: lo, hi: hi, mode: node.mat.mode, w: v.canvas.width, h: v.canvas.height, opaque: op.map(c => ({ css: [c.x, c.y], px: [Math.round(c.x * k), Math.round(c.y * k)] })), picks: picks.slice(0, 6).map(c => ({ m: c.m, css: [c.x, c.y], px: [Math.round(c.x * k), Math.round(c.y * k)] })) };
    })()`);
    ok(cp.mode === 'mip' && cp.picks.length >= 3, label + ': the volume is in maximum-intensity mode with a soft-tissue window and has ' + cp.picks.length + ' smooth mid-grey places to compare (' + cp.soft + ', window ' + cp.lo + ' to ' + cp.hi + ' HU)');
    await S.eval('BL.gl.views[0].nodes.find(n => n.kind === "volume").show(false)'); const bg = await S.canvasPixels(0, 0, 0, cp.w, cp.h);
    await S.eval('BL.gl.views[0].nodes.find(n => n.kind === "volume").show(true)'); const withV = await S.canvasPixels(0, 0, 0, cp.w, cp.h);
    let wv = 0, wd = '';
    for (const p of cp.picks) { const b = at(bg, p.px[0], p.px[1]), g = at(withV, p.px[0], p.px[1]), want = b.map(c => p.m * 255 + (1 - p.m) * c), d = Math.max(...g.map((c, i) => Math.abs(c - want[i]))); if (d > wv) { wv = d; wd = 'm ' + p.m.toFixed(3) + ': got ' + g.join(',') + ', march ' + want.map(x => x.toFixed(1)).join(','); } }
    ok(wv <= 2, label + ': the volume\'s pixels equal the CPU ray march (BL.gl.march) over the background within 2/255 at ' + cp.picks.length + ' places (windowed value ' + cp.picks.map(p => p.m.toFixed(2)).join(', ') + '), largest ' + wv.toFixed(1) + '/255', wd);
    // a glowing strip 14 px above and below one of the pixels: the volume's pixel does not change (no bloom on data), though the same strip lights an unmarked one
    const glowAt = async c => { await S.eval('__glowAround(0, ' + c.css[0] + ', ' + c.css[1] + ')'); const g = await S.canvasPixels(0, 0, 0, cp.w, cp.h); await S.eval('__injDone(0)'); let w = 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) w = Math.max(w, dmax(at(g, c.px[0] + dx, c.px[1] + dy), at(withV, c.px[0] + dx, c.px[1] + dy))); return w; };
    const mid = cp.picks[Math.floor(cp.picks.length / 2)], wg = await glowAt(mid), wo = cp.opaque.length ? await glowAt(cp.opaque[0]) : -1;
    ok(wo >= 0 && wo <= 1, label + ': glowing strips beside the volume leave its fully opaque pixels unchanged (largest ' + wo + '/255), so bloom does not touch them');
    ok(!!(await S.eval('BL.gl.views[0].nodes.every(n => !(n.kind === "points" || (n.kind === "lines" && n.mat.add) || n.mat.mode === "glow"))')), label + ': nothing in the CT view glows, so nothing in it can bloom');
    console.log('      CT volume, ' + (q ? '8-bit' : 'default') + ' path: pixels against the CPU ray march ' + wv.toFixed(1) + '/255 at ' + cp.picks.length + ' places; a glowing strip beside an opaque pixel changes it by ' + wo + '/255, beside a half-transparent one (windowed value ' + mid.m.toFixed(2) + ') by ' + wg + '/255');
  }

  // ---------------- the CT scanner room (the CT page's second view, BL.gl.views[1], beside the volume)
  async function ctRoomChecks(S, q, label) {
    const hdr = !q, V1 = 'BL.gl.views[1]';
    ok(await S.eval('BL.gl.views.length === 2 && BL.gl.views[0].opts.id === "ct-3d-view" && BL.gl.views[1].opts.id === "ct-room-view" && !!BL.ct.state().room3d && BL.ct.state().room3d.v === BL.gl.views[1]'), label + ': the CT page holds two views, the volume and the scanner room, and the room is in BL.gl.views');
    const info = JSON.parse(await S.eval('JSON.stringify(' + V1 + '.objectsInfo())')), ids = info.map(o => o.id), st = id => (info.find(o => o.id === id) || {}).state || '';
    ok(['gantry', 'tube', 'detector', 'fan', 'scanplane', 'sfov', 'couch', 'phantom', 'lasers'].every(i => ids.includes(i)) && ids.length === 9, label + ': the list holds the gantry, tube, detector, fan, scan plane, scan field, couch, phantom and lasers', ids.join(','));
    if (!hdr) return;
    const pg = JSON.parse(await S.eval('JSON.stringify(BL.ct.state().st)')), f1 = x => x.toFixed(1), half = Math.asin(pg.sfov / 2 / 57) * 180 / Math.PI;
    ok(/^bore 70 cm across/.test(st('gantry')) && /^x-ray tube at \d+° .*57 cm from the isocentre, \d+ kV; /.test(st('tube')) && st('tube').includes(pg.kvp + ' kV') && st('fan').includes('±' + f1(half) + '°') && st('scanplane').startsWith('slice thickness ' + f1(pg.slice) + ' mm') && st('sfov') === 'diameter ' + f1(pg.sfov) + ' cm: the scan field of view set on this page' && /^Thorax, drawn as an elliptic cylinder 34\.0 × 24\.0 cm/.test(st('phantom')) && /^top 46 cm wide, raised/.test(st('couch')) && /^on: three planes/.test(st('lasers')), label + ': entries state real numbers from the page (the tube potential ' + pg.kvp + ' kV, the fan ±' + f1(half) + '°, the slice ' + f1(pg.slice) + ' mm, the field ' + f1(pg.sfov) + ' cm, the phantom)', [st('tube'), st('fan')].join(' | '));
    await S.eval('document.querySelector("#ct-room details.gl-objs").open = true'); await S.wait(300);
    const ent = JSON.parse(await S.eval('JSON.stringify(Array.from(document.querySelectorAll("#ct-room .gl-obj")).map(b => [b.tagName, b.tabIndex >= 0, b.getAttribute("aria-pressed"), b.textContent.length > 8, /\\d/.test(b.querySelector(".gl-obj-pos").textContent) || b.dataset.id === "lasers"]))'));
    ok(ent.length === 9 && ent.every(e => e[0] === 'BUTTON' && e[1] && e[2] === 'false' && e[3] && e[4]), label + ': each entry is a focusable button with a name and a position', ent.length + ' entries ' + JSON.stringify(ent.filter(e => !(e[0] === 'BUTTON' && e[1] && e[2] === 'false' && e[3] && e[4]))));
    ok(/z along the couch, positive towards its foot/.test(await S.eval('document.querySelector("#ct-room .gl-objs-note").textContent')) && /^x -?[\d.]+, y -?[\d.]+, z -?[\d.]+\s?cm$/.test(await S.eval('document.querySelector("#ct-room .gl-obj[data-id=couch] .gl-obj-pos").textContent')), label + ': the axes sentence says where x, y and z point, and a position is in cm from the isocentre');
    // toolbar: View menu with the three viewpoints and Down the bore, Save menu (picture and clip), one row, text of 12 px or more
    const tb = JSON.parse(await S.eval('(() => { const b = document.getElementById("ct-room-views"); b.click(); const m = document.getElementById(b.getAttribute("aria-controls")), items = Array.from(m.querySelectorAll(".ui-menu-item")).map(i => i.dataset.preset + ":" + i.textContent.trim().slice(0, 14)); b.click(); const bar = b.parentNode, els = Array.from(bar.children).filter(e => !e.hidden && e.offsetParent), mids = els.map(e => { const r = e.getBoundingClientRect(); return Math.round(r.top + r.height / 2); }); return JSON.stringify({ items: items, save: !!document.getElementById("ct-room-save"), mids: mids, small: Math.min.apply(null, Array.from(bar.querySelectorAll("button, span")).filter(e => e.offsetParent).map(e => parseFloat(getComputedStyle(e).fontSize))) }); })()'));
    ok(tb.items.map(i => i.split(':')[0]).join() === 'home,front,side,top,bore' && /Down the bore/.test(tb.items[4]) && tb.save && Math.max(...tb.mids) - Math.min(...tb.mids) <= 6 && tb.small >= 12, label + ': the View menu has Reset view, Front, Side, Top and Down the bore; Save is a menu; one row, text 12 px or more', JSON.stringify(tb));
    // each viewpoint moves the camera
    const cams = {}; cams.home = JSON.parse(await S.eval('JSON.stringify(' + V1 + '.cam)'));
    for (const id of ['front', 'side', 'top', 'bore']) { await S.eval('__menu("ct-room-views", "' + id + '")'); await waitForCamera(S, V1); cams[id] = JSON.parse(await S.eval('JSON.stringify(' + V1 + '.cam)')); }
    const same = (a, b) => Math.abs(a.yaw - b.yaw) < 0.5 && Math.abs(a.pitch - b.pitch) < 0.5 && Math.abs(a.dist - b.dist) < 1;
    ok(Math.abs(cams.front.yaw) < 0.5 && Math.abs(cams.side.yaw - 90) < 0.5 && cams.top.pitch > 87.5 && Math.abs(cams.bore.dist - 150) < 1 && Math.hypot.apply(null, cams.bore.target) < 0.5 && ['front', 'side', 'top', 'bore'].every(k => !same(cams[k], cams.home)) && ['side', 'top', 'bore'].every(k => !same(cams[k], cams.front)), label + ': each viewpoint moves the camera (Front yaw ' + cams.front.yaw.toFixed(0) + ', Side ' + cams.side.yaw.toFixed(0) + ', Top pitch ' + cams.top.pitch.toFixed(0) + ', Down the bore at ' + cams.bore.dist.toFixed(0) + ' cm from the isocentre)');
    // picking: a point on each part picks it (the tube and detector are in the slot between the gantry's halves: seen from above, with the tube at the top and then at the bottom)
    await S.eval('(() => { const v = ' + V1 + ', M = BL.ct.state().room3d; v.reset(false); M.turn(20); v.renderNow(); })()');
    const pick = async (cam, js, pts) => JSON.parse(await S.eval('(() => { const v = ' + V1 + ', M = BL.ct.state().room3d; ' + js + '; v.setCamera(' + JSON.stringify(cam) + ', false); v.renderNow(); const out = ' + JSON.stringify(pts) + '.map(p => { const q = v.project(p), a = v.pickAt(q[0], q[1]); return a && a.id; }); return JSON.stringify(out); })()'));
    const home = { yaw: cams.home.yaw, pitch: cams.home.pitch, dist: cams.home.dist, target: cams.home.target };
    const ph = await pick(home, 'M.turn(20)', [[0, 91.5, 28], [0, -12, 120], [0, 12, 55], [0, -12, 100]]);
    ok(ph[0] === 'gantry' && ph[1] === 'couch' && ph[2] === 'phantom' && ph[3] === 'couch', label + ': a point on the gantry, the couch and the phantom picks it (' + ph.join(', ') + ')');
    const pt = await pick({ yaw: 0, pitch: 89, dist: 200, target: [0, 0, 0] }, 'M.turn(0)', [[0, 79, 4]]), pd = await pick({ yaw: 0, pitch: 89, dist: 200, target: [0, 0, 0] }, 'M.turn(180)', [[0, 43, 3.5]]);
    ok(pt[0] === 'tube' && pd[0] === 'detector', label + ': from above, a point on the tube (turned to the top) picks "tube" and on the detector (turned to the top by half a turn) picks "detector" (' + pt[0] + ', ' + pd[0] + ')');
    // the scan plane (weak: picked where nothing else is) and the fan, each with the other hidden, looking down the bore
    const bore = { yaw: 4, pitch: 5, dist: 150, target: [0, 0, 0] };
    const pp = await pick(bore, 'M.turn(20); v.nodes.filter(n => n.mat.pick && n.mat.pick.id === "fan").forEach(n => n.show(false))', [[0, 25, 0]]);
    const pf = await pick(bore, 'v.nodes.filter(n => n.mat.pick && n.mat.pick.id === "fan").forEach(n => n.show(true)); v.nodes.filter(n => n.mat.pick && n.mat.pick.id === "scanplane").forEach(n => n.show(false))', [[Math.sin(20 * Math.PI / 180) * 30, Math.cos(20 * Math.PI / 180) * 30, 0]]);
    await S.eval(V1 + '.nodes.forEach(n => n.show(true))');
    ok(pp[0] === 'scanplane' && pf[0] === 'fan', label + ': looking down the bore, the amber disc picks "scanplane" (fan hidden) and the fan picks "fan" (disc hidden) (' + pp[0] + ', ' + pf[0] + ')');
    // the list follows the page: another phantom (and its outline), the field and the slice thickness
    await S.eval(V1 + '.reset(false)');
    const bnd = async id => JSON.parse(await S.eval('(() => { const n = ' + V1 + '.nodes.find(n => n.mat.pick && n.mat.pick.id === "' + id + '"), b = BL.gl.nodeBounds(n); return JSON.stringify({ lo: b.lo, hi: b.hi }); })()'));
    const b0 = await bnd('phantom');
    await S.eval('(() => { const e = document.getElementById("ct-phantom"); e.value = "head"; e.dispatchEvent(new Event("change", { bubbles: true })); })()');
    await S.waitFor('BL.ct.state().st.phantom === "head" && /^Head/.test(' + V1 + '.objectsInfo().find(o => o.id === "phantom").state)', 20000);
    const b1 = await bnd('phantom'), s1 = JSON.parse(await S.eval('JSON.stringify(' + V1 + '.objectsInfo().find(o => o.id === "phantom"))')), c1 = JSON.parse(await S.eval('JSON.stringify(' + V1 + '.objectsInfo().find(o => o.id === "couch"))'));
    ok(Math.abs((b0.hi[0] - b0.lo[0]) - 34) < 0.1 && Math.abs((b1.hi[0] - b1.lo[0]) - 15) < 0.1 && Math.abs((b1.hi[1] - b1.lo[1]) - 19) < 0.1 && /^Head at the level of the teeth, drawn as an elliptic cylinder 15\.0 × 19\.0 cm/.test(s1.state) && /surface 9\.5 cm below it\)$/.test(c1.state), label + ': choosing the head phantom redraws it (34 cm wide before, ' + (b1.hi[0] - b1.lo[0]).toFixed(1) + ' × ' + (b1.hi[1] - b1.lo[1]).toFixed(1) + ' cm after), lowers the couch to 9.5 cm and the list says so', s1.state + ' | ' + c1.state);
    await S.waitFor('!BL.ct.state().job', 60000);
    await S.eval('(() => { for (const [id, v] of [["ct-sfov", "25"], ["ct-slice", "10"]]) { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event("change", { bubbles: true })); } })()');
    await S.waitFor('BL.ct.state().st.sfov === 25 && BL.ct.state().st.slice === 10 && /±12\\.7°/.test(' + V1 + '.objectsInfo().find(o => o.id === "fan").state) && /^slice thickness 10\\.0 mm/.test(' + V1 + '.objectsInfo().find(o => o.id === "scanplane").state)', 20000);
    const bp = await bnd('scanplane'), bs = await bnd('sfov');
    ok(Math.abs((bp.hi[2] - bp.lo[2]) - 4) < 0.15 && Math.abs((bs.hi[0] - bs.lo[0]) - 25) < 0.5, label + ': a 25 cm field and a 10 mm slice redraw the scan field ring (' + (bs.hi[0] - bs.lo[0]).toFixed(1) + ' cm across) and the amber disc ' + (bp.hi[2] - bp.lo[2]).toFixed(1) + ' cm thick (10 mm drawn 4 times thicker), the fan reads ±12.7°');
    await S.waitFor('!BL.ct.state().job', 60000);
    // the tube turns while the page acquires its projections, and stays still with reduced motion
    await S.eval('document.getElementById("ct-sfov").value = "40"; document.getElementById("ct-sfov").dispatchEvent(new Event("change", { bubbles: true }))'); await S.waitFor('!BL.ct.state().job', 60000);
    await S.eval('document.getElementById("ct-scan").click()');
    const seen = []; for (let i = 0; i < 80; i++) { const a = JSON.parse(await S.eval('JSON.stringify({ job: !!BL.ct.state().job, stage: BL.ct.state().job && BL.ct.state().job.stage, angle: BL.ct.state().room3d.angle, mode: BL.ct.state().room3d.mode, view: BL.ct.state().room3d.view, tube: ' + V1 + '.objectsInfo().find(o => o.id === "tube").state })')); seen.push(a); if (!a.job) break; await S.wait(120); }
    const turning = seen.filter(a => a.stage === 'project' && a.mode === 'turning'), angs = Array.from(new Set(turning.map(a => Math.round(a.angle))));
    ok(turning.length >= 3 && angs.length >= 3 && turning.every((a, i) => i === 0 || a.angle >= turning[i - 1].angle - 1e-9) && /turning with the scan: projection \d+ of \d+$/.test(turning[turning.length - 1].tube), label + ': pressing Scan turns the tube with the projections being acquired (' + angs.length + ' different angles seen, from ' + (angs[0] || 0) + '° to ' + (angs[angs.length - 1] || 0) + '°; "' + (turning.length ? turning[turning.length - 1].tube.replace(/^.*kV; /, '') : '') + '")');
    await S.waitFor('!BL.ct.state().job', 60000); await S.wait(200);
    ok(await S.eval('BL.ct.state().room3d.mode === "done" && /stopped after the last projection of \\d+$/.test(' + V1 + '.objectsInfo().find(o => o.id === "tube").state)'), label + ': when the acquisition ends the tube stops and says so');
    await S.eval('document.documentElement.setAttribute("data-motion", "reduce"); BL.ct.state().room3d.turn(20)');
    await S.eval('document.getElementById("ct-scan").click()');
    const still = []; for (let i = 0; i < 25; i++) { still.push(JSON.parse(await S.eval('JSON.stringify({ job: !!BL.ct.state().job, angle: BL.ct.state().room3d.angle, mode: BL.ct.state().room3d.mode })'))); if (!still[still.length - 1].job) break; await S.wait(150); }
    await S.eval('document.documentElement.removeAttribute("data-motion")');
    ok(still.length >= 2 && still.every(a => a.angle === 20), label + ': with motion reduced the tube stays at a fixed angle during a scan (' + still.length + ' samples, all at ' + still[0].angle + '°, mode ' + (still.find(a => a.job) || still[0]).mode + ')');
    await S.waitFor('!BL.ct.state().job', 60000);
    // the glow and the lasers: the fan blooms (switching the bloom off changes pixels), and the red laser lines are drawn on the couch
    await S.eval('(() => { const v = ' + V1 + ', M = BL.ct.state().room3d; v.reset(false); M.turn(20); v.renderNow(); })()');
    const W = await S.eval(V1 + '.canvas.width'), H = await S.eval(V1 + '.canvas.height'), base = await S.canvasPixels(1, 0, 0, W, H);
    await S.eval(V1 + '.setBloom(0)'); const nb = await S.canvasPixels(1, 0, 0, W, H); await S.eval(V1 + '.setBloom(1)');
    let bl = 0, red = 0; for (let i = 0; i < base.data.length; i += 4) { if (Math.abs(base.data[i] - nb.data[i]) + Math.abs(base.data[i + 1] - nb.data[i + 1]) + Math.abs(base.data[i + 2] - nb.data[i + 2]) > 12) bl++; if (base.data[i] > 200 && base.data[i + 1] < 120 && base.data[i + 2] < 130) red++; }
    ok(bl > 200 && red > 100, label + ': the fan and the lasers glow (switching the bloom off changes ' + bl + ' pixels) and the red laser lines are drawn (' + red + ' red pixels)');
    // the clip: no start() of its own, so the camera makes one turn; saved through BL.save
    await S.eval('__saved.length = 0; __menu("ct-room-save", "clip")'); await S.wait(500);
    ok(/Recording/.test(await S.eval('document.getElementById("ct-room-rec").textContent')), label + ': the clip item starts recording the orbit');
    await S.waitFor('__saved.length === 1', 60000).catch(() => {});
    const sv = JSON.parse(await S.eval('JSON.stringify(__saved)'));
    ok(sv.length === 1 && sv[0].f === 'ct-scanner-room.webm' && sv[0].size > 2000, label + ': the orbit clip is saved (ct-scanner-room.webm)', JSON.stringify(sv));
    console.log('      CT room: nine objects with real numbers, five viewpoints, picking of the gantry, couch, phantom, tube, detector, scan plane and fan, redraw on a new phantom, field and slice, the tube turning ' + angs.length + ' angles during a scan, still with reduced motion, glow ' + bl + ' pixels, ' + red + ' laser pixels');
  }

  // ---------------- the MR spins
  async function mrChecks(S, q, label) {
    const hdr = !q;
    if (!hdr) return;
    const info = JSON.parse(await S.eval('JSON.stringify(BL.gl.views[0].objectsInfo())')), ids = info.map(o => o.id), st = id => (info.find(o => o.id === id) || {}).state || '';
    ok(['frame', 'fan', 'trace', 'net', 'b1'].every(i => ids.includes(i)), label + ': the list holds the frame, the fan, the path, the net magnetisation and B1 (listed even while off)', ids.join(','));
    ok(/^\|Mxy\| [\d.]+, Mz [\d.-]+, (rotating|laboratory) frame$/.test(st('net')) && /^\d+ isochromats drawn/.test(st('fan')) && st('b1') === 'off: no RF pulse now', label + ': entries state |Mxy|, Mz and the frame, the number drawn, and B1 off', [st('net'), st('fan'), st('b1')].join(' | '));
    const ob = JSON.parse(await S.eval('JSON.stringify(BL.gl.views[0].objectsInfo().find(o => o.id === "net"))'));
    await S.eval('document.querySelector("details.gl-objs").open = true'); await S.wait(300);
    ok(/^Mx′ [\d.-]+, My′ [\d.-]+, Mz [\d.-]+$/.test(await S.eval('document.querySelector(".gl-obj[data-id=net] .gl-obj-pos").textContent')), label + ': the net magnetisation\'s position is written as Mx′, My′, Mz', JSON.stringify(ob.position));
    ok((await S.eval('document.querySelector(".gl-objs-note").textContent')).includes('no lengths'), label + ': the axes sentence says the view has no lengths');
    // what is not drawn is not pickable (B1 is hidden while off), and the net arrow or the fan is found at the tip of M
    ok(await S.eval('BL.gl.views[0].nodes.filter(n => n.mat.pick && n.mat.pick.id === "b1").every(n => !n.visible)'), label + ': B1 is hidden, so it cannot be picked, while no pulse is on');
    const tip = await S.eval('(() => { const v = BL.gl.views[0], o = v.objectsInfo().find(x => x.id === "net"), q = v.project([o.position[0] * 0.5, o.position[1] * 0.5, o.position[2] * 0.5]), a = v.pickAt(q[0], q[1]); return a && a.id; })()');
    ok(tip === 'net' || tip === 'fan', label + ': a point half way up the net arrow picks the arrow or the fan it lies on (' + tip + ')');
    const rim = await S.eval('(() => { const v = BL.gl.views[0], q = v.project([1, 0, 0]), a = v.pickAt(q[0], q[1]); return a && a.id; })()');
    ok(rim === 'frame', label + ': a point on the disc\'s rim picks the frame (' + rim + ')');
    // the toolbar and the viewpoints
    const tb = JSON.parse(await S.eval('(() => { const b = document.getElementById("mrphys-spins-3d-views"); b.click(); const m = document.getElementById(b.getAttribute("aria-controls")), items = Array.from(m.querySelectorAll(".ui-menu-item")).map(i => i.dataset.preset); b.click(); const els = ["mrphys-spins-play", "mrphys-spins-step", "mrphys-spins-3d-views", "mrphys-spins-3d-zoom-in", "mrphys-spins-3d-save"].map(i => document.getElementById(i)).filter(e => e && e.offsetParent), mids = els.map(e => { const r = e.getBoundingClientRect(); return Math.round(r.top + r.height / 2); }); return JSON.stringify({ items: items, save: !!document.getElementById("mrphys-spins-3d-save"), mids: mids }); })()'));
    ok(tb.items.join() === 'home,front,side,top' && tb.save, label + ': the View menu (Reset view, Front, Side, Top) and a Save menu are on the toolbar', JSON.stringify(tb.items));
    // the keys that run the sequence stand in the stage's toolbar, the tools of the 3D picture in the picture's own bar
    ok([tb.mids.slice(0, 2), tb.mids.slice(2)].every(g => Math.max(...g) - Math.min(...g) <= 6), label + ': the run keys are one row at 1280 px, and so are the tools of the picture (' + tb.mids.length + ' items)', JSON.stringify(tb.mids));
    const home = JSON.parse(await S.eval('JSON.stringify(BL.gl.views[0].cam)'));
    ok(Math.abs(home.yaw - 120) < 0.5, label + ': the page\'s own camera (yaw 120) is still the default (' + home.yaw + ')');
    const cams = {};
    for (const id of ['front', 'side', 'top']) { await S.eval('__menu("mrphys-spins-3d-views", "' + id + '")'); await waitForCamera(S); cams[id] = JSON.parse(await S.eval('JSON.stringify(BL.gl.views[0].cam)')); }
    ok(Math.abs(cams.front.yaw) < 0.5 && Math.abs(cams.side.yaw - 90) < 0.5 && cams.top.pitch > 88 && Math.abs(cams.top.yaw) < 0.5, label + ': Top looks down B0 (pitch 89, yaw 0 as the 2D transverse plane), Front and Side across it', JSON.stringify([cams.front.yaw, cams.side.yaw, cams.top.pitch]));
    // the open list keeps up with the simulation: three steps (done after the picking checks, which need B1 off) change the net magnetisation, and the entry reads the new numbers
    const sBefore = await S.eval('document.querySelector(".gl-obj[data-id=net] .gl-obj-state").textContent');
    await S.eval('for (let i = 0; i < 3; i++) document.getElementById("mrphys-spins-step").click()');
    await S.waitFor('document.querySelector(".gl-obj[data-id=net] .gl-obj-state").textContent !== ' + JSON.stringify(sBefore), 6000).catch(() => {}); await S.wait(500);
    const sAfter = await S.eval('document.querySelector(".gl-obj[data-id=net] .gl-obj-state").textContent'), sLive = await S.eval('BL.gl.views[0].objectsInfo().find(o => o.id === "net").state');
    ok(sAfter !== sBefore && sAfter === sLive, label + ': the open list follows the simulation ("' + sBefore + '" became "' + sAfter + '", the live value is "' + sLive + '")');
    // the clip: Play from the start to the end, at 4x, saved through BL.save
    await S.eval('document.getElementById("mrphys-spins-speed-4").click()');
    await S.eval('__saved.length = 0; __menu("mrphys-spins-3d-save", "clip")'); await S.wait(600);
    ok(/Recording/.test(await S.eval('document.getElementById("mrphys-spins-3d-rec").textContent')) && (await S.eval('document.getElementById("mrphys-spins-3d-clip-cancel").hidden')) === false, label + ': the clip item starts recording (a "Recording" line, "Cancel clip" in the Save button\'s place)');
    ok(await S.eval('!!document.getElementById("mrphys-spins-play") && /Pause/.test(document.getElementById("mrphys-spins-play").textContent)'), label + ': the page\'s own Play runs during the clip');
    await S.waitFor('__saved.length === 1', 90000).catch(() => {});
    const sv = JSON.parse(await S.eval('JSON.stringify(__saved)'));
    ok(sv.length === 1 && sv[0].f === 'spins-and-signal.webm' && sv[0].size > 2000, label + ': the clip is saved when the sequence ends (spins-and-signal.webm)', JSON.stringify(sv));
    ok(await S.eval('!/Pause/.test(document.getElementById("mrphys-spins-play").textContent)'), label + ': Play has finished when the clip is saved');
  }
}
console.log((fails ? 'FAILED ' + fails + ' of ' : 'ok: all ') + n + ' checks of the 3D kit and views.');
process.exit(fails ? 1 : 0);
