/* Supplemental lighting and finishes for the generic CT teaching room. The
 * scanner's own nodes remain the source of geometry, poses and visibility. */
(function () {
  'use strict';
  const BL = window.BL;
  if (!BL.studio) return;
  BL.studio.scanner = function (B, scene, software, nodes, room, getRoom) {
    const G = BL.gl, g = G.geo, m = G.m4, D = Math.PI / 180;
    const A = BL.studio.appearance(B, scene, software);
    const { surface, place, shell, bone, aluminum, titanium, carbon, ink, glaze,
      jade, mint, steel, chalk, slate, seam } = A;
    const objects = [], batches = new Map();
    // These are the existing opaque surfaces. In particular the clear front
    // housing and rotor, slice, phantom and fan stay in the teaching renderer.
    const finishes = { housing: shell, liner: titanium, trim: glaze, plinth: shell,
      rotorRim: aluminum, tube: bone, coll: steel, det: carbon, top: carbon,
      carriage: shell, column: aluminum, base: shell };
    const view = getRoom().v;
    const parts = BL.studio.hardware(view, nodes, finishes, A);
    const walls = BL.studio.enclosure(B, scene, software, nodes, A, view);
    function detail(name, geo, material, matrix, frame = 'room', group = 'room') {
      const id = [frame, group, material.name].join('/');
      if (!batches.has(id)) batches.set(id, { id, frame, group, material, pieces: [] });
      batches.get(id).pieces.push([geo, matrix]);
    }
    function block(name, x, y, z, w, h, d, material, radius = 0, frame = 'room', group = 'room') {
      const geo = radius ? g.roundBox(w, h, d, Math.min(radius, w * .48, h * .48, d * .48), 4) : g.box(w, h, d);
      detail(name, geo, material, m.T(x, y, z), frame, group);
    }
    function ring(name, radius, tube, z, material, frame = 'room', group = 'gantry') {
      detail(name, g.torus(radius, tube, 112, 8), material, m.chain(m.T(0, 0, z), m.RX(Math.PI / 2)), frame, group);
    }
    // Architecture shares the schematic room's floor and two wall positions.
    // Camera-side walls and their fittings disappear together as a cutaway.
    const F = room.floor;
    block('Ceiling', 0, F + 384, 0, 1100, 8, 1100, slate, 0, 'room', 'ceiling');
    for (let i = -5; i <= 5; i++) {
      block('Ceiling joint', i * 100, F + 379.5, 0, .8, .8, 1100, seam, 0, 'room', 'ceiling');
      if (i) block('Ceiling light', i * 100, F + 378.5, -35, 48, 1.8, 200, chalk, .7, 'room', 'ceiling');
    }
    // Trim stays on the solid rear housing and existing opaque bore surround.
    // Nothing fills the clear front shell or conceals the teaching rotor.
    ring('Rear perimeter', room.outer - 4.7, .8, -room.half - room.gap - .3, aluminum);
    ring('Rear status ring', room.outer - 8, .45, -room.half - room.gap - .65, jade);
    for (const z of [-1, 1]) {
      ring('Bore lip', room.bore + 5.6, .65, z * (room.half + room.gap - 1.3), aluminum);
      ring('Bore light', room.bore + 7.3, .34, z * (room.half + room.gap - 1.1), mint);
    }
    for (let i = 0; i < 12; i++) {
      const angle = i * 30 * D;
      detail('Rear indexing', g.box(.6, 3.2, .45), titanium,
        m.chain(m.RZ(angle), m.T(0, room.outer - 12, -room.half - room.gap - .85)), 'room', 'gantry');
    }
    block('Plinth reveal', 0, F + 14.2, 0, 142, 1, 68, steel, .4, 'room', 'gantry');
    block('Plinth inset', 0, F + 3.2, 36.7, 109, 4, 1, carbon, .4, 'room', 'gantry');
    block('Plinth status', -46, F + 3.5, 37.3, 12, .7, .5, jade, .2, 'room', 'gantry');
    // The source details inherit the exact live tube matrix.
    for (const side of [-1, 1]) {
      block('Source side', side * 8.1, 69, 0, .6, 10, 7, aluminum, .2, 'tube', 'tube');
      for (let i = 0; i < 5; i++) block('Source vent', side * 8.5, 65.5 + i * 1.8, 0, .35, .65, 5.6, ink, .15, 'tube', 'tube');
      block('Couch edge', side * 22, -2, 40, .65, .8, 198, titanium, .2, 'couch', 'top');
      block('Couch rail light', side * 22.35, -2, 107, .2, .4, 31, jade, .1, 'couch', 'top');
    }
    block('Source status', 0, 77.9, 5.3, 6, .7, .45, jade, .2, 'tube', 'tube');
    block('Couch foot', 0, F + 2, 105, 61, 4, 88, steel, 1.8, 'room', 'base');
    block('Couch controls', 0, F + 8, 150.8, 27, 6, 1, carbon, .5, 'room', 'base');
    for (let i = 0; i < 4; i++) block('Couch control', -8 + i * 5, F + 8, 151.4, 2.5, 1.2, .4, i ? aluminum : jade, .2, 'room', 'base');
    if (document.documentElement.dataset.desktop === 'studio') {
      const pearl = A.enamel('Desktop CT pearl', '#bbced2', .1, .43);
      const recess = A.enamel('Desktop CT recess', '#233840', .12, .64);
      const alloy = A.enamel('Desktop CT alloy', '#bdced2', .5, .32);
      // Rear annulus joints remain behind the clear front housing. The bore,
      // rotor, fan and scanned slice retain their original unobstructed pass.
      const rear = -room.half - room.gap - .85;
      ring('Rear shell seam', room.outer - 17, .24, rear, pearl);
      ring('Rear circumferential joint', room.outer + .08, .19, -room.gap - room.half / 2, recess);
      function sideSkin(name, x, y, z, w, h, d, material, radius, frame, group) {
        detail(name, g.roundBox(6, h, d, radius, 5), material,
          m.chain(m.T(x, y, z), m.S(w / 6, 1, 1)), frame, group);
      }
      for (let i = 0; i < 6; i++) {
        const angle = (i * 60 + 30) * D;
        const r = (room.outer + room.bore + 16) / 2;
        detail('Rear panel joint', g.box(.34, room.outer - room.bore - 24, .28), recess,
          m.chain(m.RZ(angle), m.T(0, r, rear)), 'room', 'gantry');
        detail('Rear captive screw', g.cylinder(.55, .55, .3, 16), alloy,
          m.chain(m.RZ(angle), m.T(0, room.outer - 12, rear - .2), m.RX(Math.PI / 2)), 'room', 'gantry');
      }
      for (const side of [-1, 1]) {
        // Low plinth ventilation and a satin edge stop the large base reading
        // as one moulded block. These inherit the existing base visibility.
        block('Base side reveal', side * 32.35, F + 7, 105, .4, 5.6, 61, recess, .18, 'room', 'base');
        for (let j = 0; j < 9; j++)
          block('Base side vent', side * 32.68, F + 7, 80 + j * 6.2, .18, 3.3, 1.15, alloy, .08, 'room', 'base');
        sideSkin('Carriage reveal', side * 20.12, -8.6, 105, .35, 5, 70, recess, 1.7, 'couch', 'carriage');
        sideSkin('Carriage insert', side * 20.4, -8.6, 105, .2, 3.4, 67, pearl, 1.3, 'couch', 'carriage');
        // Support faces stay below the couch, at its exact live b offset.
        block('Couch rail', side * 19, -4.5, 76, 1.1, 1.2, 139, alloy, .45, 'couch', 'top');
        block('Tube end plate', side * 6.6, 69, 5.55, 1.1, 9, .32, alloy, .15, 'tube', 'tube');
        for (const y of [65.5, 72.5]) detail('Tube fastener', g.cylinder(.3, .3, .22, 12), recess,
          m.chain(m.T(side * 5.4, y, 5.8), m.RX(Math.PI / 2)), 'tube', 'tube');
      }
      block('Tube inset', 0, 69, 5.6, 7.8, 8.5, .3, pearl, .14, 'tube', 'tube');
      block('Tube panel seam', 0, 64.7, 5.8, 8, .3, .15, recess, .07, 'tube', 'tube');
      const key = scene.lights.find(l => l.name === 'Ceiling panels');
      const rim = scene.lights.find(l => l.name === 'Cool rim');
      if (key) { key.diffuse = A.color('#fff0dd'); key.intensity = 1.48; }
      if (rim) { rim.diffuse = A.color('#a5def0'); rim.intensity = 1.04; }
    }
    for (const batch of batches.values()) objects.push({ q: surface(batch.id, g.merge(batch.pieces), batch.material, false), frame: batch.frame, group: batch.group });
    batches.clear();
    return {
      key() { return [getRoom().b, walls.key(), parts.key()].join('/'); },
      sync(camera) {
        const r = getRoom();
        walls.sync(camera);
        parts.sync(camera);
        const show = { room: true, ceiling: camera.eye[1] < F + 377, gantry: parts.visible(nodes.housing),
          tube: parts.visible(nodes.tube), top: parts.visible(nodes.top), carriage: parts.visible(nodes.carriage), base: parts.visible(nodes.base) };
        for (const a of objects) {
          a.q.isVisible = show[a.group];
          if (a.frame === 'tube') place(a.q, nodes.tube.M);
          if (a.frame === 'couch') place(a.q, m.T(0, -r.b, 0));
        }
      }
    };
  };
})();
