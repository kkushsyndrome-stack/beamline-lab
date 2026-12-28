/* Calibrated support for the planning slice, in the calculation's cm frame.
 * It is display geometry only: no support attenuation or couch dose is modelled. */
(function () {
  'use strict';
  const BL = window.BL;
  if (!BL.studio) return;
  BL.studio.planning = function (view, grid, len) {
    const G = BL.gl, g = G.geo, m = G.m4, nodes = {};
    let previous = '';
    function geometry() {
      const q = grid(), w = q.nx * q.h, h = q.ny * q.h, key = w + '/' + h;
      if (key === previous) return;
      previous = key;
      const Y = -h / 2 - 1, pieces = { support: [], rails: [], scale: [], zero: [] };
      const block = (group, x, y, z, a, b, c, r = .08) => pieces[group].push([g.roundBox(a, b, c, Math.min(r, a / 3, b / 3, c / 3), 3), m.T(x, y, z)]);
      block('support', 0, Y - .4, 0, w + 3, .65, len + 5, .25);
      for (const x of [-w / 2 - 1, w / 2 + 1]) {
        block('rails', x, Y, 0, .6, .25, len + 4);
        for (let z = -len / 2; z <= len / 2; z++) block(z ? 'scale' : 'zero', x, Y + .14, z, z % 5 ? .25 : .5, .025, .045, .005);
      }
      for (const z of [-len / 2 - 1.6, len / 2 + 1.6]) {
        block('rails', 0, Y - .1, z, w + 2, .25, .5);
        for (let x = Math.ceil(-w / 2); x <= w / 2; x++) block(x ? 'scale' : 'zero', x, Y + .05, z, .045, .025, x % 5 ? .22 : .44, .005);
      }
      for (const [name, p] of Object.entries(pieces)) {
        const mesh = g.merge(p);
        if (nodes[name]) nodes[name].setData(mesh);
        else nodes[name] = view.mesh(mesh, { color: name === 'support' ? '#253b45' : '#9eb7c1', cast: false });
      }
    }
    geometry();
    view.objectInfo('planning-reference', { name: 'Planning reference support', virtual: true, state: () => 'Reference marks every 1 cm, longer marks every 5 cm. The displayed slice repeats over ' + len + ' cm. This support is display geometry and contributes no attenuation or calculated dose.' });
    const button = BL.studio.attach(view, 'tps-3d-studio', (B, scene, software) => {
      const A = BL.studio.appearance(B, scene, software), parts = BL.studio.hardware(view, nodes, { support: A.carbon, rails: A.aluminum, scale: A.bone, zero: A.jade }, A);
      return { key() { geometry(); return previous + '/' + parts.key(); }, sync(c) { geometry(); parts.sync(c); } };
    });
    button.refreshGeometry = geometry;
    return button;
  };
})();
