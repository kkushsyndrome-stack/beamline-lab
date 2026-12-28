/* A calibrated reference cradle for the model volume. All dimensions are cm;
 * the ray-marched HU field, transfer function and slice remain in BL.gl. */
(function () {
  'use strict';
  const BL = window.BL;
  if (!BL.studio) return;
  BL.studio.ctVolume = function (view, dimensions) {
    const G = BL.gl, g = G.geo, m = G.m4, nodes = {};
    let previous = '';
    function geometry() {
      const { sfov, len } = dimensions(), key = sfov + '/' + len;
      if (key === previous) return;
      previous = key;
      const R = sfov / 2, Y = -R - .8, pieces = { cradle: [], rail: [], ticks: [], index: [] };
      const block = (group, x, y, z, w, h, d, r = .08) => pieces[group].push([g.roundBox(w, h, d, Math.min(r, w / 3, h / 3, d / 3), 3), m.T(x, y, z)]);
      block('cradle', 0, Y - .55, 0, sfov + 3, .8, len + 5, .3);
      for (const x of [-R - .8, R + .8]) {
        block('rail', x, Y, 0, .6, .25, len + 3);
        // 1 cm indexing, longer ticks at 5 cm. Zero is the scanned slice.
        for (let z = Math.ceil(-len / 2); z <= len / 2; z++)
          block(z === 0 ? 'index' : 'ticks', x, Y + .14, z, z % 5 ? .35 : .8, .025, .045, .005);
      }
      for (const z of [-len / 2 - 1.4, len / 2 + 1.4]) {
        block('rail', 0, Y - .08, z, sfov + 2.4, .3, .5);
        for (let x = Math.ceil(-R); x <= R; x++) block(x === 0 ? 'index' : 'ticks', x, Y + .08, z, .045, .025, x % 5 ? .22 : .42, .005);
      }
      for (const [name, p] of Object.entries(pieces)) {
        const mesh = g.merge(p);
        if (nodes[name]) nodes[name].setData(mesh);
        else nodes[name] = view.mesh(mesh, { color: name === 'cradle' ? '#253b45' : name === 'index' ? '--lamp' : '#91a9b2', cast: false });
      }
    }
    geometry();
    view.objectInfo('volume-reference', { name: 'Volume reference cradle', virtual: true, state: () => 'Reference marks every 1 cm; long marks every 5 cm. Amber zero is the scanned slice. The cradle is display geometry, outside the phantom model.' });
    const button = BL.studio.attach(view, 'ct-volume-studio', (B, scene, software) => {
      const A = BL.studio.appearance(B, scene, software), parts = BL.studio.hardware(view, nodes, { cradle: A.carbon, rail: A.aluminum, ticks: A.bone, index: A.jade }, A);
      return { key() { geometry(); return previous + '/' + parts.key(); }, sync(c) { geometry(); parts.sync(c); } };
    });
    button.refreshGeometry = geometry;
    return button;
  };
})();
