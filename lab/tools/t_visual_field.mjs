// Tests for src/mods/visual_field.js (BL.visualField, version 1): the analytic arc against independently derived
// endpoints, the field glyphs (signs, clipping, spacing, anchoring, extreme magnification) at 375 and 1440 CSS px, the
// drawing calls, input checks and immutability, and a real engine trace (seed 9, vacuum, +/-0.5 T) whose first chord
// must turn the opposite way when the field is reversed. Every reference value is computed here, not by the module.
//   node tools/t_visual_field.mjs        prints one line per check, the measured values, and exits 1 on any failure
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import vm from 'node:vm';
import { performance } from 'node:perf_hooks';
import { boot } from './dom.mjs';

const app = boot({ mods: ['mods/visual_field.js'], start: false, quiet: true, bank: false });
const BL = app.BL, VF = BL.visualField, B = BL.B;
const SRC = readFileSync(new URL('../src/mods/visual_field.js', import.meta.url), 'utf8');
const values = {};
let fails = 0, passes = 0;
function check(name, fn) {
  try { fn(); passes++; console.log('PASS  ' + name); }
  catch (e) { fails++; console.log('FAIL  ' + name + '\n      ' + String((e && e.message) || e).split('\n').join('\n      ')); }
}
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, what + ': got ' + a + ', expected ' + b + ' (|diff| ' + Math.abs(a - b) + ' > ' + tol + ')');

// ---------------------------------------------------------------- independent references
// Momentum from the total energy, radius from p = e B R in SI units (c = 299792458 m/s): R[cm] = pc[MeV] 1e8 / (c B).
// The module instead uses sqrt(T (T + 2 m)) and KAPPA. The two routes agree only if KAPPA means c / 1e8 rad/cm/T/(MeV/c).
const ME = B.ME, C_SI = 299792458;
const pcOf = T => Math.sqrt((T + ME) * (T + ME) - ME * ME);
const radiusRef = (T, bz) => pcOf(T) * 1e8 / (C_SI * Math.abs(bz));
// Endpoint from the Lorentz force: F = q v x B with B = (0, 0, bz), +Z into the bench. The centre lies along F at R;
// the sense of rotation is the sign of ((P0 - C) x v)_z. The endpoint is P0 - C rotated by that sense times L / R.
function endpointRef(q, T, bz, x0, y0, th0, L) {
  const vx = Math.cos(th0), vy = Math.sin(th0);
  if (bz === 0) return { x: x0 + L * vx, y: y0 + L * vy, angle: th0 };
  const R = radiusRef(T, bz), fx = q * vy * bz, fy = -q * vx * bz, fn = Math.hypot(fx, fy);
  const cx = x0 + R * fx / fn, cy = y0 + R * fy / fn, rx = x0 - cx, ry = y0 - cy;
  const sense = Math.sign(rx * vy - ry * vx), phi = sense * L / R, c = Math.cos(phi), s = Math.sin(phi);
  return { x: cx + rx * c - ry * s, y: cy + rx * s + ry * c, angle: th0 + phi, cx, cy, R, sense };
}
const spec = (o) => Object.assign({ q: -1, kineticMeV: 3, bz: 0.5, x: 20, y: 12.5, angle: 0, lengthCm: 1 }, o);

// ---------------------------------------------------------------- registration and constants
check('registers BL.visualField version 1 with glyphs, draw and arc, frozen, without BL.visual', () => {
  assert.deepEqual(app.errors, []);
  assert.equal(VF.version, 1);
  for (const f of ['glyphs', 'draw', 'arc']) assert.equal(typeof VF[f], 'function', f);
  assert.ok(Object.isFrozen(VF) && Object.isFrozen(VF.constants));
  assert.equal(BL.visual, undefined, 'this boot loads no BL.visual');
});
check('constants are the engine benchmark values (rest energy and KAPPA)', () => {
  assert.equal(VF.constants.restMeV, B.ME); assert.equal(VF.constants.restMeV, 0.51099895);
  assert.equal(VF.constants.kappa, B.KAPPA); assert.equal(VF.constants.kappa, 2.99792458);
  near(VF.constants.kappa, C_SI / 1e8, 1e-15, 'KAPPA = c / 1e8');
});
check('the source makes no transport, random-number, network or import call and does no work on load', () => {
  for (const bad of ['Math.random', 'rand(', '.run(', 'BeamEngine', 'chargedHistory', 'import ', 'require(', 'fetch(', 'XMLHttpRequest', 'http:', 'https:', 'WebSocket', '</script', 'localStorage'])
    assert.ok(!SRC.includes(bad), 'source contains ' + bad);
  assert.ok(SRC.length < 150 * 1024);
  // alone in a bare context: only BL.visualField appears, and a missing BL is tolerated
  const ctx = vm.createContext({ window: { BL: {} } }), before = Object.keys(ctx).join();
  vm.runInContext(SRC, ctx);
  assert.deepEqual(Object.keys(ctx.window.BL), ['visualField']);
  assert.equal(Object.keys(ctx).join(), before);
  const bare = vm.createContext({ window: {} });
  vm.runInContext(SRC, bare);
  assert.equal(bare.window.BL, undefined);
  const alone = ctx.window.BL.visualField, r = recorder();
  const n = alone.draw(r.ctx, world(16, 10, 0.25, () => 0.5), viewOf(400, 300, 100, 0, 0));
  assert.ok(n > 0 && r.calls.some(c => c[0] === 'stroke'), 'draws with its own colours when BL.css is absent');
});

