/* The MR reference is dimensionless, exactly like the Bloch vectors. It is a
 * unit-magnetisation reference, not a scanner coil or a receiver model. */
(function () {
  'use strict';
  const BL = window.BL;
  if (!BL.studio) return;
  BL.studio.spins = function (view, live) {
    const G = BL.gl, g = G.geo, m = G.m4, nodes = { head: live.head, b1head: live.b1head };
    const meridians = [], ticks = [], base = [];
    // Three true unit circles give the exact equilibrium envelope.
    for (const transform of [m.id(), m.RX(Math.PI / 2), m.RZ(Math.PI / 2)])
      meridians.push([g.torus(1, .006, 128, 6), transform]);
    for (let axis = 0; axis < 3; axis++) for (let i = -10; i <= 10; i++) {
      if (!i) continue;
      const p = [0, 0, 0]; p[axis] = i / 10;
      const d = [.007, .007, .007]; d[(axis + 1) % 3] = i % 5 ? .035 : .065;
      ticks.push([g.box(...d), m.T(...p)]);
    }
    base.push([g.cylinder(1.29, 1.31, .07, 96), m.T(0, -1.36, 0)]);
    base.push([g.cylinder(.24, .3, .12, 48), m.T(0, -1.27, 0)]);
    nodes.reference = view.mesh(g.merge(meridians), { color: '#708c99', cast: false, pick: { id: 'frame', name: 'Axes and unit reference', weak: true } });
    nodes.ticks = view.mesh(g.merge(ticks), { color: '#b9d4db', cast: false, pick: { id: 'frame', name: 'Axes and unit reference', weak: true } });
    nodes.base = view.mesh(g.merge(base), { color: '#344c58', cast: false });
    const empty = g.tube([[0, 0, 0], [0, .00001, 0]], .001, 6);
    nodes.fanRods = view.mesh(empty, { color: '--ss1', cast: false, pick: { id: 'fan', name: 'Isochromat fan' } });
    nodes.netRod = view.mesh(empty, { color: '--screen-ink', cast: false, pick: { id: 'net', name: 'Net magnetisation' } });
    const toView = p => [p[0], p[2], -p[1]];
    live.studioVectors = D => {
      const pieces = D.iso.filter(p => Math.hypot(...p) > .002).map(p => [g.tube([[0, 0, 0], toView(p)], .0035, 6), m.id()]);
      nodes.fanRods.setData(pieces.length ? g.merge(pieces) : empty);
      nodes.fanRods.show(pieces.length > 0);
      const L = Math.hypot(...D.net), tip = toView(D.net), f = L ? Math.max(0, L - Math.min(.17, L) * .6) / L : 0;
      nodes.netRod.setData(L > .02 ? g.tube([[0, 0, 0], tip.map(x => x * f)], .012, 10) : empty);
      nodes.netRod.show(L > .02);
    };
    return BL.studio.attach(view, 'mrphys-spins-studio', (B, scene, software) => {
      const A = BL.studio.appearance(B, scene, software);
      // Reuse the live, picked arrow heads and their exact Bloch transforms.
      const hex = token => '#' + G.srgb(token).map(x => Math.round(255 * x).toString(16).padStart(2, '0')).join('');
      const fan = A.enamel('Isochromat legend', hex('--ss1'), .05, .4),
        net = A.enamel('Net magnetisation legend', hex('--screen-ink'), .05, .35),
        b1 = A.enamel('RF field legend', hex('--ss2'), .05, .4);
      const parts = BL.studio.hardware(view, nodes, { reference: A.titanium, ticks: A.bone, base: A.carbon, head: net, b1head: b1, fanRods: fan, netRod: net }, A, { noShadow: Object.keys(nodes) });
      return {
        key() { return [parts.key(), BL.css('--ss1'), BL.css('--screen-ink'), BL.css('--ss2')].join('/'); },
        sync(c) {
          fan.albedoColor = A.color(hex('--ss1')); net.albedoColor = A.color(hex('--screen-ink')); b1.albedoColor = A.color(hex('--ss2'));
          parts.sync(c);
        }
      };
    });
  };
})();
