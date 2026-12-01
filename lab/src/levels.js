/* Beamline levels: the bench, what things cost, the challenges, and how a design is scored.
 * Shared by the game (browser) and the calibration and test scripts (Node). Uses BeamEngine. */
(function (root) {
  'use strict';
  const B = root.BeamEngine;
  const NX = 160, NY = 100, H = 0.25;                // a 40 cm by 25 cm bench in 2.5 mm cells
  const ID = {};
  B.MATS.forEach(m => { ID[m.key] = m.index; });
  const KEYS = B.MATS.map(m => m.key);

  // Cost per cell. A magnet costs 4 B^2 per cell (B in tesla), like the energy stored in its field.
  const COST = { vacuum: 0, air: 0, water: 1, plastic: 1, graphite: 2, concrete: 1, aluminium: 2, iron: 3, copper: 4,
    lead: 6, tungsten: 12, detector: 0, crystal: 20, collector: 0 };
  const magnetCost = b => 4 * b * b;
  const FIELDS = [0.5, 1, 1.5, 2];

  const CHAPTERS = [
    { title: 'Electrons', blurb: 'Light and charged. They stop at a definite depth.' },
    { title: 'Photons', blurb: 'No charge and no range. They only thin out.' },
    { title: 'X-ray beams', blurb: 'Turn an electron beam into a beam you can use.' },
    { title: 'Magnets', blurb: 'Anything with charge can be steered.' },
    { title: 'Protons', blurb: 'Heavy and straight, with most of the energy at the very end.' },
    { title: 'Detectors and antimatter', blurb: 'Catch everything, then make something new.' },
  ];

  /* A level:
   *   beams    what is fired (see the engine's run); x 0.3 is the left edge of the bench
   *   fill     what the bench is filled with before anything is placed (air by default)
   *   scene    fixed things: ['mat', key, x0, x1, y0, y1] or ['field', tesla, x0, x1, y0, y1], in cm
   *   regions  what is scored. kind: detector (plastic scintillator), collector (ideal counter), box (scores
   *            whatever is inside the rectangle), material (every cell of one material), built (everything
   *            the player placed)
   *   zones    where the player may build
   *   allowed  materials on offer; magnets: field strengths on offer
   *   goals    conditions on measurements (see measure); info: true shows a reading without requiring it
   *   n        particles per round of a test; stars: cost limits for one, two and three stars
   *   solution one design that passes, as scene-style operations
   */
  const LEVELS = [
    // ------------------------------------------------------------------ 1. Electrons
    { id: 'stop', ch: 0, title: 'Stop the electrons',
      brief: 'A 4 MeV electron beam crosses the bench and hits the detector. Put something in the way.',
      hint: 'Electrons have a range, so thickness decides it. A shield only needs to be as tall as the beam is wide when it arrives.',
      learn: 'Electrons lose energy steadily and stop at a definite depth: about half a centimetre of water for each MeV. Beyond that depth only a faint glow of X-rays gets through.',
      beams: [{ q: -1, E: 4, x: 0.3, y: 12.5, width: 2 }],
      regions: [{ id: 'det', kind: 'detector', rect: [28, 30, 10.5, 14.5], label: 'detector' }],
      zones: [[8, 18, 2, 23]], allowed: ['plastic', 'concrete', 'aluminium', 'iron', 'lead'],
      goals: [{ text: 'The detector reads 1% of the open beam or less', m: { k: 'dose', r: 'det' }, max: 0.01 }],
      n: 20000, stars: [150, 80, 40],
      solution: [['mat', 'plastic', 12, 14, 11, 14]] },

    { id: 'sort', ch: 0, title: 'Sort by energy',
      brief: 'Two kinds of electron share this beam: slow ones at 4 MeV and fast ones at 12 MeV. Stop the slow ones and let the fast ones reach the collector.',
      hint: 'Range grows with energy, so a slab just thicker than the slow electrons\' range stops them and only slows the fast ones. Light materials scatter the survivors less, and a slab near the collector gives them less room to miss it.',
      learn: 'An absorber is an energy filter: everything below the energy whose range equals its thickness is removed. The fast electrons paid about 2 MeV for each centimetre of plastic they crossed.',
      beams: [{ q: -1, lines: [[4, 1], [12, 1]], x: 0.3, y: 12.5, width: 2 }],
      regions: [{ id: 'col', kind: 'collector', rect: [30, 31, 8.5, 16.5], label: 'collector' }],
      zones: [[8, 27, 2, 23]], allowed: ['plastic', 'graphite', 'aluminium', 'iron', 'lead'],
      goals: [
        { text: 'Slow electrons: 2% of their energy or less arrives as electrons', m: { k: 'frac', r: 'col', q: 'electron', tag: 0, of: 'tag' }, max: 0.02 },
        { text: 'Fast electrons: at least 55% of their energy arrives', m: { k: 'frac', r: 'col', tag: 1, of: 'tag' }, min: 0.55 }],
      n: 20000, stars: [300, 220, 180],
      solution: [['mat', 'plastic', 24.5, 26.75, 9.5, 15.5]] },

    { id: 'spread', ch: 0, title: 'Spread the beam',
      brief: 'A pencil beam of 10 MeV electrons hits only the middle collector. Spread it out so that the two outer collectors get nearly as much.',
      hint: 'Every material scatters electrons, and heavier elements scatter more for the energy they take. A thin foil far from the collectors has the most room to work.',
      learn: 'Electrons are light, so nuclei deflect them easily. Many small deflections add up to a bell-shaped spread whose width grows with the square root of the thickness. Electron beams for treatment are widened this way, with a scattering foil.',
      beams: [{ q: -1, E: 10, x: 0.3, y: 12.5, width: 0.5 }],
      regions: [{ id: 'mid', kind: 'collector', rect: [36, 37, 11, 14], label: 'middle' },
        { id: 'up', kind: 'collector', rect: [36, 37, 5, 8], label: 'outer' },
        { id: 'down', kind: 'collector', rect: [36, 37, 17, 20], label: 'outer' }],
      zones: [[6, 20, 2, 23]], allowed: ['plastic', 'graphite', 'aluminium', 'iron', 'copper', 'lead'],
      goals: [
        { text: 'Upper collector gets at least 60% of what the middle one gets', m: { k: 'ratio', a: { k: 'frac', r: 'up' }, b: { k: 'frac', r: 'mid' } }, min: 0.6 },
        { text: 'Lower collector gets at least 60% of what the middle one gets', m: { k: 'ratio', a: { k: 'frac', r: 'down' }, b: { k: 'frac', r: 'mid' } }, min: 0.6 },
        { text: 'Together the three collect at least 20% of the beam energy', m: { k: 'frac', rs: ['mid', 'up', 'down'] }, min: 0.2 }],
      n: 20000, stars: [60, 24, 12],
      solution: [['mat', 'aluminium', 6, 6.5, 12, 13]] },

    { id: 'brems', ch: 0, title: 'Bremsstrahlung trap',
      brief: 'Electrons at 12 MeV. Stopping them is easy. The X-rays they give off while stopping are the problem.',
      hint: 'Electrons radiate far more in heavy elements. Choose what stops the beam and what catches the X-rays as two separate jobs.',
      learn: 'An electron braking near a nucleus radiates, and the effect grows with the square of the nuclear charge. Stopping the beam in something light makes few X-rays; a heavy layer behind it then absorbs what was made.',
      beams: [{ q: -1, E: 12, x: 0.3, y: 12.5, width: 2 }],
      regions: [{ id: 'det', kind: 'detector', rect: [32, 34, 10.5, 14.5], label: 'detector' }],
      zones: [[8, 24, 2, 23]], allowed: ['plastic', 'concrete', 'aluminium', 'iron', 'lead'],
      goals: [{ text: 'The detector reads 0.1% of the open beam or less', m: { k: 'dose', r: 'det' }, max: 0.001 }],
      n: 30000, stars: [2400, 1500, 1150],
      solution: [['mat', 'plastic', 8, 14.5, 10, 15], ['mat', 'lead', 14.5, 16.5, 10, 15]] },

    // ------------------------------------------------------------------ 2. Photons
    { id: 'gamma', ch: 1, title: 'Gamma wall',
      brief: 'Photons at 1.25 MeV, the energy of a cobalt-60 source. They do not stop at a depth; they thin out.',
      hint: 'Dense, heavy elements thin photons fastest. Photons that scatter can pass around a shield that is too small.',
      learn: 'Each centimetre of shield removes the same fraction of the photons that reach it, so the beam falls off exponentially and never reaches zero. What matters is how many electrons stand in the way: mass per square centimetre.',
      beams: [{ q: 0, E: 1.25, x: 0.3, y: 12.5, width: 4 }],
      regions: [{ id: 'det', kind: 'detector', rect: [32, 34, 10.5, 14.5], label: 'detector' }],
      zones: [[8, 24, 2, 23]], allowed: ['plastic', 'concrete', 'aluminium', 'iron', 'lead'],
      goals: [{ text: 'The detector reads 5% of the open beam or less', m: { k: 'dose', r: 'det' }, max: 0.05 }],
      n: 60000, stars: [4000, 2800, 2200],
      solution: [['mat', 'iron', 10, 19, 10, 15]] },

    { id: 'half', ch: 1, title: 'Half-value layer',
      brief: 'Do not stop this beam. Cut it in half: the detector should read between 46% and 54% of the open beam.',
      hint: 'Thickness sets the fraction that gets through. Thin cells of a light material give finer steps than thin cells of a heavy one.',
      learn: 'The thickness that halves a photon beam is its half-value layer. Two of them leave a quarter, three an eighth. For 662 keV photons it is about 6 mm of lead or 4 cm of concrete.',
      beams: [{ q: 0, E: 0.662, x: 0.3, y: 12.5, width: 1 }],
      regions: [{ id: 'det', kind: 'detector', rect: [32, 34, 11.5, 13.5], label: 'detector' }],
      zones: [[8, 24, 2, 23]], allowed: ['plastic', 'concrete', 'aluminium', 'iron', 'lead'],
      goals: [{ text: 'The detector reads between 46% and 54% of the open beam', m: { k: 'dose', r: 'det' }, min: 0.46, max: 0.54 }],
      n: 80000, stars: [260, 130, 80],
      solution: [['mat', 'concrete', 10, 14, 11.5, 13.5]] },

    { id: 'filter', ch: 1, title: 'Harden the beam',
      brief: 'This beam mixes soft photons at 80 keV with hard ones at 1 MeV. Remove the soft ones and keep the hard ones.',
      hint: 'At low energy, heavy elements absorb photons outright, and the effect climbs steeply with atomic number. At 1 MeV all materials are much alike, gram for gram.',
      learn: 'Below about 100 keV the photoelectric effect dominates, and it scales roughly with the fourth power of atomic number. A thin heavy foil is nearly black to soft X-rays and nearly clear to hard ones. Filters like this clean up every medical X-ray beam.',
      beams: [{ q: 0, lines: [[0.08, 1], [1, 1]], x: 0.3, y: 12.5, width: 2 }],
      regions: [{ id: 'det', kind: 'detector', rect: [32, 34, 10.5, 14.5], label: 'detector' }],
      zones: [[8, 24, 2, 23]], allowed: ['plastic', 'concrete', 'aluminium', 'iron', 'copper', 'lead'],
      goals: [
        { text: 'Soft photons: 5% of their open-beam reading or less', m: { k: 'dose', r: 'det', tag: 0 }, max: 0.05 },
        { text: 'Hard photons: at least 70% of their open-beam reading', m: { k: 'dose', r: 'det', tag: 1 }, min: 0.7 }],
      n: 80000, stars: [200, 100, 60],
      solution: [['mat', 'lead', 12, 12.25, 10.5, 14.5]] },

    { id: 'corner', ch: 1, title: 'Scatter',
      brief: 'The beam passes through a water tank and misses the detector completely. The detector still reads something. Shield it.',
      hint: 'What reaches the detector has bounced off the water, and a photon that turns through a right angle keeps well under half its energy. Softer photons need much less lead.',
      learn: 'A scattered photon gives part of its energy to an electron. At 90 degrees a 1.25 MeV photon is left with about 0.36 MeV, whatever it hit. Rooms are shielded for scatter with far thinner walls than the main beam needs.',
      beams: [{ q: 0, E: 1.25, x: 0.3, y: 9, width: 2 }],
      scene: [['mat', 'water', 14, 26, 4, 14]],
      regions: [{ id: 'det', kind: 'detector', rect: [17, 23, 20, 22], label: 'detector' }],
      zones: [[10, 30, 15, 19.5]], allowed: ['concrete', 'iron', 'lead'],
      goals: [{ text: 'The detector reads 10% of the open reading or less', m: { k: 'dose', r: 'det' }, max: 0.1 }],
      n: 400000, stars: [1500, 1000, 800],
      solution: [['mat', 'lead', 15.5, 24.5, 18.5, 19.5]] },

    { id: 'pot', ch: 1, title: 'Source pot',
      brief: 'A caesium-137 source sits in the middle of the bench and shines in every direction. Four detectors surround it. Bring them all down.',
      hint: 'A shield casts a shadow, and the shadow widens with distance. A small plug next to the source hides a large detector far away.',
      learn: 'Shielding goes as close to the source as it can, because the material needed grows with the square of the distance. Transport flasks for sources are small and very heavy for that reason.',
      beams: [{ q: 0, E: 0.662, x: 20.125, y: 12.625, iso: true }],
      regions: [{ id: 'd1', kind: 'detector', rect: [4, 5.5, 10.5, 14.5], label: 'detector' },
        { id: 'd2', kind: 'detector', rect: [34.5, 36, 10.5, 14.5], label: 'detector' },
        { id: 'd3', kind: 'detector', rect: [18, 22, 1, 2.5], label: 'detector' },
        { id: 'd4', kind: 'detector', rect: [18, 22, 22.5, 24], label: 'detector' }],
      zones: [[12, 28, 4.5, 20.5]], allowed: ['concrete', 'iron', 'lead', 'tungsten'],
      goals: [
        { text: 'Left detector reads 6% of open or less', m: { k: 'dose', r: 'd1' }, max: 0.06 },
        { text: 'Right detector reads 6% of open or less', m: { k: 'dose', r: 'd2' }, max: 0.06 },
        { text: 'Top detector reads 6% of open or less', m: { k: 'dose', r: 'd3' }, max: 0.06 },
        { text: 'Bottom detector reads 6% of open or less', m: { k: 'dose', r: 'd4' }, max: 0.06 }],
      n: 200000, stars: [3200, 2300, 1700],
      solution: [['mat', 'lead', 16.5, 19.5, 11.625, 13.625], ['mat', 'lead', 20.75, 23.75, 11.625, 13.625], ['mat', 'lead', 19.125, 21.125, 9, 12], ['mat', 'lead', 19.125, 21.125, 13.25, 16.25]] },

    // ------------------------------------------------------------------ 3. X-ray beams
    { id: 'target', ch: 2, title: 'X-ray target',
      brief: 'Turn this 6 MeV electron beam into X-rays. The collector should receive photons and no electrons.',
      hint: 'Heavy elements convert best, but a thick target absorbs its own X-rays. Something light behind it can stop the leftover electrons without costing many photons.',
      learn: 'Only a few percent of the beam energy leaves as useful X-rays; the rest heats the target. Every hospital linear accelerator has a target like this one: a thin heavy converter on a lighter backing that stops the electrons and carries the heat away.',
      beams: [{ q: -1, E: 6, x: 0.3, y: 12.5, width: 0.5 }],
      regions: [{ id: 'col', kind: 'collector', rect: [30, 31, 8.5, 16.5], label: 'collector' }],
      zones: [[8, 14, 8, 17]], allowed: ['plastic', 'graphite', 'aluminium', 'copper', 'lead', 'tungsten'],
      goals: [
        { text: 'Photons carry at least 2.6% of the beam energy to the collector', m: { k: 'frac', r: 'col', q: 'photon' }, min: 0.026 },
        { text: 'Electrons carry 0.3% or less', m: { k: 'frac', r: 'col', q: 'electron' }, max: 0.003 }],
      n: 40000, stars: [280, 180, 130],
      solution: [['mat', 'lead', 12, 12.25, 12, 13], ['mat', 'graphite', 12.25, 14, 11.5, 13.5]] },

    { id: 'collimate', ch: 2, title: 'Collimator',
      brief: 'This source sprays 2 MeV photons across a wide fan. Keep the middle of the fan and block the rest.',
      hint: 'Only the rays heading for the outer collectors need stopping, and near the source those rays are still close together. Jaws that widen with distance, as the rays do, waste the least.',
      learn: 'A collimator shapes a beam by absorbing everything outside an opening. Because rays spread out from the source, jaws near the source can be small, and the best ones follow the rays: thin at the front, wide at the back.',
      beams: [{ q: 0, E: 2, x: 0.5, y: 12.5, fan: 0.45 }],
      regions: [{ id: 'mid', kind: 'collector', rect: [36, 37, 10.5, 14.5], label: 'keep' },
        { id: 'up', kind: 'collector', rect: [36, 37, 3, 7], label: 'block' },
        { id: 'down', kind: 'collector', rect: [36, 37, 18, 22], label: 'block' }],
      zones: [[6, 24, 1, 24]], allowed: ['concrete', 'iron', 'lead', 'tungsten'],
      goals: [
        { text: 'Middle collector keeps at least 90% of its open reading', m: { k: 'dose', r: 'mid' }, min: 0.9 },
        { text: 'Upper collector falls to 3.5% or less', m: { k: 'dose', r: 'up' }, max: 0.035 },
        { text: 'Lower collector falls to 3.5% or less', m: { k: 'dose', r: 'down' }, max: 0.035 }],
      n: 80000, stars: [10000, 6500, 5100],
      solution: [['mat', 'lead', 6, 10, 9.75, 11.75], ['mat', 'lead', 10, 16, 8.25, 11.25], ['mat', 'lead', 6, 10, 13.25, 15.25], ['mat', 'lead', 10, 16, 13.75, 16.75]] },

    { id: 'flatten', ch: 2, title: 'Flattening filter',
      brief: 'X-rays from a target are strongest straight ahead. Five collectors sit across the beam. Make them read the same.',
      hint: 'Take the most from the middle and nothing from the edge: a filter shaped like a cone. The mirror tool keeps it symmetric.',
      learn: 'Bremsstrahlung from fast electrons is thrown forward, so a raw X-ray beam has a hot centre. Accelerators flatten it with a cone-shaped filter, and pay for it: most of the beam on the axis is thrown away.',
      beams: [{ q: 0, E: 2, x: 0.5, y: 12.5, div: 0.12, fan: 0.3 }],
      regions: [{ id: 'c1', kind: 'collector', rect: [36, 37, 5.5, 7.5], label: '1' },
        { id: 'c2', kind: 'collector', rect: [36, 37, 8.5, 10.5], label: '2' },
        { id: 'c3', kind: 'collector', rect: [36, 37, 11.5, 13.5], label: '3' },
        { id: 'c4', kind: 'collector', rect: [36, 37, 14.5, 16.5], label: '4' },
        { id: 'c5', kind: 'collector', rect: [36, 37, 17.5, 19.5], label: '5' }],
      zones: [[6, 26, 3, 22]], allowed: ['aluminium', 'iron', 'copper', 'lead'],
      goals: [
        { text: 'The five readings differ by 10% of their average or less', m: { k: 'flat', rs: ['c1', 'c2', 'c3', 'c4', 'c5'] }, max: 0.10 },
        { text: 'Their average is at least 38% of the open middle reading', m: { k: 'dose', rs: ['c1', 'c2', 'c3', 'c4', 'c5'], vs: ['c3'], scale: 0.2 }, min: 0.38 },
        { text: 'Collector 1, as a share of the open middle reading', m: { k: 'dose', r: 'c1', vs: ['c3'] }, info: true },
        { text: 'Collector 2', m: { k: 'dose', r: 'c2', vs: ['c3'] }, info: true },
        { text: 'Collector 3, the middle', m: { k: 'dose', r: 'c3', vs: ['c3'] }, info: true },
        { text: 'Collector 4', m: { k: 'dose', r: 'c4', vs: ['c3'] }, info: true },
        { text: 'Collector 5', m: { k: 'dose', r: 'c5', vs: ['c3'] }, info: true }],
      n: 120000, stars: [1500, 900, 600],
      solution: [['mat', 'iron', 18, 20.75, 11.5, 13.5], ['mat', 'iron', 18, 20, 10, 11.5], ['mat', 'iron', 18, 20, 13.5, 15]] },

    { id: 'head', ch: 2, title: 'Shield the head',
      brief: 'A 10 MeV electron beam strikes a tungsten target. X-rays leave in every direction. Keep the beam going forward and stop the leakage to the sides.',
      hint: 'The leakage starts at the target, so that is where a small shield does the work of a large one. Leave the forward cone open.',
      learn: 'The head of a treatment machine is mostly shielding: lead and tungsten wrapped tightly round the target so that only a cone of X-rays gets out. Leakage limits, not the beam itself, set how heavy the head has to be.',
      beams: [{ q: -1, E: 10, x: 0.3, y: 12.5, width: 0.5 }],
      scene: [['mat', 'tungsten', 6, 6.5, 11.5, 13.5], ['mat', 'copper', 6.5, 7, 11.5, 13.5]],
      regions: [{ id: 'field', kind: 'collector', rect: [36, 37, 10, 15], label: 'beam' },
        { id: 'up', kind: 'collector', rect: [10, 30, 1, 1.5], label: 'leakage' },
        { id: 'down', kind: 'collector', rect: [10, 30, 23.5, 24], label: 'leakage' }],
      zones: [[7.5, 34, 2.5, 22.5]], allowed: ['concrete', 'iron', 'lead', 'tungsten'],
      goals: [
        { text: 'The forward beam keeps at least 85% of its open reading', m: { k: 'dose', r: 'field' }, min: 0.85 },
        { text: 'Leakage upward falls to 8% or less', m: { k: 'dose', r: 'up' }, max: 0.08 },
        { text: 'Leakage downward falls to 8% or less', m: { k: 'dose', r: 'down' }, max: 0.08 }],
      n: 30000, stars: [12000, 8000, 6500],
      solution: [['mat', 'lead', 7.5, 13.5, 6, 11.5], ['mat', 'lead', 7.5, 13.5, 13.5, 19]] },

    // ------------------------------------------------------------------ 4. Magnets
    { id: 'sweep', ch: 3, title: 'Sweep it clean', fill: 'air',
      brief: 'A 6 MeV photon beam carries stray electrons with it. Get the electrons off the detector without touching the photons.',
      hint: 'A magnetic field turns moving charge and ignores photons. A weak field needs a long drift afterwards to move the electrons clear of the detector.',
      learn: 'A magnetic field pushes a moving charge sideways, at right angles to its motion, so it steers without slowing. Photons have no charge and pass straight through. Sweeping magnets clean electron contamination out of photon beams this way.',
      beams: [{ q: 0, E: 6, x: 0.3, y: 12.5, width: 2, tag: 0, label: 'photons' }, { q: -1, E: 3, x: 0.3, y: 12.5, width: 2, tag: 1, label: 'electrons' }],
      regions: [{ id: 'det', kind: 'detector', rect: [34, 36, 10.5, 14.5], label: 'detector' }],
      zones: [[4, 30, 2, 23]], allowed: [], magnets: FIELDS,
      goals: [
        { text: 'Electrons: 2% of their open-beam reading or less', m: { k: 'dose', r: 'det', tag: 1 }, max: 0.02 },
        { text: 'Photons, for comparison (not required)', m: { k: 'dose', r: 'det', tag: 0 }, info: true }],
      n: 40000, stars: [400, 120, 40],
      solution: [['field', 1, 6, 7, 11, 14]] },

    { id: 'split', ch: 3, title: 'Antimatter bends the other way', fill: 'vacuum',
      brief: 'Electrons and positrons arrive together in one beam. Send the electrons to the lower collector and the positrons to the upper one.',
      hint: 'One field does both jobs: opposite charges turn opposite ways. If they go to the wrong collectors, reverse the field.',
      learn: 'A positron is an electron with the opposite charge, so the same field bends it the opposite way along a mirror-image path. Carl Anderson found the positron in 1932 from a track that curved the wrong way.',
      beams: [{ q: -1, E: 6, x: 0.3, y: 12.5, width: 1, tag: 0, label: 'electrons' }, { q: 1, E: 6, x: 0.3, y: 12.5, width: 1, tag: 1, label: 'positrons' }],
      regions: [{ id: 'neg', kind: 'collector', rect: [30, 36, 23, 24], label: 'electrons' },
        { id: 'pos', kind: 'collector', rect: [30, 36, 1, 2], label: 'positrons' }],
      zones: [[6, 28, 3, 22]], allowed: [], magnets: FIELDS,
      goals: [
        { text: 'At least 90% of the electron energy reaches the lower collector', m: { k: 'frac', r: 'neg', tag: 0, of: 'tag' }, min: 0.9 },
        { text: 'At least 90% of the positron energy reaches the upper collector', m: { k: 'frac', r: 'pos', tag: 1, of: 'tag' }, min: 0.9 }],
      n: 6000, stars: [600, 250, 120],
      solution: [['field', 1, 12, 13, 11.5, 13.5]] },

    { id: 'select', ch: 3, title: 'Energy selector', fill: 'vacuum',
      brief: 'Three energies share this electron beam: 4.5, 6 and 7.5 MeV. Deliver the 6 MeV electrons to the collector and nothing else.',
      hint: 'Slow electrons turn more sharply than fast ones, so a magnet fans the beam out by energy. Aim the middle of the fan at the collector; moving the magnet along the beam is a fine adjustment.',
      learn: 'The radius of the path is the momentum divided by the charge and the field. A magnet is therefore a prism for charged particles, and a slit behind it picks out one energy. Every accelerator uses this to measure and clean its beam.',
      beams: [{ q: -1, lines: [[4.5, 1], [6, 1], [7.5, 1]], x: 0.3, y: 12.5, width: 1 }],
      regions: [{ id: 'col', kind: 'collector', rect: [36, 37, 3, 5], label: 'collector' }],
      zones: [[6, 35, 1, 24]], allowed: ['lead'], magnets: FIELDS,
      goals: [
        { text: '6 MeV: at least 80% of the energy arrives', m: { k: 'frac', r: 'col', tag: 1, of: 'tag' }, min: 0.8 },
        { text: '4.5 MeV: 5% or less arrives', m: { k: 'frac', r: 'col', tag: 0, of: 'tag' }, max: 0.05 },
        { text: '7.5 MeV: 5% or less arrives', m: { k: 'frac', r: 'col', tag: 2, of: 'tag' }, max: 0.05 }],
      n: 6000, stars: [600, 200, 80],
      solution: [['field', -0.5, 12.75, 14.25, 11.5, 13.5]] },

    { id: 'chicane', ch: 3, title: 'Round the block', fill: 'vacuum',
      brief: 'A lead block sits on the beam line and the collector is straight behind it. Take the beam round the block and bring it back onto the line.',
      hint: 'Two opposite bends make a sideways step and leave the beam parallel to where it started. Two more undo the step.',
      learn: 'Four bends that step a beam sideways and back are called a chicane. Accelerators use them to pass obstacles, to make room for other equipment, and to compress bunches of particles in time.',
      beams: [{ q: -1, E: 6, x: 0.3, y: 12.5, width: 1 }],
      scene: [['mat', 'lead', 18, 22, 8, 17]],
      regions: [{ id: 'col', kind: 'collector', rect: [37, 38, 11, 14], label: 'collector' }],
      zones: [[4, 17, 1, 24], [23, 36, 1, 24]], allowed: [], magnets: FIELDS,
      goals: [{ text: 'At least 85% of the beam energy reaches the collector', m: { k: 'frac', r: 'col' }, min: 0.85 }],
      n: 6000, stars: [3000, 1200, 700],
      solution: [['field', -1, 5, 6.5, 11.25, 13.25], ['field', 1, 11, 12.5, 6.25, 8.5], ['field', 1, 24, 25.5, 6.25, 8.5], ['field', -1, 30, 31.5, 11.25, 13.25]] },

    // ------------------------------------------------------------------ 5. Protons
    { id: 'bragg', ch: 4, title: 'The Bragg peak',
      brief: 'Protons at 150 MeV enter a water tank. Put their energy into the marked target and keep it out of the water behind.',
      hint: 'A proton does most of its damage just before it stops, and every proton of one energy stops at nearly the same depth. Material in front of the tank pulls that depth back.',
      learn: 'A proton loses energy faster the slower it goes, so its dose rises to a sharp peak at the end of its range and then falls to nothing. Proton therapy uses the peak to treat a tumour while sparing what lies behind it.',
      beams: [{ q: 2, E: 150, x: 0.3, y: 12.5, width: 2 }],
      scene: [['mat', 'water', 16, 36, 4, 21]],
      regions: [{ id: 'target', kind: 'box', rect: [24, 26, 10.5, 14.5], label: 'target' },
        { id: 'beyond', kind: 'box', rect: [26.5, 36, 8.5, 16.5], label: 'keep clear' }],
      zones: [[4, 14, 2, 23]], allowed: ['plastic', 'graphite', 'aluminium', 'iron', 'lead'],
      goals: [
        { text: 'The target receives at least 22% of the beam energy', m: { k: 'frac', r: 'target' }, min: 0.22 },
        { text: 'The water behind it receives 1% or less', m: { k: 'frac', r: 'beyond' }, max: 0.01 }],
      n: 20000, stars: [420, 300, 200],
      solution: [['mat', 'plastic', 6, 12, 11, 14]] },

    { id: 'beamstop', ch: 4, title: 'Beam stop',
      brief: 'Protons at 200 MeV must not reach the collector. You have 12 cm of depth to stop them in.',
      hint: 'Concrete is cheap but there is not room for enough of it. Dense materials stop protons in less depth; mixing a cheap bulk with a dense layer can beat either alone.',
      learn: 'Protons, unlike photons, can be stopped completely: past their range there are none. A real beam stop has a second problem that this bench leaves out. Protons that strike nuclei release neutrons, and stopping those takes metres of concrete.',
      beams: [{ q: 2, E: 200, x: 0.3, y: 12.5, width: 2 }],
      regions: [{ id: 'col', kind: 'collector', rect: [34, 35, 6.5, 18.5], label: 'collector' }],
      zones: [[10, 22, 2, 23]], allowed: ['plastic', 'graphite', 'concrete', 'aluminium', 'iron', 'copper', 'lead', 'tungsten'],
      goals: [{ text: 'The collector receives 0.5% of the beam energy or less', m: { k: 'frac', r: 'col' }, max: 0.005 }],
      n: 15000, stars: [2000, 1000, 650],
      solution: [['mat', 'iron', 12, 17.25, 10.5, 14.5]] },

    { id: 'sobp', ch: 4, title: 'Spread-out peak',
      brief: 'One Bragg peak is too narrow for this target, which is 4 cm deep. Give its four slices the same dose.',
      hint: 'Different thicknesses across the beam put peaks at different depths. The deepest peak has nothing behind it to help, so it needs the largest share of the beam.',
      learn: 'Peaks at several depths add up to a flat plateau, with the deepest given the most weight because each shallower peak also adds dose in front of itself. Early proton therapy did this with a ridged filter or a spinning stepped wheel.',
      beams: [{ q: 2, E: 150, x: 0.3, y: 12.5, width: 6 }],
      scene: [['mat', 'water', 16, 36, 2, 23]],
      regions: [{ id: 't1', kind: 'box', rect: [23, 24, 9.5, 15.5], label: '1' },
        { id: 't2', kind: 'box', rect: [24, 25, 9.5, 15.5], label: '2' },
        { id: 't3', kind: 'box', rect: [25, 26, 9.5, 15.5], label: '3' },
        { id: 't4', kind: 'box', rect: [26, 27, 9.5, 15.5], label: '4' },
        { id: 'beyond', kind: 'box', rect: [27.75, 36, 8, 17], label: 'keep clear' }],
      zones: [[4, 14, 2, 23]], allowed: ['plastic', 'graphite', 'aluminium'],
      goals: [
        { text: 'The four slices differ by 15% of their average or less', m: { k: 'flat', rs: ['t1', 't2', 't3', 't4'] }, max: 0.15 },
        { text: 'Together they receive at least 20% of the beam energy', m: { k: 'frac', rs: ['t1', 't2', 't3', 't4'] }, min: 0.2 },
        { text: 'The water behind receives 2% or less', m: { k: 'frac', r: 'beyond' }, max: 0.02 },
        { text: 'Slice 1, the shallowest', m: { k: 'frac', r: 't1' }, info: true },
        { text: 'Slice 2', m: { k: 'frac', r: 't2' }, info: true },
        { text: 'Slice 3', m: { k: 'frac', r: 't3' }, info: true },
        { text: 'Slice 4, the deepest', m: { k: 'frac', r: 't4' }, info: true }],
      n: 40000, stars: [1200, 800, 620],
      solution: [['mat', 'plastic', 6, 13.75, 9.5, 10.25], ['mat', 'plastic', 6, 12.75, 10.25, 11.25], ['mat', 'plastic', 6, 11.75, 11.25, 12.5], ['mat', 'plastic', 6, 10.75, 12.5, 15.5]] },

    { id: 'steer', ch: 4, title: 'Stiff beam', fill: 'vacuum',
      brief: 'Steer 100 MeV protons into the collector, which sits off the beam line.',
      hint: 'A proton carries far more momentum than an electron of the same energy, so the same field turns it far more gently. It needs a strong field over a long path.',
      learn: 'How hard a beam is to bend depends on its momentum for each unit of charge, its rigidity. A 100 MeV proton is about forty times stiffer than a 10 MeV electron. This is why proton therapy centres need rooms full of large magnets.',
      beams: [{ q: 2, E: 100, x: 0.3, y: 12.5, width: 1 }],
      regions: [{ id: 'col', kind: 'collector', rect: [37, 38, 5.5, 8.5], label: 'collector' }],
      zones: [[4, 32, 1, 24]], allowed: [], magnets: FIELDS,
      goals: [{ text: 'At least 90% of the beam energy reaches the collector', m: { k: 'frac', r: 'col' }, min: 0.9 }],
      n: 6000, stars: [18000, 9000, 6500],
      solution: [['field', 2, 4, 20, 10.25, 13.25]] },

    // ------------------------------------------------------------------ 6. Detectors and antimatter
    { id: 'calorimeter', ch: 5, title: 'Calorimeter',
      brief: 'One 20 MeV electron starts a shower of photons, electrons and positrons. Build an absorber that keeps the energy inside it.',
      hint: 'Energy leaves through the back as photons and through the front as backscatter. A light front face and a heavy back do different jobs.',
      learn: 'A calorimeter measures a particle by absorbing all of it. Each generation of the shower has more particles with less energy, until they are too slow to multiply. Collider experiments are wrapped in thousands of tonnes of calorimeter.',
      beams: [{ q: -1, E: 20, x: 0.3, y: 12.5, width: 0.5 }],
      regions: [{ id: 'cal', kind: 'built', label: '' }],
      zones: [[8, 36, 2, 23]], allowed: ['plastic', 'concrete', 'aluminium', 'iron', 'lead', 'tungsten'],
      goals: [{ text: 'At least 97.5% of the beam energy ends up inside your blocks', m: { k: 'frac', r: 'cal' }, min: 0.975 }],
      n: 15000, stars: [9500, 5500, 4500],
      solution: [['mat', 'plastic', 8, 18, 7.5, 17.5], ['mat', 'lead', 18, 21, 7.5, 17.5]] },

    { id: 'photopeak', ch: 5, title: 'The full-energy peak',
      brief: 'A detector measures a photon\'s energy only if it absorbs all of it. These are 2.6 MeV photons, the hardest gamma rays in natural background. Build a crystal that fully absorbs at least 55% of them.',
      hint: 'Most photons scatter before they are absorbed, and the scattered photon has to be caught too. At this energy it carries on mostly forwards, so depth along the beam is worth more than width.',
      learn: 'A photon that scatters and escapes leaves only part of its energy, which lands in the wrong place in the spectrum. Hard gamma rays scatter forwards, so a long crystal catches more than a wide one. Above 1.022 MeV there is one more way out: the photon makes a pair, the positron annihilates, and one or both of its 511 keV photons slip away.',
      beams: [{ q: 0, E: 2.6, x: 0.3, y: 12.5, width: 0.5 }],
      regions: [{ id: 'xtal', kind: 'material', mat: 'crystal', label: '' }],
      zones: [[14, 30, 4, 21]], allowed: ['crystal'],
      goals: [{ text: 'At least 55% of the photons leave their full energy in the crystal', m: { k: 'peak', r: 'xtal' }, min: 0.55 }],
      n: 30000, stars: [12000, 8500, 7000],
      solution: [['mat', 'crystal', 14, 20, 9.5, 15.5]] },

    { id: 'antimatter', ch: 5, title: 'Make antimatter', fill: 'vacuum',
      brief: 'There are no positrons in this beam, only 20 MeV electrons. Make some, and deliver them to the collector.',
      hint: 'A fast electron in a heavy target radiates photons, and a photon near a nucleus can turn into an electron and a positron. Too thin a target makes few pairs; too thick, and they never get out. Then sort what comes out by charge.',
      learn: 'Energy became matter and antimatter on your bench: each pair cost 1.022 MeV. Every positron beam in the world starts this way, with electrons fired into a heavy target and a magnet to collect what comes out.',
      beams: [{ q: -1, E: 20, x: 0.3, y: 12.5, width: 0.5 }],
      regions: [{ id: 'col', kind: 'collector', rect: [12, 32, 1, 2], label: 'positron collector' }],
      zones: [[6, 34, 3, 22]], allowed: ['copper', 'lead', 'tungsten'], magnets: FIELDS,
      goals: [{ text: 'Positrons carry at least 0.18% of the beam energy to the collector', m: { k: 'frac', r: 'col', q: 'positron' }, min: 0.0018 }],
      n: 30000, stars: [2500, 900, 400],
      solution: [['mat', 'lead', 13.5, 14, 12, 13], ['field', 0.5, 13.5, 24, 10.5, 13.5]] },
  ];

  // ---------- building a world from a level ----------
  const cells = r => [Math.round(r[0] / H), Math.round(r[1] / H), Math.round(r[2] / H), Math.round(r[3] / H)];
  function eachCell(r, fn) {
    const c = cells(r);
    for (let iy = Math.max(0, c[2]); iy < Math.min(NY, c[3]); iy++) for (let ix = Math.max(0, c[0]); ix < Math.min(NX, c[1]); ix++) fn(iy * NX + ix);
  }
  // Places the level's fixed things and returns the mask of cells the player may change.
  function setup(W, L) {
    W.mat.fill(ID[L.fill || 'air']); W.bz.fill(0); W.reg.fill(0);
    const lock = new Uint8Array(NX * NY), edit = new Uint8Array(NX * NY);
    for (const op of (L.scene || [])) {
      if (op[0] === 'mat') eachCell(op.slice(2), i => { W.mat[i] = ID[op[1]]; lock[i] = 1; });
      else eachCell(op.slice(2), i => { W.bz[i] = op[1]; lock[i] = 1; });
    }
    L.regions.forEach((R, k) => {
      if (!R.rect) return;
      eachCell(R.rect, i => {
        W.reg[i] = k + 1;
        if (R.kind === 'detector') { W.mat[i] = B.DET; lock[i] = 1; }
        else if (R.kind === 'collector') { W.mat[i] = B.COL; lock[i] = 1; }
      });
    });
    for (const z of L.zones) eachCell(z, i => { if (!lock[i]) edit[i] = 1; });
    return edit;
  }
  // Regions that follow what has been built are marked just before a run.
  function prepare(W, L, edit) {
    L.regions.forEach((R, k) => {
      if (R.kind !== 'material' && R.kind !== 'built') return;
      const id = k + 1, want = R.kind === 'material' ? ID[R.mat] : -1;
      for (let i = 0; i < W.mat.length; i++) {
        if (W.reg[i] === id) W.reg[i] = 0;
        if (W.reg[i]) continue;
        const m = W.mat[i];
        if (want >= 0 ? m === want : (edit[i] && B.MATS[m].rho > 0.01)) W.reg[i] = id;
      }
    });
    let emax = 0;
    for (const b of L.beams) { if (b.lines) for (const l of b.lines) emax = Math.max(emax, l[0]); else emax = Math.max(emax, b.E); }
    W.specMax = emax * 1.02;
  }
  // Applies a design, keeping to the level's rules: only editable cells, only what is on offer.
  function applyDesign(W, L, edit, ops) {
    const fill = ID[L.fill || 'air'];
    for (const op of ops) {
      if (op[0] === 'mat') {
        const erase = op[1] === 'air' || op[1] === 'vacuum';
        if (!erase && L.allowed.indexOf(op[1]) < 0) throw new Error(L.id + ': ' + op[1] + ' is not on offer');
        eachCell(op.slice(2), i => { if (edit[i]) W.mat[i] = erase ? fill : ID[op[1]]; });
      } else {
        if (op[1] !== 0 && (!L.magnets || L.magnets.indexOf(Math.abs(op[1])) < 0)) throw new Error(L.id + ': no ' + op[1] + ' T magnet on offer');
        eachCell(op.slice(2), i => { if (edit[i]) W.bz[i] = op[1]; });
      }
    }
  }
  function cost(W, edit) {
    let c = 0;
    for (let i = 0; i < edit.length; i++) if (edit[i]) { c += COST[KEYS[W.mat[i]]]; const b = W.bz[i]; if (b) c += magnetCost(b); }
    return Math.round(c);
  }

  // ---------- measuring ----------
  const QCH = { photon: 0, electron: 1, positron: 2, proton: 3 };
  function channel(m) {
    if (m.q !== undefined && m.tag !== undefined) return 9 + 4 * QCH[m.q] + m.tag;
    if (m.q !== undefined) return 1 + QCH[m.q];
    if (m.tag !== undefined) return 5 + m.tag;
    return 0;
  }
  const regionIndex = (L, id) => { const k = L.regions.findIndex(R => R.id === id); if (k < 0) throw new Error(L.id + ': no region ' + id); return k + 1; };
  // Energy scored per source particle (MeV), summed over the regions named.
  function energy(W, L, m, ids) {
    let v = 0, s2 = 0;
    for (const id of ids || m.rs || [m.r]) { const r = B.reading(W, regionIndex(L, id), channel(m)); v += r.mean; s2 += r.err * r.err; }
    return { v: v, s: Math.sqrt(s2) };
  }
  function quotient(a, b) {
    if (!(b.v > 0)) return { v: a.v > 0 ? Infinity : 0, s: Infinity };
    const v = a.v / b.v;
    return { v: v, s: a.v > 0 ? v * Math.hypot(a.s / a.v, b.s / b.v) : a.s / b.v };
  }
  /* A measurement m:
   *   frac   energy reaching the region(s), as a share of the beam energy (or, with of: 'tag', of the energy of
   *          the source line m.tag). q limits it to energy carried in by one kind of particle.
   *   dose   energy in the region(s) relative to the same reading with nothing built (ref); vs names other
   *          regions for the open reading.
   *   ratio  one measurement divided by another
   *   peak   share of the source particles that left their full energy in the region
   *   flat   (largest - smallest) / average over the regions
   * Returns the value and its standard error. */
  function measure(W, L, m, ref) {
    let out;
    if (m.k === 'frac') {
      const e = energy(W, L, m), d = (m.of === 'tag' ? W.tagIn[m.tag] : W.eIn) / Math.max(1, W.nPrim);
      out = d > 0 ? { v: e.v / d, s: e.s / d } : { v: 0, s: Infinity };
    } else if (m.k === 'dose') {
      out = ref ? quotient(energy(W, L, m), energy(ref, L, m, m.vs)) : { v: NaN, s: Infinity };
    } else if (m.k === 'ratio') {
      out = quotient(measure(W, L, m.a, ref), measure(W, L, m.b, ref));
    } else if (m.k === 'peak') {
      const p = B.peak(W, regionIndex(L, m.r)); out = { v: p.mean, s: p.err };
    } else if (m.k === 'flat') {
      const e = m.rs.map(id => energy(W, L, m, [id]));
      let lo = e[0], hi = e[0], sum = 0;
      for (const x of e) { if (x.v < lo.v) lo = x; if (x.v > hi.v) hi = x; sum += x.v; }
      const mean = sum / e.length;
      out = mean > 0 ? { v: (hi.v - lo.v) / mean, s: Math.hypot(hi.s, lo.s) / mean } : { v: Infinity, s: Infinity };
    } else throw new Error('unknown measurement ' + m.k);
    if (m.scale) { out.v *= m.scale; out.s *= m.scale; }
    return out;
  }
  // Every goal measured: passes, and whether any is too close to its limit to call.
  function evaluate(W, L, ref) {
    const goals = L.goals.map(g => {
      const r = measure(W, L, g.m, ref);
      const pass = (g.max === undefined || r.v <= g.max) && (g.min === undefined || r.v >= g.min);
      const s = isFinite(r.s) ? r.s : Math.abs(r.v) || 1;
      const close = (g.max !== undefined && Math.abs(r.v - g.max) < 1.5 * s) || (g.min !== undefined && Math.abs(r.v - g.min) < 1.5 * s);
      return { v: r.v, s: r.s, pass: pass, close: close, info: !!g.info };
    });
    const need = goals.filter(g => !g.info);
    const pass = need.every(g => g.pass), lost = need.some(g => !g.pass && !g.close);
    return { goals: goals, pass: pass, close: !lost && need.some(g => g.close) };
  }
  function starsFor(L, c) { let s = 0; for (const lim of L.stars) if (c <= lim) s++; return s; }
  const needsReference = L => { const has = m => m.k === 'dose' || (m.k === 'ratio' && (has(m.a) || has(m.b))); return L.goals.some(g => has(g.m)); };

  root.BeamLevels = { NX: NX, NY: NY, H: H, ID: ID, KEYS: KEYS, COST: COST, FIELDS: FIELDS, magnetCost: magnetCost,
    CHAPTERS: CHAPTERS, LEVELS: LEVELS, eachCell: eachCell, setup: setup, prepare: prepare, applyDesign: applyDesign,
    cost: cost, measure: measure, evaluate: evaluate, starsFor: starsFor, needsReference: needsReference, regionIndex: regionIndex };
})(typeof globalThis !== 'undefined' ? globalThis : this);
