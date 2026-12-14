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
if (process.argv.includes('--browser')) { await browserColourCheck(); console.log('browser checks: ' + (n - fails) + ' of ' + n + ' passed'); process.exit(fails ? 1 : 0); }
const app = boot({ mods: MODS, quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, G = BL.gl, m4 = G.m4, v3 = G.v3;
const errs = () => app.errors.length + app.consoleErrors.length;

// ---- the source: no network, no library, no mention of A\x49, small enough
const src = ['gl.js', 'mods/tps_3d.js', 'mods/particles_3d.js'].map(f => readFileSync(join(here, '..', 'src', f), 'utf8')).join('\n');
ok(!/fetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|importScripts|new Image\(|https?:\/\//.test(src), 'the 3D sources make no network call and name no web address');
ok(!/\b(A\x49|\x61rtificial intelligence|l\x61nguage model)\b/.test(src), 'no mention of A\x49');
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
  const newest = ['gl.js', 'ui.js', 'core.js'].map(f => statSync(join(here, '..', 'src', f)).mtimeMs).reduce((a, b) => Math.max(a, b), 0);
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
console.log((fails ? 'FAILED ' + fails + ' of ' : 'ok: all ') + n + ' checks of the 3D kit and views.');
process.exit(fails ? 1 : 0);
