/* A display stand for Tracks in 3D. The water, depth ticks, pencil beam,
 * trajectories and energy surface all stay in the lab's own drawing pass.
 * Only the physical dimensions of the water are inputs to this scene. */
(function () {
  'use strict';
  const BL = window.BL;
  if (!BL.studio) return;
  BL.studio.tracks = function (B, scene, software, dimensions) {
    const { geo: g, m4: m } = BL.gl;
    // A small tabletop with contact shading in the work surface. The room's
    // directional shadow map is scaled for a gantry, not for these 1 cm marks.
    const { surface, place, enamel, carbon, ink, steel, aluminum, titanium, jade, mint, glaze, bone } =
      BL.studio.appearance(B, scene, true);
    const deck = enamel('Glass backing', '#163443', .17, .54);
    const minor = enamel('Faint ruling', '#2b4958', .08, .64);
    const major = enamel('Depth ruling', '#436979', .09, .58);
    const amber = enamel('Incident beam guide', '#ffbd57', .08, .32, .68);
    const objects = [];
    let current = '';

    // Match the vignette at the outer edge. Soft occlusion under the frame
    // gives the feet a contact point with no per-frame texture work.
    const texture = new B.DynamicTexture('Bench shade', software ? 256 : 512, scene, true);
    const ctx = texture.getContext(), size = texture.getSize().width;
    ctx.scale(size, size);
    const halo = ctx.createRadialGradient(.49, .43, .02, .5, .5, .47);
    halo.addColorStop(0, '#3e5964');
    halo.addColorStop(.4, '#243b47');
    halo.addColorStop(1, '#0a1721');
    ctx.fillStyle = halo; ctx.fillRect(0, 0, 1, 1);
    for (let i = 0; i < 24; i++) {
      const r = .102 + i * .0027;
      ctx.fillStyle = 'rgba(4,13,20,.074)';
      ctx.beginPath();
      ctx.roundRect(.5 - r, .49 - r, 2 * r, 2 * r, .018 + .0016 * i);
      ctx.fill();
    }
    texture.wrapU = texture.wrapV = B.Texture.CLAMP_ADDRESSMODE;
    texture.update(false);
    const table = enamel('Worktop', '#ffffff', .08, .83);
    table.albedoTexture = texture;
    function rebuild({ L, Wd }) {
      // Only a new water size replaces the meshes. Retain all the materials,
      // shaders and the engine when a new particle or energy is chosen.
      for (const { mesh } of objects) mesh.dispose();
      objects.length = 0;
      const x = L / 2, z = Wd / 2;
      const mount = (name, geom, mat, matrix) => {
        const mesh = surface(name, geom, mat, false);
        if (matrix) place(mesh, matrix);
        objects.push({ mesh, source: name.startsWith('Source / ') });
      };
      const bench = g.plane(28 * (L + 5), 28 * (Wd + 4));
      for (let k = 0; k < bench.uv.length; k++) bench.uv[k] = (bench.uv[k] - .5) * 8 + .5;
      mount('Work surface', bench, table, m.T(0, -2.95, 0));
      mount('Water support', g.box(L, .12, Wd), deck, m.T(0, -1.73, 0));
      const groups = new Map();
      function piece(group, shape, mat, M) {
        const name = group + ' / ' + mat.name;
        if (!groups.has(name)) groups.set(name, { name, mat, parts: [] });
        groups.get(name).parts.push([shape, M]);
      }
      function box(group, mat, X, Y, Z, w, h, d, r) {
        piece(group, r ? g.roundBox(w, h, d, r, 4) : g.box(w, h, d), mat, m.T(X, Y, Z));
      }
      // The water ends at y = -1.65 cm. Even the uppermost mark lies below it.
      box('Base', carbon, 0, -2.08, 0, L + 1.24, .65, Wd + 1.24, .2);
      box('Base', steel, 0, -2.41, 0, L + .97, .18, Wd + .97, .08);
      for (const side of [-1, 1]) {
        box('Base', titanium, 0, -1.8, side * (z + .28), L + 1, .24, .56, .08);
        box('Base', titanium, side * (x + .28), -1.8, 0, .56, .24, Wd + .16, .08);
        box('Base', jade, 0, -2.12, side * (z + .625), L - 1.3, .046, .02);
        box('Base', glaze, side * (x + .625), -2.12, 0, .02, .085, Wd - 1.3);
        for (const end of [-1, 1]) {
          const a = side * (x - .36), b = end * (z - .36);
          piece('Base', g.cylinder(.45, .51, .4, 24), ink, m.T(a, -2.74, b));
          piece('Base', g.cylinder(.5, .5, .12, 24), aluminum, m.T(a, -2.56, b));
          box('Base', aluminum, side * x, -2.06, end * (z + .53), 1.12, .58, .24, .1);
          piece('Base', g.cylinder(.09, .09, .017, 16), ink, m.T(side * (x + .25), -1.67, end * (z + .25)));
        }
      }
      // The same origin and 1 cm intervals as the original scale, right down
      // to the last partial group of five. The guide doubles as a depth grid.
      for (let i = 0; i <= L; i++) {
        const five = i % 5 === 0, X = i - x;
        box('Depth scale', five ? major : minor, X, -1.664, 0, five ? .032 : .018, .008, Wd);
        for (const edge of [-1, 1]) {
          box('Depth scale', five ? mint : bone, X, -1.668, edge * (z + (five ? .26 : .15)), five ? .058 : .035, .012, five ? .44 : .22);
        }
      }
      for (let i = 1; i < Wd; i++) box('Depth scale', minor, 0, -1.664, i - z, L, .008, .017);
      // An open guide at the start of the incident line. Its stand is
      // separate from the water. It is hidden when looking down the beam.
      const guide = (dx, shape, mat) => piece('Source', shape, mat,
        m.chain(m.T(-x - 6 + dx, .05, 0), m.RZ(-Math.PI / 2)));
      box('Source', carbon, -x - 5.45, -2.75, 0, 2.4, .38, 2.66, .16);
      box('Source', aluminum, -x - 5.48, -1.74, 0, .87, 1.76, 1.34, .11);
      box('Source', steel, -x - 5.48, -.94, 0, 1.23, .65, 1.64, .15);
      for (const [dx, r, w, mat] of [[0, .84, .14, steel], [.2, .84, .1, aluminum], [.45, .81, .13, titanium],
        [.7, .75, .11, carbon], [.88, .71, .1, aluminum], [1.07, .63, .085, amber], [1.21, .6, .08, steel]]) {
        guide(dx, g.torus(r, w, 48, 8), mat);
      }
      if (document.documentElement.dataset.desktop === 'studio') {
        // Fine construction remains below the water and outside its measured
        // extent. Source fittings use the same axial-hide rule as the guide.
        for (const side of [-1, 1]) {
          box('Base', ink, 0, -2.27, side * (z + .632), L - .45, .025, .016);
          box('Base', aluminum, 0, -1.93, side * (z + .57), L - .8, .037, .045, .016);
          for (const end of [-1, 1]) {
            const X = side * (x - .36), Z = end * (z - .36);
            piece('Base', g.torus(.32, .032, 24, 6), titanium, m.T(X, -2.91, Z));
            piece('Base', g.cylinder(.28, .28, .07, 24), carbon, m.T(X, -2.96, Z));
            // Captive screw heads and slots on the upper corner clamps.
            const a = side * x, b = end * (z + .53);
            piece('Base', g.cylinder(.095, .095, .035, 16), titanium, m.T(a, -1.75, b));
            box('Base', ink, a, -1.729, b, .11, .008, .025);
          }
          box('Source', ink, -x - 5.48, -1.68, side * .69, .57, 1.11, .025, .01);
          box('Source', titanium, -x - 5.48, -1.68, side * .71, .43, .97, .025, .01);
          for (let j = 0; j < 4; j++)
            box('Source', carbon, -x - 5.48, -1.98 + j * .2, side * .728, .29, .045, .018, .008);
          box('Source', titanium, -x - 5.45, -2.55, side * 1.08, 1.77, .04, .16, .015);
        }
        // Three tie rods frame the open source collar without crossing beam.
        for (let j = 0; j < 3; j++) {
          const a = (j * 120 + 30) * Math.PI / 180;
          piece('Source', g.cylinder(.035, .035, .85, 12), aluminum,
            m.chain(m.T(-x - 5.6, .05 + .91 * Math.cos(a), .91 * Math.sin(a)), m.RZ(Math.PI / 2)));
        }
      }
      for (const batch of groups.values()) mount(batch.name, g.merge(batch.parts), batch.mat);
    }
    const key = ({ L, Wd }) => L + '/' + Wd;
    return {
      key: () => key(dimensions()),
      sync(camera) {
        const d = dimensions(), value = key(d);
        if (value !== current) { rebuild(d); current = value; }
        const [X, Y, Z] = camera.eye;
        const underside = Y <= -1.65;
        const axial = Math.hypot(Y - .05, Z) < .23 * Math.abs(X);
        for (const a of objects) a.mesh.isVisible = !underside && !(a.source && axial);
      }
    };
  };
})();
