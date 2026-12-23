/* Beamline Lab: figures of the lessons on beams (src/mods/figures.js says how a figure is made). Every curve and every number is
   computed by the program's own beam models when the lesson opens. */
(function () {
  'use strict';
  const BL = window.BL, B = () => BL.beams, V = () => BL.beamview;
  if (!BL.figure) return;      // a test page without the plug-in files

  BL.figure({
    lesson: 'photonbeams', section: 'Depth dose: build-up, maximum and fall-off', after: 1, lab: 'tank-pdd6',
    caption: 'Per cent depth dose of two photon beams, 10 × 10 cm fields at an SSD of 100 cm. The higher energy peaks deeper and falls more slowly.',
    draw: F => {
      const c = id => V().pdd(B().get(id), 10, 100).filter(p => p[0] <= 30), a = c('x6'), b = c('x10'), p = F.peak(a), q = F.peak(b);
      return {
        chart: { x: { label: 'Depth', unit: 'cm', min: 0, max: 30 }, y: { label: 'Dose (% of maximum)', unit: '%', min: 0, max: 105 }, series: [{ name: '6 MV', pts: a }, { name: '10 MV', pts: b }],
          rings: [{ s: 0, x: 10, text: '6 MV at 10 cm', value: BL.fmt.fix(F.at(a, 10), 1) + '%' }] },
        words: '6 MV peaks at ' + F.n(p[0], 1, 'cm') + ' and is at ' + F.n(F.at(a, 10), 1, '%') + ' at 10 cm and ' + F.n(F.at(a, 20), 1, '%') + ' at 20 cm. 10 MV peaks at ' + F.n(q[0], 1, 'cm') + ' and is at ' + F.n(F.at(b, 10), 1, '%') + ' at 10 cm and ' + F.n(F.at(b, 20), 1, '%') + ' at 20 cm.',
      };
    },
  });
})();
