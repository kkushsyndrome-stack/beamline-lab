/* Studio treatment room. The opaque parts use the same vertices and live
 * matrices as the classic view. The apparatus, aperture, target, phantom,
 * dose-independent field light and collision boxes are defined in machines.js.
 * The wall fittings and trim here have no influence on any calculation. */
(function () {
  'use strict';
  const BL = window.BL;
  if (!BL.studio) return;
  BL.studio.room = function (B, scene, software, nodes, getRoom, view) {
    const G = BL.gl,
      m = G.m4,
      g = G.geo,
      D = Math.PI / 180;
    const palette = BL.studio.appearance(B, scene, software);
    const { surface, place, shell, bone, aluminum, titanium, carbon, ink, glaze, jade, mint, steel, chalk, panel, slate, seam, color } = palette;
    const objects = [],
      batches = new Map();
    // No substitute meshes for teaching surfaces. The translucent phantom and
    // internal target are drawn by the lab, in the same pass as in the inset.
    const finishes = {
      stand: shell,
      drum: titanium,
      arm: shell,
      head: bone,
      band: glaze,
      coll: aluminum,
      win: ink,
      cross: steel,
      turn: steel,
      ring: aluminum,
      base: shell,
      column: aluminum,
      top: carbon,
      rails: titanium
    };
    const parts = BL.studio.hardware(view, nodes, finishes, palette, { noShadow: ['turn', 'ring', 'win', 'cross'] });
    const walls = BL.studio.enclosure(B, scene, software, nodes, palette, view);

    // Merge repeated details by finish, rigid frame and cutaway group. A camera
    // outside a wall sees through it, including the trim, luminaires and door.
    function details(group, geo, mat, local, frame = 'room') {
      const id = [frame, group, mat.name].join('/');
      if (!batches.has(id)) batches.set(id, { id, frame, group, mat, pieces: [] });
      batches.get(id).pieces.push([geo, local]);
    }
    function block(name, x, y, z, w, h, d, mat, r = 0, frameName = 'room') {
      details(name, r ? g.roundBox(w, h, d, Math.min(r, w * 0.48, h * 0.48, d * 0.48), 4) : g.box(w, h, d), mat, m.T(x, y, z), frameName);
    }
    function disc(name, z, r, h, mat, fr = 'gantry') {
      details(name, g.cylinder(r, r, h, 96), mat, m.chain(m.T(0, 0, z), m.RX(Math.PI / 2)), fr);
    }
    function ring(name, z, r, t, mat, fr = 'gantry') {
      details(name, g.torus(r, t, 112, 10), mat, m.chain(m.T(0, 0, z), m.RX(Math.PI / 2)), fr);
    }
    // Keep the room fittings outside the moving assembly.
    block('ceiling', 0, 250, 0, 1350, 8, 1340, slate);
    for (let k = -3; k <= 3; k++) {
      const x = k * 124;
      block('ceiling', x, 245.4, 0, 0.85, 0.8, 1090, seam);
      if (k !== 0) block('ceiling', x, 244, -85, 60, 2.2, 220, chalk, 0.8);
    }
    block('stand', 0, -122, -208, 220, 14, 126, steel, 6);
    block('stand', 0, 2, -154.4, 203, 244, 6, aluminum, 2.7);
    disc('drum', -141.9, 100.9, 2.1, shell);
    disc('drum', -140.3, 87, 1.4, slate);
    disc('drum', -139.4, 78, 1.45, panel);
    ring('drum', -141.1, 107, 1.3, steel);
    ring('drum', -140.55, 96.5, 1.18, jade);
    ring('drum', -138, 76, 1.5, aluminum);
    ring('drum', -137.8, 33, 0.75, steel);
    disc('drum', -137, 28, 3.8, slate);
    for (let i = 0; i < 36; i++) {
      const M = m.chain(m.RZ(i * 10 * D), m.T(0, 91, -139.4));
      details('drum', g.box(i % 9 === 0 ? 1.65 : 0.9, i % 9 === 0 ? 4.5 : 2.6, 0.75), i % 9 === 0 ? glaze : titanium, M, 'gantry');
    }
    block('arm', 0, 107, -87, 61, 9, 94, steel, 3, 'gantry');
    block('head', 0, 66.4, -3, 73.1, 1.15, 75.3, jade, 0.55, 'gantry');
    block('head', 0, 87, 34.1, 45, 15, 1.65, carbon, 0.8, 'gantry');
    block('head', -14.5, 87, 35.1, 8, 1.4, 0.55, jade, 0.27, 'gantry');
    for (let j = 0; j < 5; j++) block('head', -2 + j * 3.6, 87, 35.1, 1.45, 5.8, 0.58, titanium, 0.28, 'gantry');
    for (let j = 0; j < 8; j++) block('head', 36.05, 88, -18 + j * 3.9, 0.6, 11.2, 1.6, titanium, 0.25, 'gantry');
    details('coll', g.torus(29.45, 0.82, 80, 8), steel, m.T(0, 47, 0), 'coll');
    details('coll', g.torus(21.8, 0.55, 80, 8), mint, m.T(0, 41.8, 0), 'coll');
    for (const side of [-1, 1]) {
      block('rails', side * 27.6, -13.33, 45, 0.62, 0.82, 176, jade, 0.25, 'couch');
      block('top', side * 24, -16.5, 104, 7, 5, 41, ink, 1.4, 'couch');
      block('base', side * 32.1, -103, 99, 1, 34, 49, aluminum, 0.45, 'couch');
    }
    block('base', 0, -125, 100, 68, 7, 86, carbon, 3, 'couch');
    block('column', 0, -69.5, 105, 54, 5, 57, steel, 2.3, 'couch');
    block('column', 0, -18.8, 104, 49, 8, 55, ink, 3.4, 'couch');
    block('base', 0, -97.4, 140.1, 32, 15, 1.65, carbon, 0.8, 'couch');
    for (let j = 0; j < 4; j++) block('base', -9 + j * 6, -97.3, 141, 3, 2, 0.9, j === 0 ? jade : aluminum, 0.42, 'couch');
    for (let i = 0; i < 48; i++) {
      const M = m.chain(m.RY(i * 7.5 * D), m.T(0, -128.54, 114.7));
      details('turn', g.box(0.77, 0.1, i % 4 === 0 ? 6 : 3), i % 4 === 0 ? mint : aluminum, M, 'couch');
    }
    details('turn', g.torus(118.2, 0.34, 160, 8), jade, m.T(0, -128.75, 0), 'couch');
    if (document.documentElement.dataset.desktop === 'studio') {
      // Cosmetic construction only. Each detail shares its teaching part's
      // visibility and rigid frame; none changes the registered apparatus.
      const enamel = palette.enamel('Desktop pearl enamel', '#b7cbd0', .09, .43);
      const recess = palette.enamel('Desktop graphite recess', '#233841', .12, .63);
      const satin = palette.enamel('Desktop machined alloy', '#bed0d4', .52, .31);
      const warm = palette.enamel('Desktop warm diffuser', '#f1dbba', .02, .45, .24);
      // Flatten a fully rounded casing after tessellation, retaining a real
      // corner radius across the panel face even when its skin is very thin.
      function skin(group, x, y, z, w, h, d, mat, side, frame = 'room') {
        const shape = g.roundBox(side ? 8 : w, h, side ? d : 8, 2.6, 5);
        details(group, shape, mat, m.chain(m.T(x, y, z), m.S(side ? w / 8 : 1, 1, side ? 1 : d / 8)), frame);
      }
      for (const side of [-1, 1]) {
        // Split cabinet skins and side ventilation cartridges.
        skin('stand', side * 84, 4, -149.7, 20, 200, .65, recess, false);
        skin('stand', side * 84, 4, -149.15, 18.6, 198.6, .5, enamel, false);
        skin('stand', side * 105.15, -4, -208, .6, 100, 57, recess, true);
        skin('stand', side * 105.55, -4, -208, .35, 96, 53, titanium, true);
        for (let j = 0; j < 14; j++)
          block('stand', side * 105.8, -42 + j * 5.8, -208, .2, 1.45, 43, recess, .09);
        block('stand', side * 83, 113, -150.1, 13, 1.05, .4, warm, .18);
        for (const y of [-88, 96]) {
          details('stand', g.cylinder(.85, .85, .3, 16), satin,
            m.chain(m.T(side * 84, y, -148.7), m.RX(Math.PI / 2)));
          block('stand', side * 84, y, -148.48, .85, .18, .08, recess);
        }
        // Flush arm access inserts sit on the existing opaque side faces.
        skin('arm', side * 30.15, 108, -88, .5, 13.6, 67, recess, true, 'gantry');
        skin('arm', side * 30.5, 108, -88, .28, 12.3, 65.5, enamel, true, 'gantry');
        // The head seam follows the lower opaque housing, above the aperture.
        block('head', side * 35.7, 76, -3, .35, .48, 40, recess, .16, 'gantry');
        block('head', side * 35.65, 95, -25, .4, 7, 1.2, satin, .18, 'gantry');
        // Removable couch service cassettes and telescoping column reveals.
        skin('base', side * 32.8, -103, 99, .36, 30, 45, recess, true, 'couch');
        skin('base', side * 33.05, -103, 99, .2, 28.3, 43.3, enamel, true, 'couch');
        for (let j = 0; j < 7; j++)
          block('base', side * 33.23, -102, 83 + j * 5.2, .16, 11, 1.1, recess, .07, 'couch');
        block('column', side * 24.3, -45, 105, .32, .8, 36, recess, .14, 'couch');
        block('column', side * 24.3, -59, 105, .32, .65, 36, recess, .14, 'couch');
        block('rails', side * 27.6, -15.1, 64, .68, .65, 80, satin, .28, 'couch');
      }
      // Layer the front control recess without adding labels or a fake screen.
      block('base', 0, -97.4, 141.02, 29, 12.2, .3, recess, .14, 'couch');
      block('base', 0, -104, 141.1, 18, .6, .3, satin, .14, 'couch');
      const key = scene.lights.find(l => l.name === 'Ceiling panels');
      const rim = scene.lights.find(l => l.name === 'Cool rim');
      if (key) { key.diffuse = color('#fff0da'); key.intensity = 1.55; }
      if (rim) { rim.diffuse = color('#a1d9ed'); rim.intensity = 1.08; }
    }
    function pool(name, x, y, z, w, h, opacity, frameName) {
      const tex = new B.DynamicTexture(name + ' shadow', { width: 256, height: 256 }, scene, true);
      const ctx = tex.getContext(),
        grad = ctx.createRadialGradient(128, 128, 0, 128, 128, 126);
      for (const [t, a] of [
        [0, 0.97],
        [0.46, 0.8],
        [0.68, 0.48],
        [0.86, 0.1],
        [1, 0]
      ])
        grad.addColorStop(t, 'rgba(0,0,0,' + a + ')');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 256);
      tex.hasAlpha = true;
      tex.update(false);
      const mat = new B.StandardMaterial(name, scene);
      mat.diffuseTexture = tex;
      mat.useAlphaFromDiffuseTexture = true;
      mat.disableLighting = true;
      mat.emissiveColor = color('#102530');
      mat.alpha = opacity;
      mat.backFaceCulling = false;
      mat.transparencyMode = B.Material.MATERIAL_ALPHABLEND;
      mat.disableDepthWrite = true;
      details(name === 'Phantom contact' ? 'top' : 'floor', g.plane(w, h, 1, 1), mat, m.T(x, y, z), frameName);
    }
    pool('Stand contact', 0, -129.68, -195, 394, 246, 0.67, 'room');
    pool('Couch contact', 0, -128.28, 92, 168, 137, 0.76, 'couch');
    pool('Outer contact', 0, -129.48, 110, 178, 188, 0.48, 'couch');
    pool('Turntable shadows', 0, -129.61, 0, 343, 343, 0.36, 'room');
    pool('Phantom contact', 0, -10.9, 0, 49, 108, 0.66, 'couch');
    for (const batch of batches.values()) {
      const q = surface(batch.id, g.merge(batch.pieces), batch.mat, false);
      objects.push({ q, group: batch.group, frame: batch.frame });
    }
    batches.clear();
    return {
      key() {
        const r = getRoom();
        return [r.g, r.c, r.t, walls.key(), parts.key()].join('/');
      },
      sync(camera) {
        const r = getRoom(),
          k = BL.machlab.room;
        const gantry = k.gantryM(r.g);
        const frames = { gantry, coll: m.mul(gantry, m.RY(r.c * D)), couch: k.couchM(r.t) };
        walls.sync(camera);
        parts.sync(camera);
        const y = camera.eye[1];
        const show = { floor: y > nodes.floor.M[13] && parts.visible(nodes.floor), ceiling: y < 241 };
        for (const a of objects) {
          a.q.isVisible = show[a.group] ?? parts.visible(nodes[a.group]);
          const transform = frames[a.frame];
          if (transform) place(a.q, transform);
        }
      }
    };
  };
})();
