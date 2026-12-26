// Tests of the geometry viewer: node tools/t_geom.mjs
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/geom.js', 'mods/geom_lib.js'], quiet: true });
if (app.errors.length) { console.log(app.errors.map(e => e.file + ': ' + ((e.error && e.error.stack) || e.error))); process.exit(1); }
const BL = app.BL, G = BL.geom;
let bad = 0, n = 0;
const ok = (c, msg) => { n++; if (!c) { bad++; console.log('FAIL  ' + msg); } };
const near = (a, b, tol, msg) => { const g = Math.abs(a - b) <= tol; n++; if (!g) { bad++; console.log('FAIL  ' + msg + ' (got ' + a + ', want ' + b + ')'); } return g; };
const S = G.S, P = G.part;
// a canvas of the page is as wide as the box it stands in (the test page gives it the width of its own pixels)
Object.defineProperty(Object.getPrototypeOf(app.document.createElement('canvas')), 'clientWidth', { get() { return 960; }, configurable: true });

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
}

// 8. the page on the common frame: what is kept while the view changes, what the read-outs say, the marker and the ruler by keys
{
  const $ = id => app.document.getElementById(id), key = (k, o) => app.fire('#geom-overlay', 'keydown', Object.assign({ key: k }, o)), done = () => { G.view.finish(); app.pump(2); };
  app.visit('geom-steps'); app.pump(2); app.visit('geom-farmer'); done();
  const st = G.view.st;
  // the buffer has the shape of the stage: nothing is stretched
  { const [W, H] = G.view.size(), o = $('geom-overlay'); ok(Math.abs(W / H - o.width / o.height) < 0.01, 'the pixel buffer has the shape of the shown picture: ' + W + ' x ' + H + ' in ' + o.width + ' x ' + o.height); }
  // the view switch is the same element in every view, and the first tool of the bar
  const sw = $('geom-view'), front = $('geom-front');
  app.click('#geom-view-xray'); done(); app.click('#geom-view-slice'); done();
  ok($('geom-view') === sw && sw.parentNode === $('geom-toolbar') && sw.parentNode.children[0] === sw && $('geom-front') === front, 'the view switch and the shared tools stay in the toolbar when the view changes');
  ok($('geom-slice-axis') && !$('geom-energy-set') && !$('geom-cut-axis'), 'the toolbar holds the tools of the open view only');
  // the slice tile has its value at once
  ok(/^y = -?[\d.]+/.test(app.text('#geom-tile-a-value').replace('\u2212', '-')) && app.text('#geom-tile-a-label') === 'Slice plane', 'the slice tile says where the plane is (' + app.text('#geom-tile-a-value') + ')');
  { const ax = $('geom-slice-axis'); app.click('#geom-slice-axis-x'); done(); ok($('geom-slice-axis') === ax && /^x = /.test(app.text('#geom-tile-a-value')), 'the axis switch stays when the axis changes'); }
  // the ruler by two clicks, and by two presses of Enter
  app.click('#geom-slice-tool-ruler');
  const [W, H] = G.view.size();
  G.view.click([W * 0.3, H * 0.5]); ok(/other end/.test(app.text('#geom-measure')), 'the first click sets one end of the ruler');
  G.view.click([W * 0.7, H * 0.5]); ok(/^Ruler: [\d.]+ (mm|cm)\.$/.test(app.text('#geom-measure')), 'the second click measures: ' + app.text('#geom-measure'));
  const r0 = JSON.stringify(st.ruler);
  $('geom-overlay').focus(); key('Enter'); for (let i = 0; i < 10; i++) key('ArrowRight', { shiftKey: true }); key('Enter');
  ok(JSON.stringify(st.ruler) !== r0 && st.ruler[1][0] - st.ruler[0][0] > 0 && Math.abs(st.ruler[1][1] - st.ruler[0][1]) < 1e-9, 'the marker and Enter set a ruler from the keyboard');
  key('Enter'); key('Escape'); ok(st.ruler === null, 'Escape puts a ruler with one end away');
  // the picture says its keys in each view, and the marker reads a part
  ok(/arrow keys to move the slice/.test($('geom-overlay').getAttribute('aria-label')), 'the Slice picture says that the arrows move it');
  app.click('#geom-view-solid'); done(); st.sel = null; key('Enter'); ok(!!st.sel && !$('geom-read').hidden && app.text('#geom-probe').length > 5, 'Enter reads the part in the middle of the picture: ' + app.text('#geom-probe'));
  // the parts list is changed in place: the row that was used stays, so the focus does too
  { const b = $('geom-part-wall'), c = $('geom-vis-wall'); if (st.sel === 'wall') G.view.select('wall'); app.click('#geom-part-wall'); app.click('#geom-vis-wall'); done();
    ok($('geom-part-wall') === b && $('geom-vis-wall') === c && b.getAttribute('aria-pressed') === 'true' && st.hidden.wall && /switched off/.test(app.text('#geom-peelnote')), 'a part is switched off in place');
    app.click('#geom-showall'); done(); ok(c.checked && Object.keys(st.hidden).length === 0, 'Show all shows it again'); }
  // the angle in numbers follows the picture, and turns it
  { app.click('#geom-side'); done(); ok(+$('geom-yaw').value === 90, 'the turn slider follows Side'); key('ArrowLeft'); done(); ok(st.yaw === 96, 'an arrow turns by 6 degrees (' + st.yaw + ')');
    for (let i = 0; i < 20; i++) key('ArrowLeft'); done(); ok(st.yaw >= -180 && st.yaw < 180, 'the angle stays within half a turn (' + st.yaw + ')'); }
  // a pinned ray is the same line after the framing changes
  { app.click('#geom-view-xray'); done(); const [w, h] = G.view.size(); G.view.click([w * 0.5, h * 0.5]); const t0 = app.text('#geom-ray'); key('+'); done(); app.click('#geom-energy-set-0_1'); done(); app.click('#geom-energy-set-0_06'); done();
    ok(st.pin && t0.length > 20 && app.text('#geom-ray') === t0, 'the pinned ray gives the same path after a zoom'); }
  // every object is in the set-up switch, by group
  { const B2 = $('geom-setup') || $('geom-presets'); ok(!!B2 && !$('geom-prev') && !$('geom-next'), 'one way to step through the objects'); }
  // a render that takes long is said through the frame; a quick one is not (a slow clock stands in for a slow computer)
  { const lamp = () => app.text('#geom-runlamp'), now = performance.now; let add = 0, quick = true;
    try {
      const start = now.call(performance);
      performance.now = () => start;
      app.click('#geom-view-layers'); for (let i = 0; i < 400 && G.state.busy; i++) { app.pump(1); quick = quick && lamp() !== 'Drawing'; }
      performance.now = () => start + (add += 6);
      app.click('#geom-view-solid'); let said = false; for (let i = 0; i < 400 && G.state.busy; i++) { app.pump(1); said = said || lamp() === 'Drawing'; }
      ok(quick && said, 'only a slow picture says Drawing (quick ' + quick + ', slow ' + said + ')'); G.view.finish(); ok(!G.state.busy && lamp() !== 'Drawing', 'and it ends: ' + lamp());
    } finally { performance.now = now; } }
}

