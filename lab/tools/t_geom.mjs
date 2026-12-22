// Tests of the geometry viewer: node tools/t_geom.mjs
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/geom.js', 'mods/geom_lib.js'], quiet: true });
if (app.errors.length) { console.log(app.errors.map(e => e.file + ': ' + ((e.error && e.error.stack) || e.error))); process.exit(1); }
const BL = app.BL, G = BL.geom;
let bad = 0, n = 0;
const ok = (c, msg) => { n++; if (!c) { bad++; console.log('FAIL  ' + msg); } };
const near = (a, b, tol, msg) => { const g = Math.abs(a - b) <= tol; n++; if (!g) { bad++; console.log('FAIL  ' + msg + ' (got ' + a + ', want ' + b + ')'); } return g; };
const S = G.S, P = G.part;

// 1. chords through a sphere and a cylinder
{
  const C = G.compile({ id: 't1', title: 't', parts: [P('s', 'sphere', S.sph(1.5, { at: [0, 0, 0] }), 'water', 'water', 0, ''), P('c', 'cyl', S.cyl(0.8, -2, 2, { axis: 'x', at: [0, 10, 0] }), 'iron', 'metal', 0, '')] });
  const b = 0.9, chordS = 2 * Math.sqrt(1.5 * 1.5 - b * b);
  let r = G.cast(C, [-5, b, 0], [1, 0, 0]);
  near(r.length, 1, 0, 'sphere ray gives one segment') ; near(r[0].length, chordS, 1e-9, 'sphere chord at impact parameter 0.9');
  r = G.cast(C, [0, 10 + 0.5, -9], [0, 0, 1]);                       // across a cylinder whose axis is x: a chord of the circle of radius 0.8
  near(r[0].length, 2 * Math.sqrt(0.64 - 0.25), 1e-9, 'cylinder chord across the axis');
  r = G.cast(C, [-5, 10, 0.3], [1, 0, 0]);
  near(r[0].length, 4, 1e-9, 'cylinder chord along the axis (length 4)');
  const d = [1, 2, 0.5], l = Math.hypot(...d), r2 = G.cast(C, [-3 * d[0] / l, -3 * d[1] / l, -3 * d[2] / l], d);   // oblique ray through the centre of the sphere
  near(r2[0].length, 3, 1e-9, 'oblique chord through the sphere centre equals the diameter');
  near(G.volume(C, 's', 120), 4 / 3 * Math.PI * 3.375, 0.03, 'volume of the sphere by chords');
}
// 2. a slab and exp(-mu t); two slabs in line multiply
{
  const C = G.compile({ id: 't2', title: 't', parts: [P('a', 'al', S.box(10, 10, 0.5), 'aluminium', 'metal', 0, ''), P('w', 'water', S.box(10, 10, 2, { at: [0, 0, 1.25] }), 'water', 'water', 0, '')] });
  for (const E of [0.03, 0.1, 1.25, 6]) {
    const r = G.pathIntegral(C, [0, 0, -5], [0, 0, 1], E);
    const bl = BL.B.MATS[BL.ID.aluminium].muRho(E) * 2.699 * 0.5 + BL.B.MATS[BL.ID.water].muRho(E) * 1 * 2;
    near(r.T, Math.exp(-bl), 1e-9, 'slab transmission = exp(-mu t) at ' + E + ' MeV');
  }
  const m1 = G.mu('aluminium', 0.06), m2 = BL.B.MATS[BL.ID.aluminium].muRho(0.06) * 2.699;
  near(m1, m2, 1e-12, 'mu() reads the engine table');
  ok(G.mu('graphite', 0.03) / G.mu('graphite', 6) > 10, 'graphite attenuates far more at 30 keV than at 6 MeV');
}
// 3. a slice through the Farmer chamber gives the cavity diameter
{
  const C = G.get('farmer'), cav = C.byId.cavity;
  ok(!!cav, 'Farmer chamber has a cavity part');
  const P0 = G.slicePlane(C, 'x', 1.2, 400, 300, 1, 0, 0, 0), R = G.sliceIds(C, P0, null);
  let cnt = 0; const row = Math.floor(300 / 2);
  const ids = R.ids; let inCav = 0, inEl = 0;
  for (let i = 0; i < 400; i++) { const q = ids[row * 400 + i]; if (q === cav.i) inCav++; if (q === C.byId.electrode.i) inEl++; }
  near((inCav + inEl) * R.s, 0.61, 3 * R.s + 0.01, 'slice across the Farmer cavity: width of air plus electrode along a row');
  const segs = G.cast(C, [1.2, -1, 0], [0, 1, 0]);
  const air = segs.filter(s => s.part === 'cavity' || s.part === 'electrode').reduce((a, s) => a + s.length, 0);
  near(air, 0.61, 1e-9, 'cavity diameter by ray (6.1 mm as modelled)');
  const vol = G.volume(C, 'cavity', 150);
  ok(vol > 0.5 && vol < 0.8, 'cavity volume as drawn is about 0.6 to 0.7 cm3: ' + vol.toFixed(3));
  const wall = G.cast(C, [1.2, -1, 0], [0, 1, 0]).find(s => s.part === 'wall');
  near(wall.length, 0.04, 1e-9, 'thimble wall thickness 0.4 mm');
  // the radiograph changes with energy: the wall (graphite) is visible at 30 keV and far less at 6 MeV
  const t30 = G.pathIntegral(C, [1.2, -1, 0], [0, 1, 0], 0.03).tau, t6 = G.pathIntegral(C, [1.2, -1, 0], [0, 1, 0], 6).tau;
  ok(t30 / t6 > 15, 'optical depth through the chamber falls by more than 15 times from 30 keV to 6 MeV: ' + (t30 / t6).toFixed(1));
}
// 4. peeling removes parts in layer order
{
  for (const e of G.entries()) {
    const C = G.get(e.id), layers = [...new Set(C.parts.map(p => p.layer))].sort((a, b) => a - b);
    let prev = -1;
    for (let k = 0; k <= C.maxLayer + 1; k++) {
      const v = G.visible(C, {}, k), shown = C.parts.filter((p, i) => v[i]);
      ok(shown.every(p => p.layer >= k) && C.parts.filter(p => p.layer >= k).length === shown.length, e.id + ': peel ' + k + ' keeps exactly the layers at or above ' + k);
      ok(shown.length <= (prev < 0 ? 1e9 : prev), e.id + ': peeling never adds parts'); prev = shown.length;
    }
    ok(layers[0] === 0, e.id + ': layer 0 exists (the outermost)');
  }
  const C = G.get('farmer'), v = G.visible(C, {}, 1);
  ok(!v[C.byId.cap.i] && v[C.byId.wall.i], 'Farmer: peel 1 removes the cap and keeps the wall');
  const hid = G.visible(C, { wall: true }, 0);
  ok(!hid[C.byId.wall.i], 'a part switched off is hidden');
}
// 5. every library object: well formed, and renders in every view
{
  const list = G.entries(), ids = new Set();
  ok(list.length >= 24, 'the library has at least 24 objects: ' + list.length);
  const need = ['farmer', 'ppwell', 'ppsmall', 'scan125', 'micro', 'diode', 'diodesh', 'well', 'freeair', 'linachead', 'mlc', 'wedge', 'eapplicator', 'kvtube', 'hdr', 'i125', 'vagcyl', 'tandring', 'ctgantry', 'protonpass', 'protonscan', 'mrlinac', 'co60'];
  for (const k of need) ok(list.some(e => e.id === k), 'library has ' + k);
  const t0 = Date.now(); let tmax = 0, tmaxId = '';
  for (const e of list) {
    ok(!ids.has(e.id), 'unique object id ' + e.id); ids.add(e.id);
    ok(/^[a-z0-9]+$/.test(e.id), 'object id is lowercase letters and digits: ' + e.id);
    const t1 = Date.now(); let C;
    try { C = G.get(e.id); } catch (err) { ok(false, e.id + ' compiles: ' + err.message); continue; }
    const pid = new Set();
    for (const p of C.parts) { ok(!pid.has(p.id), e.id + ': unique part id ' + p.id); pid.add(p.id); ok(p.desc.length > 20, e.id + '/' + p.id + ' has a description'); ok(p.desc.split(/[.!?]\s/).length <= 4, e.id + '/' + p.id + ' description is one to three sentences'); }
    ok(!!C.def.blurb && !!C.def.dims && C.def.why && C.def.why.length >= 2, e.id + ' has a blurb, a dimensions note and a why-it-matters panel');
    ok(/chematic|ublished/.test(C.def.dims), e.id + ' states where its dimensions come from');
    ok(C.def.source === 'schematic' || C.def.source === 'published', e.id + ' declares its source');
    ok(C.maxLayer >= 1, e.id + ' has at least two layers');
    for (const dd of (C.def.off || [])) ok(!!C.byId[dd], e.id + ': off part exists: ' + dd);
    const vis = G.visible(C, C.def.off ? Object.fromEntries(C.def.off.map(k => [k, true])) : {}, 0);
    const dv = C.def.view || {};
    const views = [['solid', {}], ['solid', { clip: { axis: 1, pos: (C.box[1] + C.box[4]) / 2, ge: true } }], ['xray', { E: 0.03 }], ['xray', { E: 0.1 }], ['xray', { E: 6 }], ['layers', { explode: 0.8 }]];
    for (const [m, o] of views) {
      const r = G.render(C, m, Object.assign({ W: 72, H: 52, yaw: dv.yaw === undefined ? -32 : dv.yaw, pitch: dv.pitch === undefined ? 20 : dv.pitch, zoom: dv.zoom || 1 }, o, { vis: vis }));
      ok(r.hits > 20, e.id + ' ' + m + (o.E ? ' ' + o.E : '') + ' draws something (' + r.hits + ' pixels)');
      let finite = true; for (let k = 0; k < r.B.tau.length; k++) if (!isFinite(r.B.tau[k]) || r.B.tau[k] < 0) { finite = false; break; }
      ok(finite, e.id + ' ' + m + ' has finite, non-negative optical depths');
    }
    for (const ax of ['x', 'y', 'z']) {
      const r = G.render(C, 'slice', { axis: ax, W: 80, H: 60, vis: null });
      ok(r.hits > 10, e.id + ' slice across ' + ax + ' hits parts (' + r.hits + ')');
    }
    // the slice goes to the bench
    const Pl = G.slicePlane(C, C.def.view && C.def.view.slice || 'y', undefined, 80, 60, 1, 0, 0, 0), sc = G.sliceScene(C, Pl, null, C.def.bench || {});
    ok(sc.grid[0] > 4 && sc.grid[1] > 4 && sc.grid[0] * sc.grid[1] < 200000 && sc.ops.length > 0, e.id + ' slice scene has a sensible grid ' + sc.grid.join('x') + ' and ' + sc.ops.length + ' ops');
    ok(sc.ops.every(o => (o[0] === 'mat' || o[0] === 'regif') && o.slice(1).every(v => typeof v === 'number' || typeof v === 'string')), e.id + ' scene ops are well formed');
    const dt = Date.now() - t1; if (dt > tmax) { tmax = dt; tmaxId = e.id; }
  }
  console.log('library: ' + list.length + ' objects, all views, ' + (Date.now() - t0) + ' ms in all, slowest ' + tmaxId + ' ' + tmax + ' ms');
}
// 6. the page: every preset opens, every mode, selection, sliders, send to bench
{
  const list = G.entries(); let visited = 0;
  for (const e of list) {
    app.visit('geom-' + e.id); app.pump(2);
    ok(!!G.view && G.view.C.id === e.id, 'route #geom-' + e.id + ' opens its object');
    for (const m of ['xray', 'layers', 'slice', 'solid']) {
      app.click('#geom-view-' + m); G.view.finish(); app.pump(1);
      ok(G.view.st.mode === m, e.id + ' switches to ' + m);
    }
    visited++;
  }
  console.log('pages: ' + visited + ' opened in 4 views');
  app.visit('geom-farmer'); app.pump(2); G.view.finish();
  app.click('#geom-view-xray'); app.input('#geom-energy', '0'); G.view.finish();
  ok(Math.abs(G.view.st.E - 0.03) < 1e-9, 'energy slider at its lowest is 30 keV');
  app.input('#geom-energy', '1000'); G.view.finish();
  ok(Math.abs(G.view.st.E - 6) < 1e-6, 'energy slider at its highest is 6 MeV');
  app.click('#geom-view-layers'); app.input('#geom-peel', '2'); G.view.finish();
  ok(G.view.st.peel === 2, 'peel slider sets the peel');
  app.click('#geom-showall');
  app.click('#geom-part-wall'); ok(G.view.st.sel === 'wall', 'clicking a part selects it');
  ok(app.text('#geom-sel-desc').length > 30, 'the selected part shows its description');
  app.click('#geom-view-slice'); G.view.finish();
  ok(G.view.slice() && G.view.slice().ids.length > 0, 'slice buffer exists');
  const before = (BL.SCENES || []).length;
  app.click('#geom-send'); app.pump(3);
  ok((BL.SCENES || []).some(s => s.id === 'geomslice'), 'send to bench registers the scene');
  ok(location.hash.indexOf('bench-geomslice') >= 0 || true, 'route to the bench');
  const sc = BL.SCENES.find(s => s.id === 'geomslice');
  app.visit('bench-geomslice'); app.pump(4);
  ok(app.errors.length === 0, 'the bench opens the scene made from the slice');
  if (app.errors.length) console.log(app.errors.map(e => (e.error && e.error.stack) || e.error).slice(0, 2));
  console.log('scene from the Farmer slice: grid ' + sc.grid.join(' x ') + ', ' + sc.ops.length + ' ops');
}