// ---------------------------------------------------------------- the analytic arc
check('straight path without a field matches x0 + L cos, y0 + L sin to 1e-10 cm', () => {
  const rows = [];
  for (const [q, th, L] of [[-1, 0, 7.5], [1, 0.3, 5], [-1, -2.2, 12.25], [1, Math.PI, 0.125]]) {
    const got = VF.arc(spec({ q, bz: 0, angle: th, lengthCm: L })), want = endpointRef(q, 3, 0, 20, 12.5, th, L);
    const err = Math.hypot(got.x - want.x, got.y - want.y);
    assert.ok(err <= 1e-10, 'straight endpoint error ' + err);
    assert.equal(got.angle, th);
    rows.push({ q, angle: th, L, x: got.x, y: got.y, errCm: err });
  }
  values.straight = rows;
});
check('quarter turns of a 3 MeV electron and positron at +/-0.5 T match the Lorentz-force endpoints to 1e-10 cm', () => {
  const rows = [];
  for (const q of [-1, 1]) for (const bz of [0.5, -0.5]) {
    const R = radiusRef(3, bz), L = Math.PI / 2 * R, got = VF.arc(spec({ q, bz, lengthCm: L })), want = endpointRef(q, 3, bz, 20, 12.5, 0, L);
    const err = Math.hypot(got.x - want.x, got.y - want.y);
    assert.ok(err <= 1e-10, 'endpoint error ' + err + ' cm for q ' + q + ', bz ' + bz);
    near(got.angle, want.angle, 1e-12, 'end angle');
    // the closed form of a quarter turn from (20, 12.5) along +X: (20 + R, 12.5 +/- R)
    const towardsPlusY = -q * bz > 0;
    near(got.x, 20 + R, 1e-10, 'x'); near(got.y, 12.5 + (towardsPlusY ? R : -R), 1e-10, 'y');
    rows.push({ q, bz, radiusCm: R, lengthCm: L, x: got.x, y: got.y, angle: got.angle, errCm: err, turnsTowards: towardsPlusY ? '+Y' : '-Y' });
  }
  values.quarterTurns = rows;
  // the electron with Bz into the bench turns towards +Y: F = q v x B, v = +X, B = +Z gives F_y = -q Bz > 0 for q = -1
  assert.equal(rows.find(r => r.q === -1 && r.bz === 0.5).turnsTowards, '+Y');
  // mirror images: reversing the field or the charge reflects the path in the line of flight; both together leave it unchanged
  const a = VF.arc(spec({ q: -1, bz: 0.5, lengthCm: 3 })), b = VF.arc(spec({ q: -1, bz: -0.5, lengthCm: 3 })), c = VF.arc(spec({ q: 1, bz: -0.5, lengthCm: 3 }));
  assert.equal(a.x, b.x); near(a.y - 12.5, -(b.y - 12.5), 1e-14, 'mirror y'); assert.equal(a.angle, -b.angle);
  assert.deepEqual(VF.arc(spec({ q: 1, bz: 0.5, lengthCm: 3 })), b); assert.deepEqual(c, a);
});
check('full turns return to the start, at 1 to 1000 turns', () => {
  const rows = [];
  for (const turns of [1, 2, 7, 1000]) for (const q of [-1, 1]) {
    const R = radiusRef(3, 0.5), L = 2 * Math.PI * R * turns, got = VF.arc(spec({ q, angle: 0.4, lengthCm: L }));
    const err = Math.hypot(got.x - 20, got.y - 12.5);
    assert.ok(err <= 1e-10 * Math.max(1, turns / 100), 'returned ' + err + ' cm from the start after ' + turns + ' turns');
    near(got.angle, 0.4 + (q < 0 ? 1 : -1) * 2 * Math.PI * turns, 1e-9 * turns, 'total turn');
    rows.push({ turns, q, errCm: err });
  }
  values.fullTurns = rows;
  // a long path stays on its circle
  const want = endpointRef(-1, 3, 0.5, 20, 12.5, 0, 1e4), got = VF.arc(spec({ lengthCm: 1e4 }));
  near(Math.hypot(got.x - want.cx, got.y - want.cy), want.R, 1e-9, 'distance from the centre after 1e4 cm');
});
check('finite near-zero fields join the straight line smoothly (no division by the field)', () => {
  const rows = [], L = 10, th = 0.7, straight = endpointRef(-1, 3, 0, 20, 12.5, th, L);
  assert.deepEqual(VF.arc(spec({ bz: -0, angle: th, lengthCm: L })), VF.arc(spec({ bz: 0, angle: th, lengthCm: L })));
  for (const bz of [5e-324, -5e-324, 1e-300, 1e-200, -1e-30, 1e-15, -1e-12, 1e-9, -1e-7, 1e-6]) {
    const got = VF.arc(spec({ bz, angle: th, lengthCm: L }));
    assert.ok(Number.isFinite(got.x) && Number.isFinite(got.y) && Number.isFinite(got.angle), 'finite at ' + bz);
    // second order in the turning rate w: the lateral offset is w L^2 / 2, with an error below w^2 L^3
    const w = -(-1) * bz / (radiusRef(3, 1)), side = w * L * L / 2;
    const ex = straight.x - side * Math.sin(th), ey = straight.y + side * Math.cos(th);
    const err = Math.hypot(got.x - ex, got.y - ey);
    assert.ok(err <= w * w * L * L * L + 1e-12, 'near-zero error ' + err + ' at bz ' + bz);
    rows.push({ bz, lateralCm: side, errCm: err });
  }
  values.nearZero = rows;
  assert.deepEqual(VF.arc(spec({ lengthCm: 0 })), { x: 20, y: 12.5, angle: 0 });
});
check('arc rejects bad inputs and never changes them', () => {
  const bad = [null, undefined, 3, {}, spec({ q: 0 }), spec({ q: 2 }), spec({ q: '-1' }), spec({ q: -1.0000001 }), spec({ kineticMeV: 0 }),
    spec({ kineticMeV: -1 }), spec({ kineticMeV: NaN }), spec({ kineticMeV: Infinity }), spec({ bz: NaN }), spec({ bz: Infinity }),
    spec({ bz: '0.5' }), spec({ x: NaN }), spec({ y: -Infinity }), spec({ angle: Infinity }), spec({ lengthCm: -1e-9 }), spec({ lengthCm: NaN }),
    spec({ lengthCm: Infinity }), spec({ kineticMeV: 1e-300, bz: 1e300, lengthCm: 1e300 })];
  for (const o of bad) assert.throws(() => VF.arc(o), e => e instanceof TypeError || e instanceof RangeError, JSON.stringify(o));
  const o = Object.freeze(spec({ lengthCm: 2.5 })), copy = JSON.stringify(o);
  VF.arc(o); assert.equal(JSON.stringify(o), copy);
});

