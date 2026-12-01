/* Beamline Lab tutorials, wave 2: three practicals on the MR-linac lab (#mrl). The numeric answers come from the lab's own
   functions (BL.mrl) and are reproduced in tools/t_w2mrl.mjs. Presets used: mrl-gyro, mrl-ere, mrl-opposed, mrl-distortion. */
(function () {
  'use strict';
  const BL = window.BL;
  BL.addTutorial({ id: 'w2mrlorbit', title: 'How a magnetic field bends an electron', area: 'particles', level: 1, minutes: 20,
    summary: 'Use the electron-in-a-field page to find the radius of the circle of a 1 MeV electron at 1.5 T and at 0.35 T, and see why the bending matters in air and lung but hardly in water.',
    modules: ['mrlinac'], needs: 'Kinetic energy, momentum and the Lorentz force.',
    steps: [
      { h: 'Set the electron and the field', body: '<p>Open the page and set a kinetic energy of 1 MeV, a field of 1.5 T and water as the medium. The tiles above the charts give the momentum, the radius and the number of turns before the electron stops. The dashed circle on the picture is the path it would follow in vacuum.</p>',
        go: ['mrl-gyro', 'Open the electron-in-a-field page'],
        ask: { q: 'What is the radius of the circle, in mm, for a 1 MeV electron at 1.5 T?', ans: 3.16, tol: 0.03, unit: 'mm', why: 'pc = 1.422 MeV, so r = pc / (0.2998 B) = 1.422 / (0.2998 × 1.5) = 3.16 mm (the formula uses p in GeV/c and gives r in metres).' } },
      { h: 'Change the field', body: '<p>Click 0.35 T. The radius scales as 1/B, so the circle widens in proportion. Read the radius from the tile.</p>',
        ask: { q: 'What is the radius at 0.35 T, in mm?', ans: 13.55, tol: 0.1, unit: 'mm', why: '3.162 mm × 1.5 / 0.35 = 13.55 mm.' } },
      { h: 'Why water is different from air', body: '<p>Set the field back to 1.5 T and compare the media. In water the electron is stopped within a few millimetres; in air it can travel metres.</p>',
        ask: [{ q: 'How many turns does a 1 MeV electron make in air at 1.5 T before it stops? (Use the tile.)', ans: 364, tol: 8, unit: 'turns', why: 'The path in air is about 406 cm and the circle is 3.16 mm in radius, so it winds many hundreds of times (364 turns with the energy loss included).' },
          { q: 'What is the range of the 1 MeV electron in water, in cm?', ans: 0.435, tol: 0.02, unit: 'cm', why: 'The continuous-slowing-down range of this engine is 0.435 cm, a little more than the 3.16 mm radius: the electron turns through about 2.4 radians, well under one full circle, so the field bends it but never loops it.' }] },
      { h: 'Think', body: '<p>Look at the table of five field strengths.</p>',
        ask: { q: 'A colleague says the field must matter most where the tissue is densest. Explain why the opposite is true for the electron return effect.', model: '<p>The effect needs the electron to complete a good part of a turn before it stops. That happens only where its range is comparable to or longer than the radius of the circle: in air, and in lung. In water the range is about the size of the circle, so the dose barely changes inside tissue, and the effect appears only at the boundary with a low-density region, where electrons leaving the tissue are turned back.</p>' } } ],
    wrap: '<p>Take-away: r = p / (eB) falls as the field rises and rises with energy, while the range of the electron is set by the density of the medium. The field matters where range exceeds radius. The page uses the engine’s own stopping powers; the path drawn has no scattering.</p>',
    refs: [['raaijmakers2005', 'the return effect at air-tissue boundaries'], ['depooter2021', 'the review of reference dosimetry in a magnetic field']] });

  BL.addTutorial({ id: 'w2mrlere', title: 'The electron return effect: run it and read it', area: 'particles', level: 2, minutes: 30,
    summary: 'Run the Monte Carlo of a water slab, an air gap and more water, at several field strengths, and read the dose at the exit and re-entry faces with their uncertainty.',
    modules: ['mrlinac'], needs: 'The electron-in-a-field page.',
    steps: [
      { h: 'The size of the effect against the size of the circle', body: '<p>Open the page, check that “Against field strength” is chosen, and press <b>Run the Monte Carlo</b> with the standard number of histories. It takes a minute or two. Meanwhile work out how far an electron can turn: a 2 MeV electron has a circle of 5.47 mm at 1.5 T.</p>',
        go: ['mrl-ere', 'Open the return-effect page'],
        ask: { q: 'What is the radius of the circle, in mm, of a 2 MeV electron at 1.5 T?', ans: 5.47, tol: 0.05, unit: 'mm', why: 'pc for 2 MeV is 2.40 MeV, so r = 2.40 / (0.2998 × 1.5) = 5.47 mm. A gap thinner than about this leaves too little room for the electrons to turn round.' } },
      { h: 'Read the chart', body: '<p>When the runs finish, read the table and the chart. The shaded band on each curve is one standard error. The exit face rises steeply between 0 and 0.35 T and the re-entry face falls.</p>',
        ask: { q: 'At the largest field you ran, does the dose at the exit face go up or down compared with 0 T, and is the change larger than the band? Say what you read and why.', model: '<p>It goes up, by tens of percent, and the change is many times the width of the band, so it is not noise. Electrons leaving the slab into the gap are turned back and re-enter the surface within a few millimetres. At the re-entry face the opposite happens: electrons that would have arrived from the gap side are missing, so the dose falls.</p>' } },
      { h: 'Opposed beams', body: '<p>Switch to “Opposed beams” and run again.</p>',
        go: ['mrl-opposed', 'Open the opposed-beams experiment'],
        ask: { q: 'Why is the net change at a face smaller with two opposed beams?', model: '<p>Each face is an exit face for one beam and a re-entry face for the other. Each gains for one half of the dose and loses for the other half, so the changes largely cancel. The cancellation is incomplete when the beams are unequal or the surface is oblique.</p>' } } ],
    wrap: '<p>Take-away: the return effect is a boundary effect, large for one beam and small for a balanced pair. The slice geometry here is not a patient, so compare the pattern, not the size, with the published values listed on the page.</p>',
    refs: [['raaijmakers2005', 'dose increase at tissue-air interfaces'], ['xia2020', 'the effect on skin dose in head and neck plans']] });

  BL.addTutorial({ id: 'w2mrldist', title: 'MR distortion: field error and gradient strength', area: 'particles', level: 1, minutes: 15,
    summary: 'Turn a field error in parts per million into a displacement in millimetres, and see how the readout gradient sets the sensitivity.',
    modules: ['mrlinac'], needs: 'The MR side of the lab.',
    steps: [
      { h: 'From ppm to microtesla', body: '<p>A field error of 3.5 ppm (the typical size of the fat-water shift) at 1.5 T is 3.5 ppm × 1.5 T.</p>',
        go: ['mrl-distortion', 'Open the distortion page'],
        ask: { q: 'What is 3.5 ppm of 1.5 T, in µT?', ans: 5.25, tol: 0.02, unit: 'µT', why: '1 ppm of 1.5 T is 1.5 µT, so 3.5 ppm is 5.25 µT.' } },
      { h: 'From microtesla to millimetres', body: '<p>Enter that field error and a readout gradient of 5 mT/m. The displacement is ΔB / G.</p>',
        ask: { q: 'What displacement, in mm, does 5.25 µT give at 5 mT/m?', ans: 1.05, tol: 0.01, unit: 'mm', why: '5.25 µT ÷ 5 mT/m = 1.05 mm.' } },
      { h: 'A stronger gradient', body: '<p>Change the gradient to 10 mT/m.</p>',
        ask: { q: 'What is the displacement now, in mm?', ans: 0.525, tol: 0.005, unit: 'mm', why: 'The sensitivity is halved: 5.25 ÷ 10 = 0.525 mm. This is why images used for geometry have strong readout gradients.' } } ],
    wrap: '<p>Take-away: displacement = ΔB / G, so a stronger gradient shrinks the error in proportion. The numbers are typical orders of magnitude, not those of any machine.</p>',
    refs: [['roberts2021', 'the geometric-fidelity tests and their tolerances']] });
})();