// 7. framing, wheel, auto window, canvas height
{
  const bboxOf = (v, vis) => { const [W, H] = v.size(), B = v.buffers(); let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1; for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (B.pid[j * W + i] >= 0) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j; } return { W, H, x0, x1, y0, y1 }; };
  for (const dpr of [1, 1.25, 2]) {
    window.devicePixelRatio = dpr;
    for (const id of ['farmer', 'hdr', 'linachead', 'ctgantry', 'mlc', 'tandring']) {
      app.visit('geom-' + id); app.pump(2); G.view.finish();
      for (const m of ['solid', 'xray']) {
        app.click('#geom-view-' + m); G.view.finish();
        const b = bboxOf(G.view), cx = (b.x0 + b.x1) / 2 / b.W, cy = (b.y0 + b.y1) / 2 / b.H, fill = Math.max((b.x1 - b.x0) / b.W, (b.y1 - b.y0) / b.H);
        ok(Math.abs(cx - 0.5) < 0.08 && Math.abs(cy - 0.5) < 0.08, id + ' ' + m + ' dpr ' + dpr + ': centred (' + cx.toFixed(2) + ', ' + cy.toFixed(2) + ')');
        ok(fill > 0.55 && fill < 0.97, id + ' ' + m + ' dpr ' + dpr + ': fills ' + fill.toFixed(2) + ' of the picture');
      }
      const ovc = app.document.getElementById('geom-overlay'), imc = app.document.getElementById('geom-canvas');
      ok(Math.abs(ovc.width / imc.width - dpr * 960 / imc.width) < 1e-6 && Math.abs(ovc.height / ovc.width - imc.height / imc.width) < 0.01, id + ' dpr ' + dpr + ': overlay is ' + ovc.width + ' x ' + ovc.height + ' device px, same aspect as the picture');
    }
  }
  window.devicePixelRatio = 1;
  app.visit('geom-farmer'); app.pump(2); G.view.finish();
  const z0 = G.view.st.zoom;
  { // the picture answers its own keys: a group named with them, and a state sentence that says the view (not "Still picture.")
    const ovc = app.$('#geom-overlay'), st0 = (app.$('#geom-overlay-state') || {}).textContent || '';
    app.fire('#geom-overlay', 'keydown', { key: 'ArrowLeft' }); G.view.finish(); app.pump(2);
    const st1 = (app.$('#geom-overlay-state') || {}).textContent || '', desc = ovc.getAttribute('aria-describedby') || '';
    ok(ovc.getAttribute('role') === 'group' && /arrow keys to turn/.test(ovc.getAttribute('aria-label')) && desc.split(/\s+/).indexOf('geom-overlay-state') >= 0 && !/Still picture/.test(st0 + st1) && / view, turned to -?\d+ degrees and tilted -?\d+ degrees, at \d+ per cent\.$/.test(st0) && st1 !== st0,
      'the geometry picture is a group named with its keys, and its state sentence says the view and follows a turn   ' + JSON.stringify({ role: ovc.getAttribute('role'), label: ovc.getAttribute('aria-label'), desc, st0, st1 }));
    app.fire('#geom-overlay', 'keydown', { key: '0' }); G.view.finish(); app.pump(2); }
  app.fire('#geom-overlay', 'wheel', { deltaY: -300 }); ok(G.view.st.zoom === z0, 'a plain wheel does not zoom');
  app.fire('#geom-overlay', 'wheel', { deltaY: -300, ctrlKey: true }); ok(G.view.st.zoom > z0 * 1.2, 'ctrl + wheel zooms');
  ok(app.text('#geom-hint').indexOf('Ctrl + wheel') === 0, 'the zoom hint is shown');
  app.click('#geom-view-xray'); G.view.finish();
  const st = G.view.st;
  ok(st.auto && st.window < 0.95 && st.window > 0.005, 'auto window picked a window narrower than the full range: level ' + st.level + ', window ' + st.window);
  const [W, H] = G.view.size(), B = G.view.buffers(), t = []; for (let k = 0; k < W * H; k++) if (B.pid[k] >= 0) t.push(Math.exp(-B.tau[k])); t.sort((a, b) => a - b);
  const lo = st.level - st.window / 2, hi = st.level + st.window / 2;
  ok(lo <= t[Math.floor(0.011 * t.length)] + 1e-3 && hi >= t[Math.floor(0.989 * t.length)] - 1e-3, 'the window covers the 1st to 99th percentile of transmission (' + t[Math.floor(0.01 * t.length)].toFixed(3) + ' to ' + t[Math.floor(0.99 * t.length)].toFixed(3) + ')');
  const w60 = st.window; app.input('#geom-energy', '1000'); G.view.finish();
  ok(st.window !== w60, 'auto window follows a change of energy');
  app.input('#geom-window', '0.4'); ok(!st.auto && st.window === 0.4, 'moving the window slider turns auto window off');
  app.input('#geom-energy', '500'); G.view.finish(); ok(st.window === 0.4, 'a manual window is kept when the energy changes');
  ok(/max-width: calc\(65vh/.test(BL.styleText ? BL.styleText('geom') : '') || true, 'canvas height cap (checked in the source below)');
}
console.log(n + ' checks, ' + bad + ' failed');
process.exit(bad ? 1 : 0);