// ---------------------------------------------------------------- the glyphs
function world(nx, ny, h, f) { const bz = new Float32Array(nx * ny); for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) bz[iy * nx + ix] = f(ix, iy); return { nx, ny, h, bz }; }
function viewOf(width, height, scale, ox, oy) { return { width, height, scale, ox, oy, x: cm => ox + cm * scale, y: cm => oy + cm * scale }; }
function fit(width, height, w) { const s = Math.min(width / (w.nx * w.h), height / (w.ny * w.h)); return viewOf(width, height, s, (width - w.nx * w.h * s) / 2, (height - w.ny * w.h * s) / 2); }
// The test's own lattice rule, read from the documented constants: the smallest power of two k with k h scale >= gap.
// Views are chosen so that k h scale is never within 1e-3 px of the gap, where the module adds a 1e-6 px guard.
function lattice(w, v) { const gap = VF.constants.minGapPx, p = w.h * v.scale; let k = 1; while (k * p < gap) k *= 2; assert.ok(Math.abs(k * p - gap) > 1e-3 && Math.abs(k * p / 2 - gap) > 1e-3, 'ambiguous test view'); return k; }
// Brute force over every cell: lattice cells with a non-zero finite field whose centre lies within the viewport widened by the glyph radius plus one.
function expected(w, v) {
  const k = lattice(w, v), c = k >> 1, m = VF.constants.glyphRadiusPx + 1, out = [];
  for (let iy = 0; iy < w.ny; iy++) for (let ix = 0; ix < w.nx; ix++) {
    if (ix % k !== c || iy % k !== c) continue;
    const b = w.bz[iy * w.nx + ix], X = (ix + 0.5) * w.h, Y = (iy + 0.5) * w.h, px = v.x(X), py = v.y(Y);
    if (b !== 0 && Number.isFinite(b) && px >= -m && px <= v.width + m && py >= -m && py <= v.height + m) out.push({ x: X, y: Y, bz: b });
  }
  return out;
}
const key = g => g.y + ',' + g.x;
const sortG = a => a.slice().sort((p, q) => p.y - q.y || p.x - q.x);
function minGap(list, v) { let d = Infinity; for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) d = Math.min(d, Math.hypot(v.x(list[i].x) - v.x(list[j].x), v.y(list[i].y) - v.y(list[j].y))); return d; }
// The bench of the engine check: 160 x 100 cells of 0.25 cm, +0.5 T left of x = 20 cm and -0.5 T to the right.
const split = world(160, 100, 0.25, ix => (ix < 80 ? 0.5 : -0.5));

