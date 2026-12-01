/* Beamline Lab tutorials, wave 2: three guided practicals on the rebuilt geometry viewer (#geom).
   Every numeric answer was worked out through the viewer's own pure functions (BL.geom) and is checked again by tools/t_w2geom.mjs.
   The Farmer-type chamber and the linac head in the viewer are schematic teaching objects: nothing here is a manufacturer's design. */
(function () {
  'use strict';
  const BL = window.BL;
  const A = BL.addTutorial;

  A({ id: 'w2geolayers', title: 'Peeling a chamber: layers, parts and the cavity volume', area: 'dosimetry', level: 1, minutes: 20,
    summary: 'Use the Layers view of a Farmer-type chamber to see how its parts nest from the outside in, count what is left after each peel, and read the volume of the air cavity that the chamber actually measures.',
    modules: ['ionchambers', 'detectors'], needs: 'What a thimble chamber is for: a small air cavity, a wall that acts as a build-up layer, and a central electrode.',
    steps: [
      { h: 'Open the chamber and switch to Layers', go: ['geom-farmer', 'Open the Farmer-type chamber'],
        body: `<p>In the toolbar above the picture choose <b>Layers</b>. The <b>Parts, outside in</b> panel lists every part under its layer number: layer 0 is the outermost. Drag the <b>Peel</b> slider in the controls, or use the <b>Peel</b> and <b>Restore</b> buttons in the toolbar, and watch the parts disappear from the outside in. The <b>Explode</b> button pulls the parts apart along the chamber axis.</p>`,
        ask: { q: 'With nothing peeled, how many parts does the chamber have (see the tile "Parts shown")?', ans: 9, tol: 0.1, unit: 'parts', why: '<p>Nine: the cap, the sleeve, the cable, the wall, the stem, the insulator, the guard, the air cavity and the central electrode.</p>' } },
      { h: 'Peel one layer at a time',
        body: `<p>Set the peel to 1 and read the tile, then to 2. A peel of <i>n</i> removes every part whose layer number is below <i>n</i>, in all four views, so the X-ray view and the slice change too.</p>`,
        ask: [{ q: 'How many parts remain after a peel of 1?', ans: 6, tol: 0.1, unit: 'parts', why: '<p>The cap, the sleeve and the cable are all in layer 0, so three parts go and six remain.</p>' },
          { q: 'How many parts remain after a peel of 2?', ans: 4, tol: 0.1, unit: 'parts', why: '<p>Layer 1 holds the wall and the stem, so two more go, leaving the insulator, the guard, the cavity and the electrode.</p>' }] },
      { h: 'The volume that is measured',
        body: `<p>Click the air cavity in the list. The <b>Selected part</b> panel gives its volume as drawn. A chamber is calibrated for the dose in that air, so its size sets how much charge a given dose produces.</p>`,
        ask: { q: 'What is the volume of the air cavity as drawn, in cm³?', ans: 0.626, tol: 0.03, unit: 'cm³', why: '<p>About 0.63 cm³, typical of a Farmer-class chamber. The page finds it by sampling, so a reading within a few hundredths is right.</p>' } },
      { h: 'Think', body: `<p>Peeling shows which parts sit outside which. Think about the order in which radiation meets them.</p>`,
        ask: { q: 'Which parts of the chamber does a photon beam meet before it reaches the air cavity, and why does the order matter for the reading?', model: '<p>The beam meets the cap (when it is fitted) or the waterproof sleeve, then the graphite wall, before the air. The wall is the build-up layer: the electrons that ionise the air are mostly set in motion in the wall, so its thickness and material decide whether the cavity sees electronic equilibrium. A thick or high-Z layer outside it adds attenuation and changes the spectrum of electrons reaching the air.</p>' } }],
    wrap: '<p>Take-away: the layer number is the order of construction from the outside, and the part list is a model of the chamber, not a drawing for manufacture. The cavity volume is what the dose is measured in.</p>',
    refs: [['podgorsak', 'Chapter 3']] });

  A({ id: 'w2geoxray', title: 'Half-value layers of the chamber parts at three energies', area: 'dosimetry', level: 2, minutes: 25,
    summary: 'Select parts of a Farmer-type chamber in the X-ray view and read the attenuation coefficient and the half-value layer at 30 keV, 100 keV and 6 MeV; see why the window must be re-fitted when the energy changes.',
    modules: ['ionchambers', 'detectors'], needs: 'The attenuation coefficient and the half-value layer, HVL = ln 2 / μ.',
    steps: [
      { h: 'Set up the X-ray view', go: ['geom-farmer', 'Open the Farmer-type chamber'],
        body: `<p>Choose <b>X-ray</b> in the toolbar. Use the energy buttons or type an energy in the controls. Click the aluminium <b>Central electrode</b> in the parts list. The <b>Selected part</b> panel gives its μ and its half-value layer at the current energy.</p><p>Start at <b>30 keV</b>.</p>`,
        ask: [{ q: 'What is μ of the electrode at 30 keV, in cm⁻¹?', ans: 3.04, tol: 0.1, unit: 'cm⁻¹', why: '<p>3.04 cm⁻¹ for aluminium of density 2.70 g/cm³.</p>' },
          { q: 'What is its half-value layer at 30 keV, in mm?', ans: 2.28, tol: 0.1, unit: 'mm', why: '<p>0.693 / 3.04 = 0.228 cm, or 2.28 mm: a 1 mm electrode removes about a quarter of the beam.</p>' }] },
      { h: 'Raise the energy',
        body: `<p>Set <b>6 MeV</b> and read the electrode again. Then click the graphite <b>Wall</b> and read its half-value layer at 100 keV.</p>`,
        ask: [{ q: 'What is the half-value layer of the electrode at 6 MeV, in cm?', ans: 9.67, tol: 0.3, unit: 'cm', why: '<p>0.693 / 0.0717 = 9.7 cm. The coefficient fell by a factor of 42.</p>' },
          { q: 'What is the half-value layer of the graphite wall at 100 keV, in cm?', ans: 2.69, tol: 0.1, unit: 'cm', why: '<p>0.693 / 0.2574 = 2.69 cm.</p>' }] },
      { h: 'The window',
        body: `<p>With <b>Auto window</b> on, the grey range is stretched to the 1st to 99th percentile of transmission each time the picture is drawn. Switch it off, set the window to 1.0 at 6 MeV and look at the picture: nearly everything is white.</p>`,
        ask: { q: 'Why does the picture lose contrast at 6 MeV with a full window, and what does the auto window change?', model: '<p>At 6 MeV the transmission through the whole chamber is close to 1 everywhere, so the differences between rays are a few per cent and a full 0 to 1 grey scale shows them as almost the same grey. The auto window narrows the range of transmission that is mapped to black and white, so the same few per cent are stretched across the grey scale. It changes the display only: the transmission itself, and the μt in the ray table, are unchanged.</p>' } }],
    wrap: '<p>Take-away: the half-value layer of a part rises steeply with energy, and the same object can look opaque or transparent depending on the photon energy and on the window.</p>',
    refs: [['podgorsak', 'Chapter 1']] });

  A({ id: 'w2geoslice', title: 'Measuring a chamber in a slice', area: 'dosimetry', level: 2, minutes: 20,
    summary: 'Cut the Farmer-type chamber across its axis in the Slice view, measure the cavity and the outer diameter with the measuring tool and the ruler, and compare the numbers with the published class of chamber.',
    modules: ['ionchambers', 'detectors'], needs: 'The construction of a thimble chamber from the Layers practical.',
    steps: [
      { h: 'Cut across the chamber', go: ['geom-farmer', 'Open the Farmer-type chamber'],
        body: `<p>Choose <b>Slice</b>. In the toolbar choose the <b>x</b> axis, then move the <b>Position of the plane</b> in the controls until the readout under it says about x = 1.2 cm, which is inside the thimble. The picture is a circular cross-section with the parts as rings. Choose <b>Measure</b> in the toolbar and click a part: the picture draws its width across and up through the point you clicked, and the slice panel reads them. For the next question choose <b>Ruler</b> instead and drag from one inner edge of the wall to the other.</p>`,
        ask: { q: 'Using the ruler across the whole air cavity and electrode (the inner diameter of the wall), what is the diameter in mm?', ans: 6.1, tol: 0.3, unit: 'mm', why: '<p>6.1 mm: 2.55 mm of air, the 1.0 mm electrode, and 2.55 mm of air. This is the inner diameter of a Farmer-class thimble (typical of a Farmer-class thimble).</p>' } },
      { h: 'The whole chamber',
        body: `<p>Now rule from one outer edge of the cap to the other. The overall dimensions of the cut are also written on the picture.</p>`,
        ask: [{ q: 'What is the thickness of the graphite wall in mm?', ans: 0.4, tol: 0.05, unit: 'mm', why: '<p>0.4 mm, as modelled.</p>' },
          { q: 'What is the outer diameter of the chamber with its build-up cap fitted, in mm?', ans: 16.1, tol: 0.4, unit: 'mm', why: '<p>3.6 + 1.0 + 0.4 + 6.1 + 0.4 + 1.0 + 3.6 = 16.1 mm across the middle of the thimble.</p>' }] },
      { h: 'Think', body: `<p>You measured this chamber in a computer model with ideal rings.</p>`,
        ask: { q: 'Name two things that a real chamber has that this slice leaves out, and say what each would change in a measurement.', model: '<p>Examples: the air gap between the central electrode and the guard and the stem, which adds a small volume that does not respond like the cavity; the thin conductive coating on the inside of the wall, which changes the wall material the electrons start in; manufacturing tolerances in the electrode position, which change the collecting volume and the field. Each moves the calibration coefficient by a small amount, which is why a chamber is calibrated as a whole, not from its drawing.</p>' } }],
    wrap: '<p>Take-away: dimensions that matter for dosimetry are small, 0.4 mm of wall or 6 mm of cavity, and a slice with a ruler is the quickest way to read them from a model.</p>',
    refs: [['podgorsak', 'Chapter 3']] });
})();
