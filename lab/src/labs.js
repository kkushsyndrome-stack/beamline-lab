/* Beamline Lab experiments: the catalogue of scenes and the bench view that runs them. */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt;
  BL.SPECTRA = Object.assign({ co60: { name: 'Cobalt-60', q: 0, lines: [[1.173, 1], [1.332, 1]], max: 1.332 }, cs137: { name: 'Caesium-137', q: 0, lines: [[0.662, 1]], max: 0.662 } }, BL.SPECTRA || {});
  const mv = k => (BL.SPECTRA[k] ? k : null);
  const TISSUE = ['water', 'lung', 'bone', 'air', 'pmma', 'plastic', 'aluminium', 'iron', 'lead', 'detector', 'collector'];
  const SHIELD = ['lead', 'iron', 'copper', 'tungsten', 'aluminium', 'concrete', 'water', 'pmma', 'graphite'];
  const S = [];

  // ---------- photons ----------
  S.push({ id: 'atten', group: 'Photon interactions', title: 'Narrow-beam attenuation',
    blurb: 'Find the attenuation coefficient and half-value layer of a slab.',
    ops: [['mat', 'lead', 12, 13, 6, 19], ['mat', 'collector', 38.5, 40, 11.75, 13.25]], regions: [{ id: 3, name: 'collector' }],
    source: { q: 0, E: 0.662, geom: 'pencil', width: 0.3, y: 12.5 }, sourceEdit: ['E'], edit: [[4, 34, 2, 23]], tools: SHIELD, magnets: null,
    instruments: ['regions', 'spectrum', 'ledger'], target: 300000,
    guide: 'A thin beam, a slab and a small collector a long way behind it: almost nothing that Compton scatters in the slab reaches the collector, so its reading is nearly the primary beam alone. That is <b>narrow-beam</b> (good) geometry, and it is how attenuation coefficients are defined. One part still gets through: photons that scatter coherently keep their energy and turn only a little, and most of them reach the collector.',
    tries: ['Read the share of beam energy at the collector with the 1 cm lead slab, then with none (erase it). The ratio is the transmission <i>T</i>.', 'μ = −ln(<i>T</i>) ÷ thickness, and the half-value layer is ln 2 ÷ μ. Compare with the Data page, whose value counts coherent scattering too: in lead you find about 6% less.', 'Rebuild the slab in aluminium or water and change the energy. Which interaction dominates each time?'] });
  S.push({ id: 'broad', group: 'Photon interactions', title: 'Broad beam and build-up factor',
    blurb: 'See why a wide beam through a thick shield delivers more than exp(−μx).',
    ops: [['mat', 'water', 8, 18, 0, 25]], regions: [{ id: 3, name: 'collector' }],
    variants: [{ key: 'narrow', label: 'Narrow beam', source: { geom: 'pencil', width: 0.3 }, ops: [['mat', 'collector', 38.5, 40, 11.75, 13.25]] },
      { key: 'broad', label: 'Broad beam', source: { geom: 'parallel', width: 16 }, ops: [['mat', 'collector', 18.5, 19.5, 4.5, 20.5]] }],
    source: { q: 0, E: 1.25, geom: 'pencil', width: 0.3, y: 12.5 }, sourceEdit: ['E'], edit: [[4, 18, 0, 25]], tools: SHIELD, magnets: null,
    instruments: ['regions', 'spectrum', 'ledger'], target: 300000,
    guide: 'Ten centimetres of water in the beam. In the narrow arrangement the collector sees only photons that passed straight through. In the broad one, a wide beam and a wide collector just behind the slab, it also collects photons scattered in the slab.',
    tries: ['Note the share of beam energy at the collector in each arrangement, with the slab and without.', 'The ratio of the broad-beam transmission to exp(−μx) is the build-up factor. Is it larger for thicker slabs? For lower energies?', 'Look at the spectrum in the broad case: the scattered photons sit below the source energy.'] });
  S.push({ id: 'harden', group: 'Photon interactions', title: 'Beam hardening',
    blurb: 'Filter a 6 MV spectrum and watch its mean energy rise.',
    ops: [['mat', 'collector', 38.5, 40, 10.5, 14.5]], regions: [{ id: 3, name: 'collector' }],
    variants: [{ key: 'open', label: 'No filter', ops: [] }, { key: 'cu2', label: '2 cm copper', ops: [['mat', 'copper', 10, 12, 6, 19]] }, { key: 'cu6', label: '6 cm copper', ops: [['mat', 'copper', 10, 16, 6, 19]] }],
    source: { q: 0, spec: mv('mv6'), E: 2, geom: 'pencil', width: 0.3, y: 12.5 }, sourceEdit: ['E'], edit: [[4, 34, 2, 23]], tools: SHIELD, magnets: null,
    instruments: ['spectrum', 'regions'], target: 400000,
    guide: 'A beam with a spectrum of energies does not have one attenuation coefficient. The low energies are removed first, so the beam that survives is harder and its next half-value layer is thicker than its first.',
    tries: ['Compare the mean photon energy at the collector with no filter, 2 cm and 6 cm of copper.', 'From the collector readings, work out the first and second half-value layers. Their ratio is the homogeneity coefficient.', 'Try a low-Z filter (water) and a high-Z one (lead). Above a few MeV lead starts to remove the <i>high</i> energies too. Why?'] });

  // ---------- electrons ----------
  S.push({ id: 'edepth', group: 'Electron beams', title: 'Electron depth dose',
    blurb: 'Read R90, R50 and the practical range, and test the rules of thumb.',
    grid: [150, 40, 0.1], fill: 'water', world: { mirrorY: true },
    source: { q: -1, E: 9, geom: 'parallel', y: 2, width: 4, x: 0.0001 }, sourceEdit: ['E'], tools: TISSUE, magnets: null,
    depth: { y0: 0, y1: 4, x0: 0 }, instruments: ['depth', 'ledger'], target: 150000,
    guide: 'A broad beam of single-energy electrons entering water. Electrons lose about 2 MeV per centimetre and scatter constantly, so the dose rises to a broad maximum, falls steeply and ends in a low tail of bremsstrahlung.',
    tries: ['For 6, 9, 12 and 20 MeV compare R90, R80 and the practical range with E/4, E/3 and E/2 cm.', 'Mean energy at the surface is about 2.33 × R50 (MeV, cm). How close does it come to the energy you set?', 'Watch the surface dose and the bremsstrahlung tail as energy rises. Paint a 1 cm slab of bone or lung across the beam and see the ranges shift.'] });
  S.push({ id: 'efield', group: 'Electron beams', title: 'Electron field in water',
    blurb: 'The shape of electron isodoses: the low ones bulge, the high ones pinch in.',
    fill: 'water', source: { q: -1, E: 12, geom: 'point', ssd: 100, y: 12.5, width: 8, x: 0.01 }, sourceEdit: ['E', 'width', 'ssd'], tools: TISSUE, magnets: null,
    depth: { y0: 11.5, y1: 13.5, x0: 0 }, profile: { x: 3 }, instruments: ['depth', 'profile'], show: { iso: true }, target: 600000,
    guide: 'An 8 cm wide electron field from a point source 100 cm away. Scattering carries electrons sideways as they go deeper, so the 20% isodose bulges outside the field edge while the 90% isodose narrows.',
    tries: ['Move the profile to the depth of maximum and then to R50. How does the width at half height change, and the penumbra?', 'Narrow the field to 2 cm. When the field is smaller than about the practical range, the depth of maximum moves towards the surface and the central dose drops: lateral scatter equilibrium is lost.', 'Put a strip of lead 5 mm thick in part of the field at the surface, as a cut-out would be.'] });

  // ---------- kerma and dose ----------
  S.push({ id: 'kerma', group: 'Kerma, dose and equilibrium', title: 'Kerma and dose in the build-up region',
    blurb: 'Watch dose climb to meet collision kerma, then sit just above it.',
    grid: [320, 60, 0.05], fill: 'water', world: { mirrorY: true, kerma: true },
    source: { q: 0, spec: 'co60', E: 1.25, geom: 'parallel', y: 1.5, width: 3, x: 0.0001 }, sourceEdit: ['E'], tools: TISSUE, magnets: null,
    depth: { y0: 0, y1: 3, x0: 0, marks: [0.5, 5, 10], beta: 10 }, instruments: ['depth'], target: 3000000, show: { tracks: false },
    guide: 'An infinitely wide photon beam entering water. Kerma, the energy photons hand to electrons, is highest at the surface and falls with attenuation. Dose, the energy those electrons deposit, starts low because the electrons carry it downstream, and builds up over about one electron range.',
    tries: ['With cobalt-60, find the depth of maximum dose. Then switch to the 6 MV and 18 MV beams.', 'Beyond the maximum, dose runs slightly above collision kerma: transient equilibrium, D = β K<sub>col</sub> with β a little more than 1. Read β at 10 cm for each energy.', 'The gap between kerma and collision kerma is the share radiated as bremsstrahlung, <i>g</i>. Why does it grow with energy?', 'Paint a 2 cm slab of lung or bone across the beam: kerma jumps at the interface, dose cannot.'] });
  S.push({ id: 'interface', group: 'Kerma, dose and equilibrium', title: 'Interfaces',
    blurb: 'What dose does at a boundary where kerma jumps.',
    grid: [320, 60, 0.05], fill: 'water', world: { mirrorY: true, kerma: true },
    variants: [{ key: 'lung', label: 'Lung', ops: [['mat', 'lung', 4, 9, 0, 3]] }, { key: 'bone', label: 'Bone', ops: [['mat', 'bone', 4, 6, 0, 3]] }, { key: 'air', label: 'Air gap', ops: [['mat', 'air', 4, 6, 0, 3]] }, { key: 'lead', label: '2 mm lead', ops: [['mat', 'lead', 4, 4.2, 0, 3]] }],
    source: { q: 0, spec: mv('mv6'), E: 2, geom: 'parallel', y: 1.5, width: 3, x: 0.0001 }, sourceEdit: ['E'], tools: TISSUE, magnets: null,
    depth: { y0: 0, y1: 3, x0: 0, marks: [3.5, 7, 12], beta: 12 }, instruments: ['depth'], target: 3000000, show: { tracks: false },
    guide: 'The same infinitely wide beam, with a slab of something else from 4 cm depth. Dose here is dose to whatever material is at that depth. Kerma changes abruptly at each boundary because the coefficients change; dose changes over an electron range.',
    tries: ['Lung: the kerma barely changes per gram, so in an infinitely wide beam the dose barely changes either. (In a narrow beam it does: see “Lung and bone in the beam”.)', 'Lead: backscattered electrons raise the dose in the water just upstream, and the dose just downstream dips before building up again.', 'Air gap: find the re-build-up beyond the gap. How does it change from 6 MV to 18 MV?'] });

  // ---------- megavoltage photon beams ----------
  S.push({ id: 'pdd', group: 'Photon beams in water', title: 'Depth dose and profiles',
    blurb: 'Percentage depth dose, beam quality and the shape of a field.',
    fill: 'water', source: { q: 0, spec: mv('mv6'), E: 2, geom: 'point', ssd: 100, y: 12.5, width: 5, x: 0.01, spot: 0, scd: 0 }, sourceEdit: ['E', 'width', 'ssd', 'spot', 'y'], tools: TISSUE,
    depth: { y0: 11.75, y1: 13.25, x0: 0 }, profile: { x: 10 }, instruments: ['depth', 'profile'], target: 6000000, show: { tracks: false },
    guide: 'A water phantom whose surface is the left edge of the bench, and a point source 100 cm away. The beam is a strip 5 cm wide, which scatters roughly like an 8.5 × 8.5 cm² field. The depth-dose curve is taken along the dashed band and the profile along the dashed line.',
    tries: ['Read the depth of maximum and the dose at 10 cm for each beam. A typical 6 MV beam gives about 67% at 10 cm for a 10 × 10 cm² field; cobalt-60 about 59% (IAEA handbook, table 6.4).', 'Beam quality: TPR<sub>20,10</sub> ≈ 1.2661 × (ratio of the doses at 20 and 10 cm) − 0.0595 for a beam with a flattening filter. Work it out for each beam.', 'Change the source distance to 80 cm and to 400 cm. The dose at depth changes although the beam is the same: that is the inverse-square part of percentage depth dose (the Mayneord factor).', 'Widen and narrow the field. More scatter reaches the axis from a wider field, so the dose at depth rises.', 'Give the source a size of 0.2 cm with the collimator 40 cm from it and look at the penumbra.'] });
  S.push({ id: 'hetero', group: 'Photon beams in water', title: 'Lung and bone in the beam',
    blurb: 'Loss of lateral equilibrium in lung, and the shadow behind bone.',
    fill: 'water', variants: [{ key: 'lung', label: 'Lung slab', ops: [['mat', 'lung', 4, 14, 0, 25]] }, { key: 'bone', label: 'Bone slab', ops: [['mat', 'bone', 4, 7, 0, 25]] }, { key: 'none', label: 'Water only', ops: [] }],
    source: { q: 0, spec: mv('mv6'), E: 2, geom: 'point', ssd: 100, y: 12.5, width: 5, x: 0.01 }, sourceEdit: ['E', 'width'], tools: TISSUE,
    depth: { y0: 11.75, y1: 13.25, x0: 0, marks: [3, 9, 20] }, profile: { x: 9 }, instruments: ['depth', 'profile'], target: 6000000, show: { tracks: false },
    guide: 'The same beam with a slab in the way. Compare each case with water only. The depth-dose curve shows dose to the material at each depth.',
    tries: ['Lung, 5 cm field: the dose beyond the lung is higher than in water (less attenuation), and inside the lung it is a little lower.', 'Now narrow the field to 1.5 cm and switch to 18 MV. The dose on the axis inside the lung collapses: electrons leave sideways and are not replaced. This is the case simple dose algorithms get wrong.', 'Look at the profile at 9 cm depth in lung: the penumbra is much wider than in water.', 'Bone: find the small rise just upstream (backscatter) and the reduced dose beyond.'] });
  S.push({ id: 'wedge', group: 'Photon beams in water', title: 'A physical wedge',
    blurb: 'Tilted isodoses, the wedge factor and a harder beam.',
    fill: 'water', ops: [['mat', 'air', 0, 8, 0, 25]],
    variants: [{ key: 'wedge', label: 'Steel wedge', ops: [['poly', 'iron', [[1.5, 8.5], [1.5, 16.5], [5.5, 16.5]]]] }, { key: 'open', label: 'Open field', ops: [] }],
    source: { q: 0, spec: mv('mv6'), E: 2, geom: 'point', ssd: 92, y: 12.5, width: 8, x: 0.01 }, sourceEdit: ['E'], edit: [[0.5, 7.5, 0, 25]], tools: ['iron', 'lead', 'copper', 'aluminium', 'pmma'],
    depth: { y0: 11.75, y1: 13.25, x0: 8 }, profile: { x: 18 }, instruments: ['profile', 'depth'], show: { iso: true, tracks: false }, target: 6000000,
    guide: 'A steel wedge in the air above the water surface (the surface is 8 cm into the bench, 100 cm from the source). The thick end removes more beam, so the isodoses tilt.',
    tries: ['Turn on the isodose lines. The wedge angle is the tilt of the isodose at 10 cm depth from the perpendicular to the axis.', 'Compare the central dose at 10 cm depth with and without the wedge, for the same number of histories. That ratio is the wedge factor.', 'Is the depth-dose curve under the wedge the same as the open one? The wedge hardens the beam.', 'Design your own: the build zone is the air above the phantom.'] });

  // ---------- magnetic fields ----------
  S.push({ id: 'bfield', group: 'Beams in magnetic fields', title: 'A photon beam in a magnetic field',
    blurb: 'Shorter build-up and a shifted, lopsided profile.',
    fill: 'water', variants: [{ key: 'b0', label: 'No field', ops: [] }, { key: 'b035', label: '0.35 T', ops: [['field', 0.35, 0, 40, 0, 25]] }, { key: 'b15', label: '1.5 T', ops: [['field', 1.5, 0, 40, 0, 25]] }],
    source: { q: 0, spec: mv('mv6'), E: 2, geom: 'point', ssd: 100, y: 12.5, width: 5, x: 0.01 }, sourceEdit: ['E', 'width'], tools: TISSUE,
    depth: { y0: 11.75, y1: 13.25, x0: 0, marks: [1, 5, 10] }, profile: { x: 10 }, instruments: ['depth', 'profile'], target: 6000000, show: { tracks: false },
    guide: 'The field points into the bench, at right angles to the beam, as in a machine that combines a linac with an MRI scanner. Photons ignore it. The electrons they set moving are turned by the Lorentz force between collisions, always the same way.',
    tries: ['Compare the depth of maximum with no field and with 1.5 T. Electrons travelling on arcs deposit their energy sooner.', 'Compare the profiles at 10 cm depth: the whole profile shifts sideways and the two penumbrae are no longer alike.', 'Radius of an electron’s path: r [cm] = p [MeV/c] ÷ (2.998 B [T]). For a 1 MeV electron (p = 1.42 MeV/c) at 1.5 T that is 3 mm in vacuum. Why does the dose shift by much less than that?'] });
  S.push({ id: 'ere', group: 'Beams in magnetic fields', title: 'The electron return effect',
    blurb: 'Electrons leaving tissue into air curve back and hit the surface they left.',
    fill: 'water', ops: [['mat', 'air', 12, 17, 0, 25]],
    variants: [{ key: 'b0', label: 'No field', ops: [] }, { key: 'b035', label: '0.35 T', ops: [['field', 0.35, 0, 40, 0, 25]] }, { key: 'b15', label: '1.5 T', ops: [['field', 1.5, 0, 40, 0, 25]] }],
    source: { q: 0, spec: mv('mv6'), E: 2, geom: 'point', ssd: 100, y: 12.5, width: 6, x: 0.01 }, sourceEdit: ['E', 'width'], tools: TISSUE,
    depth: { y0: 11.5, y1: 13.5, x0: 0, marks: [5, 11.75, 20] }, profile: { x: 11.75 }, instruments: ['depth', 'profile'], target: 8000000,
    guide: 'Water, a 5 cm air cavity, then water again. Without a field, electrons leaving the first block cross the air and carry on. In a field they travel on an arc in the air, where nothing stops them, and come back to the surface they left.',
    tries: ['Read the dose just before the cavity (11.75 cm) with no field, 0.35 T and 1.5 T. The rise at the exit surface is the electron return effect.', 'Watch the tracks in the air gap. In which direction do the electrons return, and what does that do to the profile at the surface?', 'At 0.35 T the arcs are wider than at 1.5 T. Shrink the cavity to 1 cm (paint water back in): does the effect survive at each field strength?', 'What happens on the far side of the cavity, where the beam re-enters water?'] });
  S.push({ id: 'orbits', group: 'Beams in magnetic fields', title: 'Orbits in vacuum',
    blurb: 'Check r = p ÷ (qB) by measuring circles.',
    fill: 'vacuum', ops: [['field', 0.5, 0, 40, 0, 25]], source: { q: -1, E: 3, geom: 'iso', x: 20, y: 12.5 }, sourceEdit: ['q', 'E', 'y'], world: { pt: false },
    instruments: ['ledger'], target: 2000, tools: ['vacuum', 'air', 'water', 'lead', 'collector'],
    guide: 'Electrons leaving a point in all directions, in vacuum, in a uniform field into the bench. Each travels on a circle whose radius depends only on its momentum and the field.',
    tries: ['Measure a circle’s diameter with the 1 cm grid and compare with r [cm] = p [MeV/c] ÷ (2.998 B [T]), where pc = √(T² + 2T × 0.511) MeV.', 'Switch to positrons, then to protons of 100 MeV. Which way do they turn, and how big is the circle?', 'Paint a region of 1.5 T next to one of 0.35 T and watch the radius change as particles cross.'] });

  // ---------- protons ----------
  S.push({ id: 'bragg', group: 'Proton beams', title: 'The Bragg peak',
    blurb: 'Range against energy, straggling, and the peak-to-entrance ratio.',
    fill: 'water', source: { q: 2, E: 150, geom: 'parallel', y: 12.5, width: 5, x: 0.01 }, sourceEdit: ['E', 'width'], tools: TISSUE,
    depth: { y0: 10.5, y1: 14.5, x0: 0 }, profile: { x: 14 }, instruments: ['depth', 'profile', 'ledger'], target: 200000,
    guide: 'Protons slow down almost continuously and nearly in a straight line, losing energy faster the slower they go. The result is a low entrance dose, a sharp peak, and nothing beyond it.',
    tries: ['Read the range (distal 80%) for 70, 150 and 230 MeV and compare with R ≈ 0.0022 × E<sup>1.77</sup> cm.', 'The fall-off from 80% to 20% widens with depth: range straggling is about 1% of the range.', 'The peak-to-entrance ratio falls as energy rises. Two reasons: straggling, and protons lost to nuclear reactions (about 1% per centimetre). The ledger shows the energy that goes to neutrons and gammas.', 'Look at the profile near the end of range: multiple scattering has widened the beam.'] });
  S.push({ id: 'pinsert', group: 'Proton beams', title: 'Range through bone and lung',
    blurb: 'Water-equivalent thickness, and why range is uncertain.',
    fill: 'water', variants: [{ key: 'none', label: 'Water only', ops: [] }, { key: 'bone', label: '2 cm bone', ops: [['mat', 'bone', 4, 6, 0, 25]] }, { key: 'lung', label: '6 cm lung', ops: [['mat', 'lung', 4, 10, 0, 25]] }, { key: 'half', label: 'Bone across half the beam', ops: [['mat', 'bone', 4, 6, 12.5, 25]] }],
    source: { q: 2, E: 150, geom: 'parallel', y: 12.5, width: 5, x: 0.01 }, sourceEdit: ['E'], tools: TISSUE,
    depth: { y0: 10.5, y1: 14.5, x0: 0 }, profile: { x: 15 }, instruments: ['depth', 'profile'], target: 200000,
    guide: 'A slab in the path changes where the protons stop. The shift is the slab’s thickness times (its stopping power relative to water − 1).',
    tries: ['Measure the range with 2 cm of bone and with 6 cm of lung. Work out the relative stopping power of each from the shift.', 'With bone across half the beam the two halves stop at different depths: one beam, two Bragg peaks. This is why a density change along the edge of a proton field matters.', 'In treatment planning the stopping power comes from CT numbers, with an uncertainty of a few percent. What does 3.5% of this range amount to?'] });

  // ---------- detectors ----------
  S.push({ id: 'crystal', group: 'Detectors', title: 'A scintillation spectrometer',
    blurb: 'Photopeak, Compton edge and escape peaks in a pulse-height spectrum.',
    ops: [['mat', 'crystal', 14, 19, 10, 15]], source: { q: 0, E: 0.662, geom: 'pencil', width: 0.5, y: 12.5 }, sourceEdit: ['E'], tools: ['crystal', 'detector', 'lead', 'water', 'air'],
    instruments: ['pulse', 'ledger'], target: 200000,
    guide: 'A dense crystal (bismuth germanate) in the beam. The chart counts how much energy each photon left in it. Photons that are fully absorbed make the full-energy peak; those that scatter once and leave make the Compton continuum below it.',
    tries: ['Find the Compton edge. For 662 keV the most a single Compton scatter can give the electron is 478 keV.', 'Set 2 MeV and then 6 MeV. Peaks appear 0.511 and 1.022 MeV below the full energy. Where do they come from?', 'Swap the crystal for plastic detector (low Z). What happens to the full-energy peak, and why?'] });
  S.push({ id: 'shower', group: 'Detectors', title: 'A shower in lead',
    blurb: 'Bremsstrahlung and pair production feeding each other.',
    ops: [['mat', 'lead', 12, 22, 5, 20]], source: { q: -1, E: 20, geom: 'pencil', width: 0.5, y: 12.5 }, sourceEdit: ['q', 'E'], tools: SHIELD.concat(['collector']),
    instruments: ['ledger', 'regions'], target: 30000,
    guide: 'A 20 MeV electron in lead radiates most of its energy as photons. Those photons make electron-positron pairs, which radiate again. Colours: electrons cyan, positrons pink, photons amber.',
    tries: ['How much of the beam energy leaves the block? Swap lead for water of the same thickness.', 'The energy at which radiation losses equal collision losses is roughly 800 ÷ Z MeV: about 10 MeV in lead, 100 MeV in water.'] });

  // ---------- shielding ----------
  S.push({ id: 'tvl', group: 'Shielding', title: 'Tenth-value layers',
    blurb: 'Broad-beam transmission of a megavoltage beam through a barrier.',
    world: { mirrorY: true }, ops: [['mat', 'collector', 39, 40, 0, 25]], regions: [{ id: 3, name: 'beyond the barrier' }],
    variants: [0, 5, 10, 15, 20, 25, 30].map(t => ({ key: 't' + t, label: t ? t + ' cm' : 'Open', ops: t ? [['mat', 'iron', 5, 5 + t, 0, 25]] : [] })),
    source: { q: 0, spec: mv('mv6'), E: 2, geom: 'parallel', y: 12.5, width: 25, x: 0.01 }, sourceEdit: ['E'], edit: [[2, 38, 0, 25]], tools: SHIELD, magnets: null,
    instruments: ['regions', 'spectrum'], target: 2000000, show: { tracks: false },
    guide: 'An infinitely wide beam on a steel barrier, and a counter that collects everything that comes through. Each thickness is a separate run.',
    tries: ['Record the share of beam energy transmitted for each thickness and plot its logarithm against thickness.', 'The first tenth-value layer is thicker or thinner than the later ones? NCRP 151 quotes a first and an equilibrium value for this reason.', 'Rebuild the barrier in concrete (density 2.3 g/cm³ here) or lead. Do the tenth-value layers scale with density?'] });

  // ---------- free ----------
  S.push({ id: 'free', group: 'Free bench', title: 'Free bench',
    blurb: 'An empty bench, every material and every source.',
    source: { q: 0, E: 6, geom: 'parallel', y: 12.5, width: 2, x: 0.01 }, depth: { y0: 10.5, y1: 14.5, x0: 0 }, profile: { x: 10 },
    instruments: ['regions', 'depth', 'profile', 'ledger'], target: 300000,
    guide: 'Build anything. Paint “detector” to measure dose in plastic, “collector” to count everything that arrives somewhere, and “crystal” for a spectrometer. The depth curve is taken along the dashed band.',
    tries: ['A water tank with a lead brick in it, and a detector in the shadow.', 'A magnet that bends a 6 MeV electron beam through 90 degrees. What field and what size?', 'A range shifter for a proton beam.'] });
  BL.SCENES = S;
  BL.sceneById = id => S.find(s => s.id === id);
  // A scene with one of its variants applied.
  BL.resolveScene = function (sc, vkey) {
    if (!sc.variants) return sc;
    const v = sc.variants.find(x => x.key === vkey) || sc.variants[0];
    return Object.assign({}, sc, { ops: (sc.ops || []).concat(v.ops || []), source: Object.assign({}, sc.source, v.source || {}), world: Object.assign({}, sc.world || {}, v.world || {}), variant: v.key });
  };

  // ---------- the bench view: a workbench ----------
  BL.registerBenchPresets = function () { BL.addPresets('bench', (BL.SCENES || []).map(s => ({ id: s.id, title: s.title }))); };
  BL.registerBenchPresets();
  const LIMITS = 'The bench is a two-dimensional slice through an experiment that is uniform in the third direction, with three-dimensional particle directions: at 10 cm depth a strip of photons scatters like a square field about 1.7 times its width with cobalt-60 and 6 MV, and 1.4 to 1.6 times at 18 MV (see D-05 in the Validation centre). Scattering without energy loss (coherent or Rayleigh scattering) is sampled as a change of direction with no energy transfer, but its angles are approximate because atomic form factors are not carried. Fluorescence is not followed, so in heavy elements the energy absorbed near an interaction is too high: the K X-ray stays where the photon was absorbed. The size of that excess has not been remeasured since coherent scattering was added. Bremsstrahlung photons, and the electron and positron of a pair, leave on one fixed cone instead of the real angular spread. Electron backscatter may be low: for 1 MeV electrons on a thick slab the engine gives 0.009, 0.062, 0.181 and 0.37 backscattered electrons per electron on graphite, aluminium, copper and lead, and these have not been compared with a published table. Electron and proton physics is otherwise approximate; the Data page gives the rest. Doses are per source particle; uncertainties are one standard deviation from the spread between batches of histories.';
  const ABOUT = () => [
    h('p', { text: 'Every particle is followed from the source through the materials you can see, one interaction at a time. The coloured tracks are those histories: amber photons, cyan electrons, pink positrons, violet protons. The colour wash is the energy they leave in each cell, shown as a share of the largest value (on the logarithmic scale it spans three decades), so the faint outer regions are readable too; the isodose lines are at 90, 70, 50, 30 and 10% of that maximum.' }),
    h('p', { text: 'Press Run for a full measurement: the instruments below the picture fill in as histories accumulate and their shaded bands narrow roughly with the square root of the count. The live preview only gives a first impression. To compare with your own measurement, load a table of depth or position and dose into the depth or profile panel: the same analysis is run on both curves and the difference is shown.' }),
    h('p', { text: 'Materials and their densities are in the build tools; the engine’s cross-sections are from published tables, listed on the Data page.' })];

  // ---------- missions and predictions (wave 3) ----------
  // Each finished run is summarised (snapshot) and kept for the session; a mission rule reads the runs and says when the goal is met.
  const SES = BL.benchSession = { runs: [] };
  const RULES = {}, PREDICT = BL.benchPredict = {};
  function rowThick(bench, test) {
    const W = bench.W, iy = Math.min(W.ny - 1, Math.max(0, Math.floor((bench.src.y || 0) / W.h)));
    let n = 0;
    for (let ix = 0; ix < W.nx; ix++) if (test(BL.B.MATS[W.mat[iy * W.nx + ix]])) n++;
    return n * W.h;
  }
  BL.benchSnapshot = function (bench) {
    const W = bench.W, sc = bench.scene, B = BL.B, e = BL.sourceEnergy(bench.src);
    const r = { scene: sc.id, variant: sc.variant || null, q: bench.src.q, E: bench.src.E, spec: bench.src.spec || null, Emean: e.mean, n: W.nPrim, reg: {}, depth: null, meanE3: NaN,
      mass: rowThick(bench, m => !m.ideal && m.rho >= 0.5), src: bench.src.spec || ('E' + bench.src.E) };
    const seen = new Uint8Array(16);
    for (let i = 0; i < W.reg.length; i++) seen[W.reg[i]] = 1;
    for (let k = 1; k <= B.NREG; k++) if (seen[k]) { const a = bench.regionReading(k); r.reg[k] = { share: a.share, rel: a.rel, dose: a.dose, mass: a.mass }; }
    if (r.reg[3] && W.cspec) { const s = bench.collectorSpectrum(3); r.meanE3 = s.nPhoton > 50 ? s.meanPhoton : NaN; }
    if (sc.depth && W.nPrim > 3000 && BL.benchOwn) { const c = bench.depthCurve(), D = BL.benchOwn.depthRows(c.dose, bench.src.q, sc, true); r.depth = {}; for (const row of D.rows) r.depth[row.key] = row.v; }
    return r;
  };
  function keep(rec) {
    const key = rec.scene + '|' + rec.variant + '|' + rec.src, i = SES.runs.findIndex(x => x.scene + '|' + x.variant + '|' + x.src === key);
    if (i >= 0) SES.runs.splice(i, 1);
    SES.runs.push(rec);
    if (SES.runs.length > 80) SES.runs.shift();
  }
  const last = (scene, variant) => { for (let i = SES.runs.length - 1; i >= 0; i--) { const x = SES.runs[i]; if (x.scene === scene && (variant === undefined || x.variant === variant)) return x; } return null; };
  BL.benchLast = last;
  BL.benchMission = function (def, rule, predict) {
    def.section = 'bench';
    BL.s2.mission(def); RULES[def.id] = rule;
    if (predict) PREDICT[def.preset] = predict;
  };
  // run the rules on the session so far (called after every finished run; tests call it too)
  BL.benchEvaluate = function (rec) {
    if (!SES.runs.includes(rec)) keep(rec);
    for (const id of Object.keys(RULES)) {
      let r = null;
      try { r = RULES[id](rec, SES.runs); } catch (e) { r = null; }
      if (r && r.stars >= 1) BL.s2.done(id, { stars: Math.min(3, r.stars), value: r.value, unit: r.unit, note: r.note });
    }
  };
  const share3 = x => (x && x.reg[3] && x.reg[3].rel < 0.2 ? x.reg[3].share : NaN);
  const ok3 = x => !!x && x.n >= 150000 && isFinite(share3(x));
  BL.benchMission({ id: 'bench-shield10', title: 'Stop 90% of the beam', level: 1, preset: 'atten',
    goal: 'Build a barrier across the 662 keV beam so that less than 10% of its energy reaches the collector, then press Run for a full measurement.',
    steps: ['Paint a slab across the beam', 'Press Run', 'Read the collector share'],
    hint: 'Transmission is exp(−μx), so you need μx above 2.3. A denser metal reaches it in less thickness: lead is 11.3 g/cm³, tungsten 19.3.',
    learn: 'Transmission falls exponentially with thickness, so ten times less beam needs about 3.3 half-value layers; a denser, higher-Z metal gets there in a thinner slab.',
    stars: ['Under 10% transmitted', 'With 2.5 cm or less of metal', 'With 1.3 cm or less: a dense metal'] },
  rec => {
    if (rec.scene !== 'atten' || rec.n < 100000 || !isFinite(share3(rec)) || share3(rec) >= 0.10) return null;
    return { stars: BL.s2.stars([true, rec.mass <= 2.5 + 1e-6, rec.mass <= 1.3 + 1e-6]), value: 100 * share3(rec), unit: '% transmitted', note: fmt.fix(rec.mass, 2) + ' cm of material along the beam' };
  }, { opts: { id: 'bench-atten', prompt: 'Predict the share of the beam energy that reaches the collector through the 1 cm lead slab (662 keV).', unit: '%', tolerance: 0.3, relative: true },
    when: rec => rec.scene === 'atten' && rec.n >= 100000 && isFinite(share3(rec)), actual: rec => 100 * share3(rec) });
  BL.benchMission({ id: 'bench-buildup', title: 'Let the scatter in', level: 2, preset: 'broad',
    goal: 'Run the narrow and the broad arrangement with the water slab in place, and find how much more of the beam reaches the collector when scattered photons are let in.',
    steps: ['Run the narrow beam', 'Switch to the broad beam and run it', 'Compare the two collector shares'],
    hint: 'The ratio of the broad to the narrow transmission is the build-up factor.',
    learn: 'Shielding calculated from narrow-beam attenuation alone is too thin for a wide beam: scattered photons add a build-up factor that grows with thickness and with the energy range where Compton scatter dominates.',
    stars: ['Both arrangements run with the slab', 'Build-up factor above 1.3', 'Above 1.3 with a slab of 15 cm or more'] },
  (rec, runs) => {
    const n = last('broad', 'narrow'), b = last('broad', 'broad');
    if (!ok3(n) || !ok3(b) || n.mass < 1 || b.mass < 1) return null;
    const ratio = share3(b) / share3(n), thick = Math.min(n.mass, b.mass);
    return { stars: BL.s2.stars([true, ratio >= 1.3, ratio >= 1.3 && thick >= 15]), value: ratio, unit: '× build-up', note: 'a slab of ' + fmt.fix(thick, 1) + ' cm' };
  }, { opts: { id: 'bench-broad', prompt: 'Predict the build-up factor: broad-beam transmission divided by narrow-beam transmission through the 10 cm water slab at 1.25 MeV.', unit: '×', tolerance: 0.25, relative: true },
    when: rec => rec.scene === 'broad' && ok3(last('broad', 'narrow')) && ok3(last('broad', 'broad')), actual: () => share3(last('broad', 'broad')) / share3(last('broad', 'narrow')) });
  BL.benchMission({ id: 'bench-harden', title: 'Harden the beam', level: 2, preset: 'harden',
    goal: 'Run the open 6 MV beam and then one or two copper filters, and compare the mean photon energy at the collector.',
    steps: ['Run with no filter', 'Choose a copper variant and run', 'Compare the mean energies'],
    hint: 'Use the variant buttons above the picture. The spectrum panel gives the mean energy.',
    learn: 'A filter removes soft photons first, so the transmitted beam has a higher mean energy and its next half-value layer is thicker than its first.',
    stars: ['Two runs compared', 'All three runs', 'The mean energy rises with every filter'] },
  () => {
    const v = ['open', 'cu2', 'cu6'].map(k => last('harden', k)).filter(x => x && x.n >= 150000 && isFinite(x.meanE3));
    if (v.length < 2) return null;
    const mono = v.length === 3 && v[0].meanE3 < v[1].meanE3 && v[1].meanE3 < v[2].meanE3;
    return { stars: BL.s2.stars([true, v.length === 3, mono]), value: v[v.length - 1].meanE3 - v[0].meanE3, unit: 'MeV rise', note: 'mean photon energy ' + fmt.fix(v[0].meanE3, 2) + ' to ' + fmt.fix(v[v.length - 1].meanE3, 2) + ' MeV' };
  });
  BL.benchMission({ id: 'bench-edepth', title: 'Test the electron rules of thumb', level: 2, preset: 'edepth',
    goal: 'Measure the practical range of electron beams at two or more energies (change the Energy control between runs) and find the centimetres per MeV.',
    steps: ['Run the beam', 'Change the energy and run again', 'Read the practical range each time'],
    hint: 'The practical range R_p is in the depth panel. A common rule is R_p ≈ E/2 in cm.',
    learn: 'Electrons lose about 2 MeV per centimetre of water, so the practical range in centimetres is close to half the energy in MeV, and R90 and R80 follow E/4 and E/3.',
    stars: ['Two energies measured', 'Three energies', 'Four energies'] },
  () => {
    const m = {};
    SES.runs.forEach(x => { if (x.scene === 'edepth' && x.q === -1 && x.n >= 100000 && x.depth && isFinite(x.depth.rp)) m[x.E] = x.depth.rp; });
    const es = Object.keys(m);
    if (es.length < 2) return null;
    const ratio = es.reduce((s, e) => s + m[e] / +e, 0) / es.length;
    return { stars: BL.s2.stars([true, es.length >= 3, es.length >= 4]), value: ratio, unit: 'cm per MeV', note: es.length + ' energies' };
  });
  BL.benchMission({ id: 'bench-bragg', title: 'Land the peak at 12 cm', level: 2, preset: 'bragg',
    goal: 'Make the distal 80% range of the proton beam 12 cm (within 1 cm) by changing the energy or by painting a range shifter into the beam, then press Run.',
    steps: ['Choose an energy or paint a slab in the path', 'Press Run', 'Read the range (distal 80%)'],
    hint: 'Plastic or bone in front of the beam shortens the range by the slab thickness times its stopping power relative to water, minus one.',
    learn: 'Range is set by the energy and by the water-equivalent thickness of everything in the way, which is why treatment planning needs the stopping power of each tissue.',
    stars: ['Within 1 cm of 12 cm', 'Within 0.5 cm', 'Within 0.25 cm'] },
  rec => {
    if (!(rec.scene === 'bragg' || rec.scene === 'pinsert') || rec.q !== 2 || rec.n < 100000 || !rec.depth || !isFinite(rec.depth.r80)) return null;
    const d = Math.abs(rec.depth.r80 - 12);
    return d <= 1 ? { stars: BL.s2.stars([true, d <= 0.5, d <= 0.25]), value: rec.depth.r80, unit: 'cm', note: 'distal 80% range' } : null;
  }, { opts: { id: 'bench-bragg-r', prompt: 'Predict the range (distal 80%) of the 150 MeV proton beam in water.', unit: 'cm', tolerance: 0.1, relative: true },
    when: rec => rec.scene === 'bragg' && rec.q === 2 && rec.n >= 100000 && rec.depth && isFinite(rec.depth.r80), actual: rec => rec.depth.r80 });
  BL.benchMission({ id: 'bench-pdd', title: 'Rank the beam energies', level: 1, preset: 'pdd',
    goal: 'Run two or more different photon beams (Source energy control) and show that the higher the energy, the more dose at 10 cm depth.',
    steps: ['Run the 6 MV beam', 'Change the energy or spectrum and run again', 'Compare the dose at 10 cm'],
    hint: 'A full run is a few million histories: a minute or two. The depth panel lists the dose at 10 cm.',
    learn: 'A more penetrating beam has a deeper dose maximum and more dose at 10 cm depth: percentage depth dose at 10 cm is a beam-quality index.',
    stars: ['Two beams run', 'Dose at 10 cm rises with energy', 'Three beams in the right order'] },
  () => {
    const m = {};
    SES.runs.forEach(x => { if (x.scene === 'pdd' && x.q === 0 && x.n >= 300000 && x.depth && isFinite(x.depth.d10)) m[x.src] = x; });
    const v = Object.keys(m).map(k => m[k]).sort((a, b) => a.Emean - b.Emean);
    if (v.length < 2) return null;
    let mono = true; for (let i = 1; i < v.length; i++) if (!(v[i].depth.d10 > v[i - 1].depth.d10)) mono = false;
    return { stars: BL.s2.stars([true, mono, mono && v.length >= 3]), value: v[v.length - 1].depth.d10, unit: '% at 10 cm', note: v.length + ' beams' };
  }, { opts: { id: 'bench-pdd10', prompt: 'Predict the dose at 10 cm depth for this beam, as a percentage of the maximum.', unit: '%', tolerance: 0.08, relative: true },
    when: rec => rec.scene === 'pdd' && rec.q === 0 && rec.n >= 300000 && rec.depth && isFinite(rec.depth.d10), actual: rec => rec.depth.d10 });
  BL.benchMission({ id: 'bench-ere', title: 'Catch the returning electrons', level: 3, preset: 'ere',
    goal: 'Run the cavity experiment with no field and with 1.5 T, and show that the dose just before the cavity rises when the field is on.',
    steps: ['Run with no field', 'Choose 1.5 T and run', 'Compare the dose at 11.75 cm'],
    hint: 'The depth panel has a row for the dose at 11.75 cm: the exit surface of the first block.',
    learn: 'In a magnetic field, electrons leaving tissue into air are turned round and re-enter the surface they left, so the exit dose rises: the electron return effect.',
    stars: ['Both runs done', 'Exit dose up by 5 points or more', 'Up by 10 points or more'] },
  () => {
    const a = last('ere', 'b0'), b = last('ere', 'b15');
    if (!a || !b || a.n < 500000 || b.n < 500000 || !a.depth || !b.depth || !isFinite(a.depth['d11.75']) || !isFinite(b.depth['d11.75'])) return null;
    const rise = b.depth['d11.75'] - a.depth['d11.75'];
    return { stars: BL.s2.stars([true, rise >= 5, rise >= 10]), value: rise, unit: 'points of the maximum', note: 'dose at the exit surface of the first block' };
  });

  // a short first thing to do on each experiment
  const TRY = { atten: 'Press Run: the collector reads the beam that gets through the lead. Then rub out the slab and run again.', broad: 'Press Run with the narrow beam, then switch to Broad beam and run again.', harden: 'Press Run on the open beam, then pick 2 cm copper and run again.',
    edepth: 'Press Run and read R90, R50 and the practical range in the depth panel.', bragg: 'Press Run and find the sharp peak. Then paint a slab of bone in the path.', pdd: 'Press Run: a few million histories give a smooth depth-dose curve.', ere: 'Pick 1.5 T above the picture and press Run: watch the tracks bend back in the air.',
    tvl: 'Pick 10 cm and press Run, then try the other thicknesses.', free: 'Paint a lead brick, press Run and look at the shadow.' };

  let cleanup = [];
  BL.views.bench = {
    enter(root, arg) {
      const bench = BL.bench, saved = BL.store.get('lab', {}), U = BL.ui;
      BL.registerBenchPresets();
      const sc = BL.sceneById(arg) || BL.sceneById(saved.scene) || BL.sceneById('pdd');
      let vkey = (saved.variants || {})[sc.id];
      // the experiment picker and the variants sit on top of the workbench
      const groups = [], gi = {};
      for (const s of BL.SCENES) { let g = gi[s.group]; if (!g) { g = gi[s.group] = { group: s.group, items: [] }; groups.push(g); } g.items.push([s.id, s.title]); }
      const picker = U.select({ id: 'scene-select', label: 'Experiment', items: groups, value: sc.id, onChange: v => BL.go('bench-' + v) });
      const variantBox = h('div', { id: 'bench-variants', class: 'bench-variants' });
      const wb = U.workbench({ id: 'bench', eyebrow: sc.group, title: sc.title, purpose: sc.blurb || 'A Monte Carlo experiment: build it, fire the beam, measure.', stageTitle: 'Monte Carlo bench', actions: [picker, variantBox], limits: LIMITS, about: ABOUT(), railTitle: 'Source and build' });
      BL.calmL2.setup(wb);
      root.appendChild(wb.root);
      // rail: the source, then the build tools
      const srcG = U.group('Source', [], { id: 'bench-g-source', collapsible: true, open: true }), buildG = U.group('Build', [], { id: 'bench-g-build', collapsible: true, open: false });
      const shapeG = U.group('Shape and undo', [], { id: 'bench-g-shape', collapsible: true, open: false });
      wb.rail.appendChild(srcG); wb.rail.appendChild(buildG); wb.rail.appendChild(shapeG);
      // the picture and its toolbar
      bench.mount(wb.stage, { toolbar: wb.toolbar, footHost: wb.stageEl, wb: wb, counters: false, under: true,         // the read-out strip shows the counts; a flat scene has its curve under it
        doneText: () => { const pk = bench.peakDose(); return 'Run finished: ' + fmt.int(bench.W.nPrim) + ' histories' + (isFinite(pk) ? '; peak dose ' + fmt.sig(pk, 3) + ' pGy per particle.' : '.'); } });
      BL.calmL2.tidy(wb, 'bench', { ids: ['bench-clear', 'bench-png'] });       // Run stays first; resetting the counts and saving the picture go to More
      // tiles: what the run has done
      const tN = U.tile({ id: 'bench-tile-n', label: 'Histories' }), tL = U.tile({ id: 'bench-tile-lead', label: 'Result' }), tP = U.tile({ id: 'bench-tile-peak', label: 'Peak dose', unit: 'pGy', help: 'The largest dose in any cell, per source particle: 100% on the colour bar.' }), tS = U.tile({ id: 'bench-tile-src', label: 'Source' });
      wb.strip.set([tL, tN, tP, tS], { lead: 0 });
      // the scene's own number stands first: the panel that measures it hands it over
      const leadLabel = tL.querySelector('#bench-tile-lead-label');
      // before a full run it is an estimate, and the small line says so (one that comes with its uncertainty says it by that)
      let head = null;
      function lead(x) {
        if (x) head = x; else if (!(x = head)) return;
        const early = !x.sure && /\d/.test(x.value) && bench.W.nPrim < ((bench.scene && bench.scene.target) || 500000);
        if (leadLabel.textContent !== x.label) leadLabel.textContent = x.label;
        tL.update({ value: x.value, unit: x.unit, sub: early ? 'still settling' + (bench.running ? '' : ': press Run') : x.sub || 'this experiment’s main result' });
      }
      function tiles() {
        const W = bench.W; if (!W) return;
        const e = BL.sourceEnergy(bench.src), pk = bench.peakDose();
        tN.update({ value: fmt.int(W.nPrim), sub: bench.scene && bench.scene.target ? 'a full run adds ' + fmt.count(bench.scene.target) : '' });
        tP.update({ value: isFinite(pk) ? fmt.sig(pk, 3) : '–', sub: 'per source particle' });
        tS.update({ value: BL.QNAME[String(bench.src.q)], sub: bench.src.spec ? BL.SPECTRA[bench.src.spec].name + ', mean ' + fmt.fix(e.mean, 2) + ' MeV' : fmt.energy(bench.src.E) });
      }
      const offT = [bench.on('update', tiles), bench.on('state', tiles), bench.on('state', () => lead()), bench.on('scene', tiles)];
      // the guide, as a reading panel
      const guide = U.panel('Guide', [h('p', { class: 'prose', html: sc.guide }), h('h4', { class: 'bench-h4', text: 'Things to try' }), h('ol', { class: 'prose' }, (sc.tries || []).map(x => h('li', { html: x }))),
        h('p', { class: 'small dim', text: 'Press Run for a full measurement. The live preview only gives a first impression.' })], { id: 'bench-notes', span: 'all' });
      wb.panels.appendChild(guide);
      const instr = h('div', { class: 'wb-slot', id: 'bench-instruments' });
      wb.panels.appendChild(instr);
      // wave 3: one line saying what to do first, a prediction on the key number, and the missions' hook on a finished run
      try {
        const tt = sc.try || TRY[sc.id] || 'Press Run for a full measurement, then read the results under the picture. The beam is already live.';
        BL.calmL2.hint(wb, 'bench-try', tt.charAt(0).toLowerCase() + tt.slice(1));
      } catch (e) { /* the page works without the line */ }
      const pd = PREDICT[sc.id];
      const pred = pd && BL.s2 ? BL.s2.predict(pd.opts) : null;
      if (pred && pred.el) { pred.el.id = pred.el.id || 'bench-predict'; guide.querySelector('.body').appendChild(pred.el); }
      const mineIds = BL.s2 ? BL.s2.defs.filter(d => d.section === 'bench' && d.preset === sc.id).map(d => d.id) : [];
      const tick = i => mineIds.forEach(id => BL.s2.step(id, i));
      const offSteps = [bench.on('edit', () => tick(0)), bench.on('state', () => { if (bench.running) { tick(0); tick(1); } })];
      const offDone = bench.on('done', () => {
        if (!bench.W || !bench.scene || bench.scene.id !== sc.id) return;
        tick(0); tick(1); tick(2);
        const rec = BL.benchSnapshot(bench);
        keep(rec);
        if (pred && pd.when(rec, SES.runs)) { let a = NaN; try { a = pd.actual(rec, SES.runs); } catch (e) { a = NaN; } pred.reveal(a); }
        BL.benchEvaluate(rec);
      });

      let offInstr = null, offSrc = null, offBuild = null;
      function load(vk) {
        vkey = vk;
        const eff = BL.resolveScene(sc, vk);
        if (offInstr) offInstr();
        bench.profileX = undefined;
        bench.load(eff);
        offInstr = BL.instruments(bench, instr, eff.instruments, lead);
        BL.clear(variantBox);
        if (sc.variants) variantBox.appendChild(U.seg({ id: 'seg-variant', label: 'Variant', items: sc.variants.map(v => [v.key, v.label]), value: eff.variant, size: 'small', onChange: k => load(k) }));
        const st = BL.store.get('lab', {});
        BL.store.set('lab', Object.assign({}, st, { scene: sc.id, variants: Object.assign({}, st.variants || {}, { [sc.id]: eff.variant }) }));
        tiles();
      }
      let releaseReplay = null;
      cleanup = [() => { try { if (releaseReplay) releaseReplay(); } catch (e) { console.warn('History replay did not release cleanly', e); } offDone(); for (const f of offSteps) f(); for (const f of offT) f(); if (offSrc) offSrc(); if (offBuild) offBuild(); if (offInstr) offInstr(); bench.unmount(); }];
      load(vkey);
      releaseReplay = BL.visual && BL.visual.benchReplay ? BL.visual.benchReplay(bench) : null;
      offSrc = BL.sourcePanel(bench, srcG.body); offBuild = BL.buildPanel(bench, buildG.body, shapeG.body);
    },
    leave() { for (const f of cleanup) f(); cleanup = []; },
  };
})();