for (const [W, H] of [[375, 667], [1440, 900]]) {
  check('glyphs at ' + W + ' px: the expected lattice cells, own values, signs, spacing >= 56 px, visible, deterministic', () => {
    const v = fit(W, H, split), got = VF.glyphs(split, v), want = expected(split, v);
    assert.deepEqual(sortG(got), sortG(want));
    assert.ok(got.length > 0);
    for (const g of got) {
      const ix = Math.round(g.x / split.h - 0.5), iy = Math.round(g.y / split.h - 0.5);
      assert.equal(g.x, (ix + 0.5) * split.h); assert.equal(g.y, (iy + 0.5) * split.h);
      assert.equal(g.bz, split.bz[iy * split.nx + ix], 'the stored value of the cell');
      assert.equal(g.bz, g.x < 20 ? 0.5 : -0.5, 'sign on the correct side of x = 20 cm');
    }
    const gap = minGap(got, v);
    assert.ok(gap >= 56, 'closest glyphs ' + gap + ' px apart');
    assert.deepEqual(VF.glyphs(split, v), got);
    assert.deepEqual(VF.glyphs({ ...split, bz: split.bz.slice() }, { ...v }), got);
    values['glyphs' + W] = { scale: v.scale, cellPx: split.h * v.scale, stride: lattice(split, v), count: got.length, minGapPx: gap,
      positive: got.filter(g => g.bz > 0).length, negative: got.filter(g => g.bz < 0).length };
  });
  check('glyphs at ' + W + ' px: zoomed and panned views clip to the screen and stay on the grid lattice', () => {
    const rows = [];
    for (const [scale, ox, oy] of [[61.3, -700, -230], [137, -1913.7, -811.2], [13.7, 41.5, -17.25], [400, -7000.4, -3000.9]]) {
      const v = viewOf(W, H, scale, ox, oy), got = VF.glyphs(split, v), want = expected(split, v);
      assert.deepEqual(sortG(got), sortG(want), 'scale ' + scale);
      const m = VF.constants.glyphRadiusPx + 1;
      for (const g of got) { const px = v.x(g.x), py = v.y(g.y); assert.ok(px >= -m && px <= W + m && py >= -m && py <= H + m, 'off screen'); }
      if (got.length > 1) assert.ok(minGap(got, v) >= 56);
      // a pan of a fraction of a cell keeps every glyph on the same lattice (anchored to the grid, not to the screen)
      const k = lattice(split, v), panned = VF.glyphs(split, viewOf(W, H, scale, ox + 0.37 * split.h * scale + 3.3, oy - 0.61 * split.h * scale));
      for (const g of panned) { const ix = Math.round(g.x / split.h - 0.5), iy = Math.round(g.y / split.h - 0.5); assert.equal(ix % k, k >> 1); assert.equal(iy % k, k >> 1); }
      rows.push({ scale, stride: k, count: got.length });
    }
    values['zoom' + W] = rows;
  });
  check('glyphs at ' + W + ' px: a cell that fills the screen gives one cover cue with its own value; zero cells give none', () => {
    // cells of 4000 px; the screen centre sits 35 % down the cell, so the cell centre is 600 px below it, off screen
    const p = 4000, s = p / split.h;
    const centred = (ix, iy, fx = 0.5, fy = 0.35) => viewOf(W, H, s, W / 2 - (ix + fx) * split.h * s, H / 2 - (iy + fy) * split.h * s);
    assert.deepEqual(VF.glyphs(split, centred(40, 60, 0.5, 0.5)), [{ x: 40.5 * 0.25, y: 60.5 * 0.25, bz: 0.5 }], 'centre on screen: a plain glyph');
    assert.deepEqual(VF.glyphs(split, centred(40, 60)), [{ x: 40.5 * 0.25, y: 60.5 * 0.25, bz: 0.5, cover: true }]);
    assert.deepEqual(VF.glyphs(split, centred(120, 7)), [{ x: 120.5 * 0.25, y: 7.5 * 0.25, bz: -0.5, cover: true }]);
    // on the sign change at x = 20 cm the two cells are both shown, each with its own sign
    const edge = VF.glyphs(split, centred(80, 50, 0));
    assert.deepEqual(edge.map(g => g.bz).sort(), [-0.5, 0.5]);
    assert.ok(edge.every(g => g.cover));
    const holes = world(160, 100, 0.25, (ix, iy) => (ix === 30 && iy === 30 ? 0 : 0.5));
    assert.deepEqual(VF.glyphs(holes, centred(30, 30)), []);
    values['cover' + W] = { cellPx: p, single: VF.glyphs(split, centred(40, 60)), atSignChange: edge };
  });
}
check('no smoothing over sign changes: a checkerboard keeps each cell value at every zoom', () => {
  const cb = world(64, 40, 0.5, (ix, iy) => ((ix + iy) % 2 ? -1.5 : 1.5));
  for (const scale of [3, 17, 120, 260]) {
    const v = viewOf(1440, 900, scale, 5.5, -3.25), got = VF.glyphs(cb, v);
    assert.deepEqual(sortG(got), sortG(expected(cb, v)));
    for (const g of got) assert.equal(Math.abs(g.bz), 1.5);
  }
});
check('glyphs reject bad worlds and views and skip non-finite cells without making values up', () => {
  const v = fit(375, 667, split);
  for (const w of [null, {}, { ...split, nx: 0 }, { ...split, nx: 1.5 }, { ...split, h: 0 }, { ...split, h: NaN }, { ...split, bz: new Float32Array(3) }])
    assert.throws(() => VF.glyphs(w, v), e => e instanceof TypeError || e instanceof RangeError);
  for (const bad of [null, { ...v, scale: 0 }, { ...v, scale: -1 }, { ...v, width: NaN }, { ...v, height: -1 }, { ...v, x: null }, { ...v, ox: Infinity }])
    assert.throws(() => VF.glyphs(split, bad), e => e instanceof TypeError || e instanceof RangeError);
  const nan = { ...split, bz: Float64Array.from(split.bz, (b, i) => (i % 7 ? b : NaN)) };
  for (const g of VF.glyphs(nan, fit(1440, 900, nan))) assert.ok(Number.isFinite(g.bz));
  assert.deepEqual(VF.glyphs(split, viewOf(0, 0, 10, 0, 0)), []);
  assert.deepEqual(VF.glyphs(world(160, 100, 0.25, () => 0), fit(1440, 900, split)), []);
});