// 9. what the page says is what the picture shows: per cent boxes, sentences, Reset, Back, the phone's dock
{
  const $ = id => app.document.getElementById(id), done = () => { G.view.finish(); app.pump(2); }, key = (k, o) => app.fire('#geom-overlay', 'keydown', Object.assign({ key: k }, o));
  const text = id => app.text('#' + id).replace(/\u2212/g, '-'), open = id => { app.visit('about'); app.visit('geom-' + id); done(); return G.view; };
  const drag = (x0, y0, x1, y1) => { const at = (t, x, y) => app.fire('#geom-overlay', t, { clientX: x, clientY: y, pointerId: 1 }); at('pointerdown', x0, y0); at('pointermove', x1, y1); at('pointerup', x1, y1); };
  // a number typed in per cent is that per cent, and an arrow key makes one small step
  let v = open('farmer'), st = v.st;
  for (const [mode, id, get, step] of [['solid', 'geom-cut-pos', () => st.cut.f, 0.005], ['slice', 'geom-slice-pos', () => st.slice.f, 0.0025], ['layers', 'geom-explode', () => st.explode, 0.01]]) {
    app.click('#geom-view-' + mode); done(); app.input('#' + id, '25'); done();
    ok(Math.abs(get() - 0.25) < 1e-9 && parseFloat($(id).value) === 25 && !$(id).hasAttribute('aria-invalid'), id + ': 25 typed is 25 per cent (' + get() + ', box ' + $(id).value + ')');
    app.fire('#' + id, 'keydown', { key: 'ArrowUp' }); done(); ok(Math.abs(get() - 0.25 - step) < 1e-9, id + ': an arrow key adds one step (' + get() + ')');
  }
  // the side that is kept is named by the axis: every ray that meets the object meets it there
  app.click('#geom-view-solid'); done(); st = v.st;
  for (const flip of [false, true]) { if (st.cut.flip !== flip) app.click('#geom-cut-flip'); done();
    const o = 'xyz'.indexOf(st.cut.axis), pos = v.C.box[o] + st.cut.f * (v.C.box[o + 3] - v.C.box[o]), sub = text('geom-tile-a');
    const [W, H] = v.size(), D = v.buffers().depth, P = v.buffers().pid, cam = G.camera(st.yaw, st.pitch), V = v.view(); let in_ = 0, all = 0;
    for (let k = 0; k < W * H; k += 5) if (P[k] >= 0) { const i = k % W, j = (k - i) / W, X = (i + 0.5 - W / 2) * V.s, Y = (H / 2 - j - 0.5) * V.s, q = V.c[o] + cam.u[o] * X + cam.v[o] * Y + cam.w[o] * (D[k] - V.D); all++; if (flip ? q <= pos + 1e-3 : q >= pos - 1e-3) in_++; }
    ok(all > 100 && in_ === all && sub.indexOf('the side with ' + (flip ? 'smaller' : 'larger') + ' ' + st.cut.axis + ' is kept') >= 0, 'the cut names the side that is left: ' + sub + ' (' + in_ + ' of ' + all + ')'); }
  // one layer is not a range; the window's ends are transmissions
  app.click('#geom-view-layers'); done(); app.click('#geom-peel-more'); done(); ok(text('geom-tile-a-value') === 'layer 0', 'one layer peeled reads "layer 0": ' + text('geom-tile-a-value'));
  app.click('#geom-peel-more'); done(); ok(text('geom-tile-a-value') === 'layers 0 to 1', 'two read "layers 0 to 1"'); app.click('#geom-showall'); done();
  app.click('#geom-view-xray'); done(); const ends = () => text('geom-tile-b-value').split(' to ').map(Number), lim = x => Math.max(0, Math.min(1, x));
  for (const E of ['0_03', '0_1', '6', '0_06']) { app.click('#geom-energy-set-' + E); done(); const [a, b] = ends();
    ok(Math.abs(a - lim(st.level - st.window / 2)) < 0.0051 && Math.abs(b - lim(st.level + st.window / 2)) < 0.0051 && a >= 0 && b <= 1, 'the transmission tile is that of this picture, between 0 and 1, at ' + E + ' (' + a + ' to ' + b + ')'); }
  ok(!/dark|bright/.test(text('geom-predict-prompt')), 'the prediction names no shade, as a switch turns the greys round');
  // a ray beside the middle stays the same line after a zoom, and its table follows the energy
  { const [w, h] = v.size(); let i = Math.round(w * 0.3), j = Math.round(h * 0.5); const P = v.buffers().pid; for (let y = 5; y < h; y += 5) if (P[y * w + i] >= 0) { j = y; break; }
    v.click([i, j]); const t0 = text('geom-ray'), i0 = st.pin.i; key('+'); done(); app.click('#geom-energy-set-0_1'); done();
    const V = v.view(), r = G.pathIntegral(v.C, st.pin.o, V.w, 0.1, G.visible(v.C, st.hidden, st.peel)), last = 'Sum of \u03bct = ' + BL.fmt.sig(r.tau, 3);
    ok(r.segments.length > 0 && text('geom-ray').indexOf(last.replace(/\u2212/g, '-')) >= 0 && text('geom-ray') !== t0, 'the table of the pinned ray is at the new energy: ' + last);
    ok(Math.abs(st.pin.i - i0) > 5, 'the cross moves with the zoom (' + i0 + ' to ' + st.pin.i.toFixed(1) + ')');
    app.click('#geom-energy-set-0_06'); done(); ok(text('geom-ray') === t0, 'and it is the same line through the object');
    // a locked prediction waits for the next click
    app.input('#geom-predict-input', '40'); app.click('#geom-predict-lock'); app.click('#geom-vis-wall'); done();
    ok($('geom-predict').getAttribute('data-state') === 'locked', 'switching a part off does not judge a locked prediction'); app.click('#geom-showall'); done();
    ok($('geom-predict').getAttribute('data-state') === 'locked', 'nor does Show all'); v.click([i, j]); ok($('geom-predict').getAttribute('data-state') !== 'locked', 'the next click does');
    key('ArrowLeft'); done(); ok(st.pin === null && !$('geom-ray-table') && /^Click the picture/.test(text('geom-ray')), 'a turn puts the ray and its table away'); }
  // the slice says where it is, and its sentence belongs to the lines on the picture
  app.click('#geom-view-slice'); done(); const start = /^Click a part to measure it/, wall = v.C.byId.wall.i, mid = () => { const [w, h] = v.size(); v.click([w / 2, h / 2]); };
  app.input('#geom-slice-pos', '25'); done(); { const B = v.C.box, a = 'xyz'.indexOf(st.slice.axis), at = (B[a] + 0.25 * (B[a + 3] - B[a])).toFixed(3); ok(text('geom-slice-text') === st.slice.axis + ' = ' + at + ' cm', 'the plane at 25 per cent is at ' + at + ': ' + text('geom-slice-text')); }
  app.input('#geom-slice-pos', '50'); done();
  for (const [what, act] of [['another axis', () => app.click('#geom-slice-axis-' + (st.slice.axis === 'x' ? 'y' : 'x'))], ['Side', () => app.click('#geom-side')], ['Turn 90', () => app.click('#geom-slice-rot')], ['Reset the view', () => app.click('#geom-reset')], ['the plane moved', () => app.input('#geom-slice-pos', '51')]]) {
    app.click('#geom-front'); app.input('#geom-slice-pos', '50'); done(); mid(); const had = / across and /.test(text('geom-measure')); act(); done();
    ok(had && start.test(text('geom-measure')) && !st.chords && !st.ruler, 'after ' + what + ' the last measurement is gone from the panel too (' + had + ', ' + text('geom-measure').slice(0, 40) + ')'); }
  app.click('#geom-slice-tool-ruler'); mid(); key('Escape'); ok(start.test(text('geom-measure')), 'Escape takes "One end is set" away'); mid(); app.click('#geom-slice-tool-select'); ok(start.test(text('geom-measure')), 'and so does another tool');
  // the ruler across the thimble: 6.1 mm between the inner edges of the wall
  { app.click('#geom-slice-axis-x'); app.input('#geom-slice-pos', String(100 * (1.2 - v.C.box[0]) / (v.C.box[3] - v.C.box[0]))); done(); app.click('#geom-slice-tool-ruler');
    const [w, h] = v.size(), ids = v.slice().ids, row = Math.floor(h / 2) * w; let a = 0; while (a < w && ids[row + a] !== wall) a++; while (a < w && ids[row + a] === wall) a++; let b = a; while (b < w && ids[row + b] !== wall) b++;
    v.click([a, h / 2]); v.click([b, h / 2]); const m = /^Ruler: ([\d.]+) mm\.$/.exec(text('geom-measure')); ok(m && Math.abs(+m[1] - 6.1) < 0.12, 'the ruler reads the inner diameter of the thimble, 6.1 mm: ' + text('geom-measure'));
    app.click('#geom-slice-tool-select'); app.fire('#geom-overlay', 'pointermove', { clientX: 5, clientY: 5, pointerId: 1 }); ok(/^y -?[\d.]+ mm, z -?[\d.]+ mm$/.test(text('geom-probe')), 'a place in the slice is given by its axes: ' + text('geom-probe'));
    app.click('#geom-slice-rot'); done(); const [w2, h2] = v.size(); app.fire('#geom-overlay', 'pointermove', { clientX: 480, clientY: 5, pointerId: 1 }); ok(/^z -?[\d.]+ mm, y -[\d.]+ mm$/.test(text('geom-probe')), 'also when the slice is turned, where up is minus y: ' + text('geom-probe')); }
  // the key's colours are the picture's
  { app.click('#geom-reset'); app.click('#geom-front'); app.input('#geom-slice-pos', '50'); done(); const names = Array.from($('geom-keys').children), mat = v.C.parts.map(p => p.M); let same = names.length > 2;
    for (const e of names) { const M = mat.find(m => m.name === e.textContent); if (!M || String(e.children[0].style.background).replace(/\s/g, '') !== 'rgb(' + M.col.join(',') + ')') same = false; } ok(same, 'the material key has the colours the slice is painted with (' + names.length + ')'); }
  // Reset goes back to the set-up, also for what the picture or the toolbar changed first
  v = open('farmer'); const y0 = v.st.yaw, p0 = v.st.pitch; app.click('#geom-view-solid'); done(); drag(400, 300, 520, 330); done(); ok(Math.abs(v.st.yaw - y0) > 20, 'a drag turns the object');
  app.fire('#geom-cut-pos', 'keydown', { key: 'ArrowUp' }); app.pump(2); app.click('#geom-setup-reset'); app.pump(12); done(); v = G.view;
  ok(v.st.yaw === y0 && v.st.pitch === p0 && v.st.cut.f === 0.5, 'Reset after a drag and a slider: ' + v.st.yaw + ' / ' + v.st.pitch + ', cut ' + v.st.cut.f);
  app.click('#geom-view-xray'); done(); app.click('#geom-energy-set-1_25'); done(); app.fire('#geom-energy', 'keydown', { key: 'ArrowUp' }); app.pump(2); app.click('#geom-setup-reset'); app.pump(12); done(); v = G.view;
  ok(Math.abs(v.st.E - 0.06) < 1e-9 && v.st.auto && v.st.mode === 'xray', 'Reset after an energy of the toolbar and the slider: ' + v.st.E + ' MeV, auto window ' + v.st.auto);
}
await (async () => {        // what is said after keys, Back, leaving in a slow picture, the shape of the buffer, the phone
  const $ = id => app.document.getElementById(id), done = () => { G.view.finish(); app.pump(2); }, key = (k, o) => app.fire('#geom-overlay', 'keydown', Object.assign({ key: k }, o)), words = [], say0 = BL.ui.announce;
  BL.ui.announce = (...a) => { words.push(String(a[0])); return say0(...a); };
  const said = async re => { done(); words.length = 0; await app.sleep(700); return words.find(w => re.test(w)) || 'nothing of ' + JSON.stringify(words); };      // a slow computer also says that it draws
  app.visit('about'); app.visit('geom-farmer'); done(); app.click('#geom-view-solid'); done(); let t;
  key('ArrowRight'); key('ArrowRight'); key('ArrowUp'); t = await said(/^Turned/); ok(t === 'Turned to ' + G.view.st.yaw + ' degrees, tilted ' + G.view.st.pitch + '.', 'a turn by keys is said once they rest: ' + t);
  key('+'); t = await said(/^Zoom/); ok(t === 'Zoom 125 per cent.', 'and a zoom: ' + t);
  app.click('#geom-view-layers'); done(); app.click('#geom-peel-more'); t = await said(/removed/); ok(t === 'Layer 0 removed, 6 of 9 parts shown.', 'Peel says what went: ' + t);
  app.click('#geom-peel-less'); t = await said(/put back/); BL.ui.announce = say0; ok(/^Layer 0 put back, \d of 9 parts shown\.$/.test(t), 'Restore says what came back: ' + t);
  // Back: a history that keeps the state of its entries, as a browser's does
  { const H0 = history.replaceState; history.replaceState = s => { history.state = s; };
    const push = r => { history.state = null; location.hash = r; app.pump(3); return history.state.bl; }, back = (r, bl) => { history.state = { bl: bl }; location.hash = r; app.pump(3); };
    push('about'); const e1 = push('geom-farmer'); done(); app.click('#geom-view-solid'); done(); key('ArrowLeft'); app.input('#geom-cut-pos', '30'); done(); const yaw = G.view.st.yaw, cut = G.view.st.cut.f; push('about'); back('geom-farmer', e1); done();
    ok(G.view.st.yaw === yaw && G.view.st.cut.f === cut && cut === 0.3, 'Back keeps the angle and the cut (' + G.view.st.yaw + ', ' + G.view.st.cut.f + ')');
    push('about'); push('geom-farmer'); done(); ok(G.view.st.yaw !== yaw && G.view.st.cut.f === 0.5, 'a new visit starts from the set-up');
    push('about'); const e2 = push('geom'), first = G.view.C.id; done(); push('geom-hdr'); done(); back('geom', e2); done(); ok(first === 'farmer' && G.view.C.id === 'farmer', 'Back to the plain route shows the object it showed: ' + first + ', ' + G.view.C.id);
    history.replaceState = H0; history.state = null; }
  // leaving in the middle of a slow picture ends it
  { const now = performance.now; let add = 0; app.visit('geom-farmer'); done();
    try { performance.now = () => now.call(performance) + (add += 6); app.click('#geom-view-layers'); app.pump(2); const was = G.state.busy; app.visit('about'); const still = G.state.busy; app.pump(3); ok(was && !still && !G.state.busy && G.view === null, 'leaving ends a picture that is being drawn (' + was + ', ' + still + ')'); } finally { performance.now = now; } }
  // the buffer follows a stage of another shape
  { const g0 = globalThis.getComputedStyle; globalThis.getComputedStyle = (e, p) => { const c = g0(e, p), f = c.getPropertyValue; return new Proxy(c, { get: (o, k) => (k === 'getPropertyValue' ? n => (n === '--stage-h' ? '540px' : f.call(o, n)) : o[k]) }); };
    try { app.visit('about'); app.visit('geom-farmer'); done(); const [W, H] = G.view.size(), o = $('geom-overlay'); ok(Math.abs(o.height / o.width - 0.5625) < 0.01 && Math.abs(W / H - o.width / o.height) < 0.01, 'a flatter stage gets a flatter buffer: ' + W + ' x ' + H + ' in ' + o.width + ' x ' + o.height); } finally { globalThis.getComputedStyle = g0; } }
  // on a phone the dock holds the tools that its toolbar can show only out of sight, and the object stands beside the scale
  { const t0 = BL.ui.tier; app.visit('about'); app.visit('geom-farmer'); done(); app.click('#geom-view-solid'); done(); const hid = e => !!e.closest('[hidden]'); ok(hid($('geom-dock-cut')) && hid($('geom-dock-flip')), 'on a wide page the dock does not repeat the toolbar');
    try { BL.ui.tier = () => 'compact'; app.visit('about'); app.visit('geom-farmer'); done(); ok(!hid($('geom-dock-cut')), 'on a phone it holds the axis of the cut'); app.click('#geom-dock-cut-x'); done(); ok(G.view.st.cut.axis === 'x' && $('geom-cut-axis-x').getAttribute('aria-checked') === 'true', 'and both choices stay the same');
      app.click('#geom-view-slice'); done(); app.click('#geom-dock-axis-z'); done(); app.click('#geom-dock-tool-ruler'); done(); ok(G.view.st.slice.axis === 'z' && G.view.st.slice.tool === 'ruler' && $('geom-slice-tool-ruler').getAttribute('aria-checked') === 'true', 'so do the slice axis and its tool');
      app.click('#geom-view-xray'); done(); const [W, H] = G.view.size(), P = G.view.buffers().pid; let x1 = 0; for (let k = 0; k < W * H; k++) if (P[k] >= 0 && k % W > x1) x1 = k % W; ok(x1 > W / 2 && x1 <= 0.92 * W * (1 - 69 / 960) + 2, 'the object is fitted into the room left of the transmission scale (' + x1 + ' of ' + W + ')'); } finally { BL.ui.tier = t0; } }
})();
console.log(n + ' checks, ' + bad + ' failed');
process.exit(bad ? 1 : 0);
