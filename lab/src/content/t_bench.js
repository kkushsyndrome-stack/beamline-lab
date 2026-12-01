/* Beamline Lab: a guided practical on the Monte Carlo bench with the trainee's own depth curve (src/panels.js).
 * The numeric answers are reproduced by tools/t_bench_tut.mjs from the bench itself: scene "pdd" (6 MV, point source 100 cm from the surface,
 * a 5 cm strip beam that scatters like a 10 x 10 cm2 field). The values are this program's, from its own transport; the 6 million histories of
 * a full run were used by tools/truth_pdd.out, the test uses fewer and a wider tolerance. */
(function () {
  'use strict';
  const BL = window.BL;

  BL.addTutorial({ id: 'benchowncurve', title: 'Your own depth curve against the Monte Carlo bench', area: 'beams', level: 2, minutes: 25,
    summary: 'Measure a 6 MV depth-dose curve on the bench with its uncertainty band, load a depth curve of your own (or the synthetic example), and read how the same analysis treats both.',
    modules: ['photonbeams'], needs: 'What percentage depth dose is, and how TPR20,10 specifies beam quality.',
    steps: [
      { h: 'Run the measurement', go: ['bench-pdd', 'Open the depth dose bench'],
        body: '<p>The bench holds a water phantom and a 6 MV point source 100 cm from its surface. The beam is a 5 cm strip, which scatters like a 10 × 10 cm² field. Press <b>Run</b> and let at least a million histories accumulate: the blue curve in <b>Dose along the beam</b> fills in and its shaded band, one standard uncertainty from the spread between batches of histories, narrows roughly as one over the square root of the count.</p><p>Read the dose at 10 cm from the tiles under the chart.</p>',
        ask: { q: 'What is the dose at 10 cm depth, as a percentage of the maximum?', ans: 66.3, tol: 2, unit: '%', why: '<p>About 66%, close to the typical 67% quoted for a 6 MV beam in a 10 × 10 cm² field. This is the value after 6 million histories (the bench’s full run); a shorter run scatters by a percent or so, which is what the band shows.</p>' } },
      { h: 'Beam quality from the same curve',
        body: '<p>Beam quality is specified by the ratio of the doses at 20 cm and 10 cm depth: TPR<sub>20,10</sub> ≈ 1.2661 × (D<sub>20</sub> ÷ D<sub>10</sub>) − 0.0595. Read the two doses from the tiles, take their ratio, and work out the quality index.</p>',
        ask: { q: 'What is TPR20,10 from the bench curve?', ans: 0.669, tol: 0.015, unit: '', why: '<p>The tiles give about 38.2% at 20 cm and 66.3% at 10 cm, a ratio of 0.576, so TPR<sub>20,10</sub> ≈ 1.2661 × 0.576 − 0.0595 = 0.669. The tile “Ratio 20 / 10 cm” gives the ratio directly.</p>' } },
      { h: 'Bring in a curve of your own',
        body: '<p>Under the tiles press <b>Compare with my own curve</b>. If you have a depth-dose table from a scanning system, load it: one column of depth (cm or mm) and one of dose or reading. If you do not, press <b>Load a sample</b>: the bench makes a synthetic curve from its own result, shifts it 1 mm and adds 0.8% noise, and says plainly that it is not a measurement.</p><p>Your curve is normalised to its own maximum, drawn dashed with markers on the Monte Carlo curve, and the panel under the chart shows the difference. A table gives each quantity for both curves, found by the same analysis. Nothing leaves your browser: use <b>Clear my data</b> when you have finished.</p>',
        ask: { q: 'Where on the curve is the difference between your curve and the Monte Carlo curve largest, and why there?', model: '<p>In the build-up region, in the first one or two centimetres. The dose rises steeply there (tens of per cent per centimetre), so a small shift in depth, such as a 1 mm error in the position of the water surface or the effective point of measurement of the chamber, changes the reading by several per cent. Beyond the maximum the curve is shallow and the same shift changes it by only half a per cent.</p>' } },
      { h: 'Decide what the difference means',
        body: '<p>Look at the root-mean-square difference and the table. A real measurement and a Monte Carlo curve are never identical: the bench has no Rayleigh scattering and its electron transport is approximate, and the measurement has a detector with a size, a surface that is not quite where you think it is, and noise of its own.</p>',
        ask: { q: 'Your curve agrees with the bench at 10 cm but is 3% higher at 20 cm. Name two things you would check on the measurement side before suspecting the beam.', model: '<p>Any two of: the source-to-surface distance (a shorter SSD raises the dose at depth through the inverse-square law and so raises D<sub>20</sub> ÷ D<sub>10</sub>); the field size, which changes the scatter reaching the axis; an over-responding detector such as an unshielded diode, which reads high at depth where low-energy scatter dominates; tank tilt or a water level that is off, which shifts the whole curve in depth; and whether the curve was normalised to its maximum or to the dose at 10 cm. Then compare the beam energy.</p>' } } ],
    wrap: '<p>You measured a depth-dose curve with its uncertainty, specified the beam quality from it, and put a curve of your own beside it: the same functions measure both, so a difference is a difference in the curves and not in the arithmetic. A real commissioning comparison would add the detector corrections (the Water tank page) and a tolerance from your protocol.</p>',
    refs: [['podgorsak', 'Chapter 6'], ['tg106', '']] });
})();