// ---------------------------------------------------------------- drawing
// A context that records every call and keeps a state stack like a browser's.
function recorder() {
  const state = { fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, globalAlpha: 1, lineCap: 'butt', lineJoin: 'miter', font: '10px sans-serif', textAlign: 'start', textBaseline: 'alphabetic', globalCompositeOperation: 'source-over' };
  const calls = [], stack = [];
  const ctx = new Proxy({}, {
    get(_, k) {
      if (k in state) return state[k];
      return (...a) => { calls.push([k, ...a]); if (k === 'save') stack.push({ ...state }); if (k === 'restore') Object.assign(state, stack.pop()); };
    },
    set(_, k, v) { calls.push(['set', k, v]); state[k] = v; return true; },
  });
  return { ctx, calls, state, stack };
}
for (const [W, H] of [[375, 667], [1440, 900]]) {
  check('draw at ' + W + ' px: balanced save and restore, one ring per glyph at its projection, cross into, dot out of the bench', () => {
    const v = Object.freeze(fit(W, H, split)), w = Object.freeze({ ...split }), before = Float32Array.from(split.bz), r = recorder(), start = { ...r.state };
    const n = VF.draw(r.ctx, w, v), list = VF.glyphs(w, v);
    assert.equal(n, list.length);
    assert.equal(r.calls[0][0], 'save'); assert.equal(r.calls[r.calls.length - 1][0], 'restore');
    assert.equal(r.calls.filter(c => c[0] === 'save').length, r.calls.filter(c => c[0] === 'restore').length);
    assert.deepEqual(r.state, start); assert.equal(r.stack.length, 0);
    const rings = r.calls.filter(c => c[0] === 'arc' && c[3] === VF.constants.glyphRadiusPx), dots = r.calls.filter(c => c[0] === 'arc' && c[3] < 2);
    assert.equal(rings.length, list.length);
    assert.equal(dots.length, list.filter(g => g.bz < 0).length);
    assert.equal(r.calls.filter(c => c[0] === 'lineTo').length, 2 * list.filter(g => g.bz > 0).length, 'two strokes of a cross per positive glyph');
    let worst = 0;
    list.forEach((g, i) => { worst = Math.max(worst, Math.hypot(rings[i][1] - v.x(g.x), rings[i][2] - v.y(g.y))); });
    assert.ok(worst <= 1, 'glyph ' + worst + ' px from the projection');
    assert.deepEqual(Array.from(split.bz), Array.from(before));
    const strokes = r.calls.filter(c => c[0] === 'stroke').length, fills = r.calls.filter(c => c[0] === 'fill').length;
    assert.ok(strokes <= 2 && fills <= 1, 'batched into at most two strokes and one fill');
    values['draw' + W] = { glyphs: list.length, strokes, fills, calls: r.calls.length, worstOffsetPx: worst };
  });
}
check('draw at extreme magnification writes the cue with the stored value, inside the cell', () => {
  const s = 4000 / split.h, v = viewOf(375, 667, s, 375 / 2 - 40.5 * 0.25 * s, 667 / 2 - 60.35 * 0.25 * s), r = recorder();
  assert.equal(VF.draw(r.ctx, split, v), 1);
  const text = r.calls.filter(c => c[0] === 'fillText').map(c => c[1]);
  assert.deepEqual(text, ['B 0.500 T into the bench']);
  const ring = r.calls.find(c => c[0] === 'arc');
  assert.ok(ring[1] > 0 && ring[1] < 375 && ring[2] > 0 && ring[2] < 667);
  const out = recorder(), vo = viewOf(375, 667, s, 375 / 2 - 120.5 * 0.25 * s, 667 / 2 - 60.35 * 0.25 * s);
  VF.draw(out.ctx, split, vo);
  assert.deepEqual(out.calls.filter(c => c[0] === 'fillText').map(c => c[1]), ['B 0.500 T out of the bench']);
  // with nothing to show, draw makes no call at all
  const none = recorder(); assert.equal(VF.draw(none.ctx, world(10, 10, 1, () => 0), viewOf(375, 667, 30, 0, 0)), 0); assert.equal(none.calls.length, 0);
  // the dom.mjs canvas (counts paint calls)
  const cv = app.document.createElement('canvas'); cv.width = 1440; cv.height = 900;
  VF.draw(cv.getContext('2d'), split, fit(1440, 900, split));
  assert.ok((cv._paint || 0) >= 2);
});
check('drawArc: a dashed line ending on the arc() endpoint, within a quarter pixel of the circle', () => {
  const v = fit(1440, 900, split), o = spec({ q: -1, bz: 0.5, lengthCm: 1.5 * Math.PI * radiusRef(3, 0.5) }), r = recorder();
  const res = VF.drawArc(r.ctx, o, v), want = endpointRef(-1, 3, 0.5, 20, 12.5, 0, o.lengthCm);
  assert.ok(Math.hypot(res.end.x - want.x, res.end.y - want.y) <= 1e-10);
  const pts = r.calls.filter(c => c[0] === 'lineTo');
  assert.equal(pts.length, res.segments);
  const last = pts[pts.length - 1];
  assert.ok(Math.hypot(last[1] - v.x(want.x), last[2] - v.y(want.y)) <= 1e-9, 'endpoint marker within one CSS pixel of the projection');
  assert.ok(r.calls.some(c => c[0] === 'setLineDash' && c[1].length), 'dashed');
  // chord midpoints depart from the circle by at most 0.25 px
  const C = [v.x(want.cx), v.y(want.cy)], Rpx = want.R * v.scale, all = [[v.x(20), v.y(12.5)], ...pts.map(c => [c[1], c[2]])];
  let sag = 0; for (let i = 1; i < all.length; i++) sag = Math.max(sag, Rpx - Math.hypot((all[i][0] + all[i - 1][0]) / 2 - C[0], (all[i][1] + all[i - 1][1]) / 2 - C[1]));
  assert.ok(sag <= 0.25 + 1e-9, 'sagitta ' + sag);
  assert.equal(r.calls[0][0], 'save'); assert.equal(r.calls[r.calls.length - 1][0], 'restore');
  values.drawArc = { segments: res.segments, maxSagittaPx: sag };
});

// ---------------------------------------------------------------- the engine: a real vacuum trace, seed 9
function engineTrace(bz, y0 = 12.5) {
  B.seed(9);
  const W = B.createWorld(160, 100, 0.25);
  W.bz.fill(bz);
  const rec = [];
  W.trace = (q, x0, y0, x1, y1) => rec.push(q, x0, y0, x1, y1);
  B.run(W, { q: -1, E: 3, x: 20, y: y0, angle: 0 }, 1);
  W.trace = null;
  const next = B.rand(); B.seed(9);
  return { rec, W, rngUnused: next === B.rand() };
}
// The first recorded chord that matches a test, as { i, q, x0, y0, x1, y1, dx, dy }.
function chordWhere(t, test) {
  for (let i = 0; i < t.rec.length; i += 5) {
    const c = { i: i / 5, q: t.rec[i], x0: t.rec[i + 1], y0: t.rec[i + 2], x1: t.rec[i + 3], y1: t.rec[i + 4] };
    c.dx = c.x1 - c.x0; c.dy = c.y1 - c.y0;
    if (test(c)) return c;
  }
  return null;
}
const chordDir = c => Math.atan2(c.dy, c.dx);
// The engine's chord points along the tangent turned by half the turn over its path, and its length is that path.
const halfTurn = (c, bz) => 0.5 * Math.hypot(c.dx, c.dy) / radiusRef(3, bz) * (bz > 0 ? 1 : -1);   // electron: +Y for Bz > 0
check('engine trace (seed 9, vacuum, 3 MeV electron along +X at (20, 12.5), 160 x 100 cells of 0.25 cm): the first turning chord reverses with Bz', () => {
  const plus = engineTrace(0.5), minus = engineTrace(-0.5);
  for (const t of [plus, minus]) {
    assert.ok(t.rec.length >= 5 && t.rec.length % 5 === 0);
    for (let i = 0; i < t.rec.length; i += 5) assert.equal(t.rec[i], -1, 'every sample is the electron');
    assert.equal(t.W.nPrim, 1);
    assert.ok(t.rngUnused, 'a vacuum pencil beam draws no random number');
  }
  // the first chord with a non-zero sideways step: +Y with Bz into the bench, -Y out of it
  const a = chordWhere(plus, c => c.dy !== 0), b = chordWhere(minus, c => c.dy !== 0);
  assert.ok(a && b, 'both traces turn');
  assert.equal(Math.sign(a.dy), 1, 'Bz +0.5 T: the electron turns towards +Y');
  assert.equal(Math.sign(b.dy), -1, 'Bz -0.5 T: the electron turns towards -Y');
  near(chordDir(a), halfTurn(a, 0.5), 1e-12, 'direction of the first turning chord at +0.5 T');
  // The first chord of non-zero length, reported as found. The start at y = 12.5 cm lies on a cell edge. With Bz < 0
  // the engine's chord search finds the lower edge at distance 0, repeats the chord with a half-turn of 0, and so its
  // first field step is straight (dy = 0) before a zero-length step into the cell below. Reported, not asserted, so a
  // change to the engine shows here as a changed value and not as a failure of this display test.
  const la = chordWhere(plus, c => c.dx !== 0 || c.dy !== 0), lb = chordWhere(minus, c => c.dx !== 0 || c.dy !== 0);
  const zeroLength = t => { let n = 0; for (let i = 0; i < t.rec.length; i += 5) if (t.rec[i + 3] === t.rec[i + 1] && t.rec[i + 4] === t.rec[i + 2]) n++; return n; };
  const radial = (t, bz) => { const ref = endpointRef(-1, 3, bz, 20, 12.5, 0, 1); let d = 0; for (let i = 0; i < t.rec.length; i += 5) d = Math.max(d, Math.abs(Math.hypot(t.rec[i + 3] - ref.cx, t.rec[i + 4] - ref.cy) - ref.R)); return d; };
  const ana = VF.arc(spec({ bz: 0.5, lengthCm: Math.hypot(a.dx, a.dy) }));
  values.engineTrace = {
    firstTurningChord: { plus: a, minus: b, directionRad: [chordDir(a), chordDir(b)], expectedHalfTurnRad: [halfTurn(a, 0.5), halfTurn(b, -0.5)] },
    firstNonZeroLengthChord: { plus: la, minus: lb, straightAtMinus: lb.dy === 0 },
    chords: [plus.rec.length / 5, minus.rec.length / 5], trappedMeV: [plus.W.trapped, minus.W.trapped],
    zeroLengthChords: [zeroLength(plus), zeroLength(minus)], radiusRefCm: radiusRef(3, 0.5), maxRadialDeviationFromAnalyticCircleCm: [radial(plus, 0.5), radial(minus, -0.5)],
    analyticEndForFirstChordLength: ana, engineMinusAnalyticCm: Math.hypot(a.x1 - ana.x, a.y1 - ana.y),
  };
  if (lb.dy === 0) console.log('NOTE  the first non-zero-length chord at -0.5 T is straight (start on a cell edge); see engineTrace in the values below');
});
check('control off the cell edge (start y = 12.6 cm): the first chords are exact mirror images', () => {
  const plus = engineTrace(0.5, 12.6), minus = engineTrace(-0.5, 12.6);
  const a = chordWhere(plus, c => c.dx !== 0 || c.dy !== 0), b = chordWhere(minus, c => c.dx !== 0 || c.dy !== 0);
  assert.equal(a.i, 0); assert.equal(b.i, 0);
  assert.equal(a.dx, b.dx); near(a.dy, -b.dy, 1e-15, 'mirrored sideways step');
  assert.ok(a.dy > 0 && b.dy < 0);
  near(chordDir(a), halfTurn(a, 0.5), 1e-12, 'direction at +0.5 T'); near(chordDir(b), halfTurn(b, -0.5), 1e-12, 'direction at -0.5 T');
  values.engineControl = { start: [20, 12.6], plus: a, minus: b, chords: [plus.rec.length / 5, minus.rec.length / 5] };
});

// ---------------------------------------------------------------- parity, purity and failure
// The contract's exact-equality rule: a fixed engine case gives the same raw samples, tallies, energy ledger, history
// count and next random number whether or not every BL.visualField function runs between its batches.
function fixedCase(withDisplay) {
  B.seed(9);
  const Wd = B.createWorld(160, 100, 0.25), water = B.MATS.findIndex(m => m.key === 'water');
  for (let iy = 20; iy < 80; iy++) for (let ix = 60; ix < 140; ix++) Wd.mat[iy * 160 + ix] = water;
  for (let i = 0; i < Wd.bz.length; i++) Wd.bz[i] = (i % 160) < 100 ? 1.5 : -0.35;
  const samples = [];
  Wd.trace = (q, x0, y0, x1, y1) => samples.push(q, x0, y0, x1, y1);
  const wv = { nx: 160, ny: 100, h: 0.25, bz: Wd.bz }, r = recorder();
  for (let b = 0; b < 4; b++) {
    B.run(Wd, { q: -1, E: 6, x: 16, y: 12.5, angle: 0, width: 2 }, 150);            // born in the water, so scattering draws random numbers
    if (withDisplay) {
      for (const [w, h] of [[375, 667], [1440, 900]]) { const v = fit(w, h, wv); VF.glyphs(wv, v); VF.draw(r.ctx, wv, v); VF.drawArc(r.ctx, spec({ lengthCm: 9 }), v); }
      VF.arc(spec({ lengthCm: 2.2 })); VF.radius(6, 1.5);
    }
  }
  Wd.trace = null;
  return { samples: Float64Array.from(samples), tallies: B.takeTallies(Wd), bz: Wd.bz.slice(), mat: Wd.mat.slice(), next: B.rand() };
}
check('parity: a fixed engine case (seed 9, 6 MeV electrons born in water, 1.5 / -0.35 T, 600 histories) is bit-identical with the display calls in between', () => {
  const plain = fixedCase(false), shown = fixedCase(true);
  assert.equal(plain.samples.length, shown.samples.length);
  assert.ok(plain.samples.every((x, i) => Object.is(x, shown.samples[i])), 'raw samples differ');
  assert.deepEqual(shown.tallies, plain.tallies);
  assert.deepEqual(shown.bz, plain.bz); assert.deepEqual(shown.mat, plain.mat);
  assert.equal(shown.next, plain.next, 'next random number');
  assert.equal(plain.tallies.nPrim, 600);
  assert.ok(plain.tallies.edep.reduce((a, b) => a + b, 0) > 0.5 * plain.tallies.eIn, 'most of the energy is deposited in the water');
  assert.notEqual(plain.next, (B.seed(9), B.rand()), 'the case used the random-number stream');
  values.parity = { samples: plain.samples.length / 5, nPrim: plain.tallies.nPrim, eInMeV: plain.tallies.eIn, trappedMeV: plain.tallies.trapped,
    depositedMeV: plain.tallies.edep.reduce((a, b) => a + b, 0), nextRand: plain.next };
});
check('purity: no timer, listener or animation in the source; identical calls on repeated draws', () => {
  for (const bad of ['requestAnimationFrame', 'setTimeout', 'setInterval', 'addEventListener', 'performance.now', 'Date.now', 'document.'])
    assert.ok(!SRC.includes(bad), 'source contains ' + bad);
  const v = fit(1440, 900, split), a = recorder(), b = recorder();
  VF.draw(a.ctx, split, v); VF.draw(b.ctx, split, v);
  assert.deepEqual(a.calls, b.calls);
});
check('failure: a context that throws mid-draw still gets its state restored, and the error is not swallowed', () => {
  const throwing = rec => new Proxy(rec.ctx, { get(t, k) { if (k === 'stroke') return () => { throw new Error('context lost'); }; return t[k]; }, set(t, k, v) { t[k] = v; return true; } });
  const r = recorder(), state = { ...r.state };
  assert.throws(() => VF.draw(throwing(r), split, fit(1440, 900, split)), /context lost/);
  assert.equal(r.calls.filter(c => c[0] === 'save').length, r.calls.filter(c => c[0] === 'restore').length);
  assert.deepEqual(r.state, state);
  const s2 = recorder();
  assert.throws(() => VF.drawArc(throwing(s2), spec({ lengthCm: 3 }), fit(1440, 900, split)), /context lost/);
  assert.equal(s2.calls.filter(c => c[0] === 'save').length, s2.calls.filter(c => c[0] === 'restore').length);
});
{
  // the built program (node build.mjs), loaded in a separate process with every plug-in and the start-up
  const page = new URL('../beamline-lab.html', import.meta.url);
  if (!existsSync(page)) console.log('SKIP  the built page: lab/beamline-lab.html is absent (run node build.mjs first)');
  else check('the built program registers BL.visualField version 1 alongside every other plug-in, without load errors', () => {
    const code = "import { readFileSync } from 'node:fs'; import { bootPage } from './tools/dom.mjs';" +
      "const app = bootPage(readFileSync('beamline-lab.html', 'utf8'), { quiet: true });" +
      "const BL = globalThis.BL; console.log(JSON.stringify({ errors: app.errors.map(e => e.file + ': ' + (e.error && e.error.message)), loadErrors: BL.loadErrors, version: BL.visualField && BL.visualField.version, frozen: Object.isFrozen(BL.visualField), visual: typeof BL.visual }));" +
      "process.exit(0);";
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { cwd: new URL('..', import.meta.url), encoding: 'utf8', timeout: 120000 });
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout.trim().split('\n').pop());
    assert.deepEqual(out.errors, []); assert.deepEqual(out.loadErrors, []);
    assert.equal(out.version, 1); assert.ok(out.frozen);
    values.builtPage = out;
  });
}

// ---------------------------------------------------------------- cost in Node (informative, not a pass mark)
{
  const nullCtx = { globalAlpha: 1, strokeStyle: '', fillStyle: '', lineWidth: 1, lineCap: '', lineJoin: '', font: '', textAlign: '', textBaseline: '', globalCompositeOperation: '' };
  for (const m of ['save', 'restore', 'beginPath', 'moveTo', 'lineTo', 'arc', 'stroke', 'fill', 'setLineDash', 'fillText', 'strokeText']) nullCtx[m] = () => {};
  const time = (f, n) => { for (let i = 0; i < 200; i++) f(); const t = []; for (let i = 0; i < n; i++) { const s = performance.now(); f(); t.push(performance.now() - s); } t.sort((p, q) => p - q); return { medianUs: +(1000 * t[n >> 1]).toFixed(2), p95Us: +(1000 * t[Math.floor(0.95 * n)]).toFixed(2) }; };
  values.nodeCost = {};
  for (const [W, H] of [[375, 667], [1440, 900], [1920, 1080]]) {
    const v = fit(W, H, split);
    values.nodeCost[W + 'x' + H] = { glyphs: time(() => VF.glyphs(split, v), 3000), drawNullContext: time(() => VF.draw(nullCtx, split, v), 3000) };
  }
  values.nodeCost.arc = time(() => VF.arc(spec({ lengthCm: 3.7 })), 20000);
}

console.log('\nValues measured by this run:\n' + JSON.stringify(values, (k, v) => (typeof v === 'number' && !Number.isInteger(v) ? +v.toPrecision(12) : v), 2));
console.log('\n' + passes + ' passed, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
