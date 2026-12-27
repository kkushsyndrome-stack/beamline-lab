/* Beamline Lab assignments: measure something on the bench, enter it, and have it checked against the engine's
 * own answer. A step is { k: 'num', q, unit, ans: number or v => number, tol, abs, why } or { k: 'text', q, model }.
 * A function for ans receives the numbers already entered, so a step can depend on the candidate's own readings. */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt, B = BL.B;
  // Reference answers from tools/truth.mjs: the same experiments at high statistics, read with the same instruments.
  const T = { lead1: 30.6, dmaxCo: 0.67, betaCo: 1.004, gCo: 0.22, dmax18: 4.1, g18: 2.0, dmax6: 1.65, d10: 66.3, r2010: 0.576, d10ssd80: 65.2, r50e9: 3.75, rpe9: 4.41, r90e9: 3.07, spr18: 1.089,
    r150: 15.74, rBone: 14.38, rLung: 20.21, ere0: 57.4, ere15: 75.3, t10: 9.67, t20: 0.864, t30: 0.08, flatOut: 18.7, flatIn: 5.3, meanAxis: 1.68 };
  const muLead = B.MATS[BL.ID.lead].muRho(0.662) * 11.35, cohLead = B.MATS[BL.ID.lead].cohRho(0.662) * 11.35;   // per cm: all interactions, and the coherent part of them
  const A = [];
  A.push({ id: 'hvl', title: 'Measure an attenuation coefficient', module: 'photons', time: '15 minutes', open: ['bench-atten', 'Narrow-beam attenuation'],
    brief: 'Use the narrow-beam bench with 662 keV photons to measure the transmission of 1 cm of lead, and from it the attenuation coefficient and half-value layer. Run at least 200,000 histories for each reading.',
    steps: [
      { k: 'num', q: 'Erase the slab and run the beam. What share of the beam energy reaches the collector with nothing in the way?', unit: '%', ans: 100, tol: 0.01, why: 'With nothing but 40 cm of air in the way, almost all of it: air removes well under 1% at this energy.' },
      { k: 'num', q: 'Put the 1 cm lead slab back (“Put it back” in the Build tools) and run again. What share reaches the collector now?', unit: '%', ans: T.lead1, tol: 0.035, why: 'About ' + T.lead1 + '% on this bench. The table gives e<sup>−μx</sup> = ' + fmt.fix(100 * Math.exp(-muLead), 1) + '%. The rest are photons that scattered coherently in the lead: they keep their energy, turn only a little, and still reach the collector.' },
      { k: 'num', q: 'From your two readings, what is the linear attenuation coefficient of lead at 662 keV?', unit: 'cm⁻¹', ans: v => -Math.log(v[1] / v[0]) / 1, tol: 0.015, why: 'μ = −ln(T)/x with T the ratio of your two readings and x = 1 cm. The table value is ' + fmt.fix(muLead, 3) + ' cm⁻¹ with coherent scattering and ' + fmt.fix(muLead - cohLead, 3) + ' cm⁻¹ without it. This collector still sees the coherently scattered photons, so you measure the second.' },
      { k: 'num', q: 'And the half-value layer?', unit: 'cm', ans: v => Math.LN2 / v[2], tol: 0.015, why: 'HVL = ln 2 ÷ μ. About ' + fmt.fix(Math.LN2 / (muLead - cohLead), 2) + ' cm here; the full coefficient of the table gives ' + fmt.fix(Math.LN2 / muLead, 2) + ' cm. A beam of this energy is why caesium-137 sources need centimetres of lead.' },
      { k: 'num', q: 'What is the mass attenuation coefficient, given the density of lead as 11.35 g/cm³?', unit: 'cm²/g', ans: v => v[2] / 11.35, tol: 0.015, why: 'μ/ρ = μ ÷ ρ. NIST gives 0.125 cm²/g at 600 keV and 0.0887 at 800 keV; yours should fall between.' },
      { k: 'text', q: 'Why must the beam be narrow and the detector small and far away? What would a wide beam and a large detector close behind the slab have measured instead?', model: 'The coefficient describes removal of photons from the primary beam by any interaction. A scattered photon has been removed, so it must not be counted. A narrow beam irradiates little material that could scatter towards the detector, and a small distant detector subtends a small angle to what scatter there is. A broad beam with a close, wide detector also collects scattered photons, so the transmission is higher than e<sup>−μx</sup> by the build-up factor, and the apparent coefficient is too low. That broad-beam transmission is the right quantity for shielding, not for tabulating μ.' }] });
  A.push({ id: 'buildup', title: 'Kerma, dose and the build-up region', module: 'kerma', time: '20 minutes', open: ['bench-kerma', 'Kerma and dose in the build-up region'],
    brief: 'Use the kerma bench to find where dose reaches its maximum, how it then relates to collision kerma, and how much of the kerma is radiated away. Run 3 million histories or more for each beam.',
    steps: [
      { k: 'num', q: 'Cobalt-60: at what depth is the dose maximum?', unit: 'cm', ans: T.dmaxCo, abs: 0.2, why: 'About ' + T.dmaxCo + ' cm on this bench; 0.5 cm is the textbook value. It is roughly the range of the most energetic electrons the beam sets moving.' },
      { k: 'num', q: 'Cobalt-60: what is the ratio of dose to collision kerma at 10 cm depth?', unit: '', ans: T.betaCo, abs: 0.012, why: 'β ≈ ' + T.betaCo + ' here; about 1.005 is the accepted value. Dose exceeds collision kerma because the electrons depositing dose at a point were set moving a little upstream, where the photon beam was stronger.' },
      { k: 'num', q: 'Switch to the 18 MV beam. At what depth is the dose maximum now?', unit: 'cm', ans: T.dmax18, abs: 0.6, why: 'About ' + T.dmax18 + ' cm for this infinitely wide parallel beam. A clinical 18 MV beam has its maximum nearer 3.5 cm: there the inverse-square fall-off and electrons from the head pull the maximum towards the surface.' },
      { k: 'num', q: '18 MV: what share of the kerma is radiated away as bremsstrahlung at 10 cm depth?', unit: '%', ans: T.g18, abs: 0.6, why: 'About ' + T.g18 + '% here, against ' + T.gCo + '% for cobalt-60. Faster electrons radiate more: the radiative share of the stopping power grows roughly in proportion to energy.' },
      { k: 'text', q: 'Paint a 2 cm slab of bone across the 18 MV beam at about 5 cm depth and run it. Describe what kerma and dose each do at the two faces of the slab, and why they differ.', model: 'Kerma per gram changes abruptly at each face, because it depends on the local mass energy-transfer coefficient: bone has slightly fewer electrons per gram, so at megavoltage energies its kerma is a few percent lower than that of water in the same photon fluence (pair production in calcium and phosphorus partly offsets this at 18 MV). Dose cannot change abruptly, because it is deposited by electrons set in motion over the preceding centimetre or more: just inside the bone the electrons still mostly come from water, and just beyond it they mostly come from bone. Dose therefore changes smoothly over about one electron range on each side of an interface, and the two quantities come back together only where equilibrium is re-established.' }] });
  A.push({ id: 'pdd', title: 'Beam quality of a 6 MV beam', module: 'xbeams', time: '25 minutes', open: ['bench-pdd', 'Depth dose and profiles'],
    brief: 'Characterise the 6 MV beam on the depth-dose bench as you would at commissioning: depth of maximum, dose at 10 cm, and the beam quality index. Use the 5 cm strip (its scatter is that of about 8.5 × 8.5 cm²), 100 cm from the source, and run 6 million histories.',
    steps: [
      { k: 'num', q: 'What is the depth of maximum dose?', unit: 'cm', ans: T.dmax6, abs: 0.35, why: 'About ' + T.dmax6 + ' cm here; 1.5 cm is the nominal value for 6 MV.' },
      { k: 'num', q: 'What is the dose at 10 cm, as a percentage of the maximum?', unit: '%', ans: T.d10, abs: 1.5, why: 'About ' + T.d10 + '% for this generic beam. The IAEA handbook gives 67% as typical for 6 MV, 10 × 10 cm², SSD 100 cm.' },
      { k: 'num', q: 'What is the ratio of the doses at 20 cm and 10 cm?', unit: '', ans: T.r2010, abs: 0.02, why: 'About ' + T.r2010 + '.' },
      { k: 'num', q: 'From your ratio, estimate TPR<sub>20,10</sub>.', unit: '', ans: v => 1.2661 * v[2] - 0.0595, abs: 0.004, why: 'TPR<sub>20,10</sub> = 1.2661 × PDD<sub>20,10</sub> − 0.0595 (TRS-398). Typical 6 MV beams have 0.66 to 0.68.' },
      { k: 'num', q: 'Now set the source 80 cm from the surface, with the same field at the surface, and run again. What is the dose at 10 cm now?', unit: '%', ans: T.d10ssd80, abs: 1.5, why: 'About ' + T.d10ssd80 + '%. The Mayneord factor predicts ' + fmt.fix(T.d10 * Math.pow((80 + T.dmax6) / (100 + T.dmax6), 2) * Math.pow(110 / 90, 2), 1) + '% from the value at 100 cm.' },
      { k: 'text', q: 'The beam and the water are the same at both distances. Explain why the percentage depth dose changed, and why a tissue-phantom ratio would not have.', model: 'Percentage depth dose compares two points at different distances from the source, so it contains the inverse-square fall-off between them: [(f + d<sub>m</sub>)/(f + d)]². From a closer source that fall-off across 10 cm of water is steeper, so the percentage at depth is lower. The Mayneord factor is the ratio of those inverse-square terms. A tissue-phantom ratio compares doses at the same point in space with different depths of water above it, so the distance from the source is the same in both and the inverse-square term cancels; it depends only on attenuation and scatter (and weakly on field size at the point).' }] });
  A.push({ id: 'erange', title: 'Electron ranges and the rules of thumb', module: 'ebeams', time: '15 minutes', open: ['bench-edepth', 'Electron depth dose'],
    brief: 'Measure the depth-dose curve of a 9 MeV electron beam and test the rules that link range to energy. Run 150,000 histories or more.',
    steps: [
      { k: 'num', q: 'What is R<sub>50</sub> for the 9 MeV beam?', unit: 'cm', ans: T.r50e9, abs: 0.12, why: 'About ' + T.r50e9 + ' cm for single-energy 9 MeV electrons on this bench.' },
      { k: 'num', q: 'From your R<sub>50</sub>, what is the mean energy at the surface?', unit: 'MeV', ans: v => 2.33 * v[0], tol: 0.01, why: 'Ē<sub>0</sub> = 2.33 × R<sub>50</sub>. For a single-energy beam the rule reads a few percent low: the constant fits clinical beams, which have a spread of energies.' },
      { k: 'num', q: 'What is the practical range?', unit: 'cm', ans: T.rpe9, abs: 0.25, why: 'About ' + T.rpe9 + ' cm; the rule E/2 gives 4.5 cm.' },
      { k: 'num', q: 'What is R<sub>90</sub>?', unit: 'cm', ans: T.r90e9, abs: 0.2, why: 'About ' + T.r90e9 + ' cm here. E/4 gives 2.25 cm and E/3.2 gives 2.8 cm: clinical beams, with their energy spread and scattered electrons, sit towards the lower figure.' },
      { k: 'text', q: 'The surface dose on this bench is lower than the 80% or more quoted for clinical 9 MeV beams. Suggest why.', model: 'The bench beam is ideal: single-energy electrons, all travelling straight along the axis. A clinical beam has passed through scattering foils, monitor chambers and a metre of air, and has scraped the applicator, so it arrives with a spread of angles and energies and with lower-energy electrons mixed in. Oblique and low-energy electrons deposit their energy near the surface, which raises the surface dose relative to the maximum and also makes the fall-off less steep. The same effect explains why surface dose is higher for larger applicators.' }] });
  A.push({ id: 'cavity', title: 'A cavity, and the test of a transport code', module: 'cavity', time: '25 minutes', open: ['chamber', 'The chamber lab'],
    brief: 'Run the Fano test and then a slab air cavity in a cobalt-60 beam, in the chamber lab. Let each run until the cavity dose is known to about 1%.',
    steps: [
      { k: 'num', q: 'Fano test, 1 MeV, 2 mm gap: what ratio of dose in the gas to dose in the wall did you get?', unit: '', ans: 1, abs: 0.03, why: 'The theorem says exactly 1. Anything within your uncertainty, or within about 1 to 2% (this engine’s limit), is a pass.' },
      { k: 'num', q: 'Slab cavity, cobalt-60, air, no wall: what ratio of dose to water to dose to the cavity air did you measure?', unit: '', ans: 1.13, abs: 0.04, why: 'About 1.13: the accepted water-to-air stopping-power ratio for cobalt-60 is 1.133.' },
      { k: 'num', q: 'What Spencer-Attix stopping-power ratio does the panel give for the same run?', unit: '', ans: 1.13, abs: 0.012, why: 'About 1.130 on this bench.' },
      { k: 'num', q: 'Switch to 18 MV. What Spencer-Attix ratio now?', unit: '', ans: T.spr18, abs: 0.012, why: 'About ' + T.spr18 + ' here; the accepted value is near 1.09. It falls with energy because of the density (polarisation) effect, which reduces the stopping power of condensed water for fast electrons but not that of air.' },
      { k: 'text', q: 'Why is the Fano test demanding for a condensed-history code, and what does passing it tell you about chamber calculations?', model: 'A condensed-history step replaces thousands of collisions by one straight move and one sampled deflection, using theories derived for an infinite uniform medium. Near a boundary between a dense wall and a gas that assumption fails: a step that is short in the wall is enormous, in collision terms, compared with a step of the same length in the gas, and small errors in path length or deflection at the boundary change the number of electrons entering the cavity. The Fano theorem provides a geometry with exactly the same boundary but a known answer, a ratio of 1, so any deviation is an artefact of the transport algorithm and not of the physics data. Passing shows the boundary-crossing and step logic are sound at that level; it does not check the cross-sections, which cancel in the test.' }] });
  A.push({ id: 'refdos', title: 'A reference-dosimetry worksheet', module: 'refdos', time: '30 minutes', open: ['chamber-worksheet', 'A reference-dosimetry session'],
    brief: 'Complete the worksheet in the chamber lab for the 6 MV beam under one protocol, from your own electrometer readings. Then repeat for 18 MV, where the beam quality and the recombination correction both change.',
    steps: [
      { k: 'auto', q: 'Every line of the 6 MV or 18 MV worksheet agrees.', test: () => { const s = BL.store.get('refdos', {}), e = s.entries || {}; return ['ptp', 'ppol', 'pion', 'M', 'q', 'kq', 'dw', 'dmax'].every(k => e[k] && e[k].ok === true); } },
      { k: 'text', q: 'Your certificate was issued for 20 °C and you corrected to 22 °C (or the reverse). By how much, and in which direction, is your dose wrong?', model: 'The temperature correction is (273.2 + T)/(273.2 + T<sub>0</sub>). Using 22 °C where the certificate assumed 20 °C makes the factor smaller by 295.2/293.2, about 0.7%, so the corrected reading and the dose are 0.7% too low; the reverse mistake makes them 0.7% too high. The calibration coefficient is only valid with the reference conditions stated on the certificate, whichever protocol is being followed.' },
      { k: 'text', q: 'Why does the two-voltage formula differ between a linac beam and a cobalt-60 beam?', model: 'General recombination depends on how densely the ions are created. In a pulsed beam all the charge of a pulse is liberated in microseconds, and the loss depends on the charge per pulse divided by the voltage: 1/M is linear in 1/V. In a continuous beam ions are created steadily and the loss depends on the dose rate divided by the square of the voltage: 1/M is linear in 1/V². Extrapolating to infinite voltage along the wrong line gives the wrong correction; the continuous formula applied to a pulsed beam underestimates it.' }] });
  A.push({ id: 'head', title: 'Flatten a beam', module: 'linac', time: '25 minutes', open: ['linac', 'The linac, “Run it”'],
    brief: 'On the linac page, run the 6 MV treatment head with its filter, then without it, at a 40 cm field. Then reshape the filter yourself. Give each run two million electrons or more.',
    steps: [
      { k: 'num', q: 'With the filter out, what is the flatness of the photon energy fluence over the central 80% of the field?', unit: '%', ans: T.flatOut, abs: 6, why: 'About ' + T.flatOut + '% on this bench: the raw beam is peaked forward, and falls to about two-thirds of its central value 16 cm off the axis (projected to 100 cm).' },
      { k: 'num', q: 'With the standard filter in?', unit: '%', ans: T.flatIn, abs: 4, why: 'About ' + T.flatIn + '%. The filter removes most where the beam is strongest.' },
      { k: 'num', q: 'What is the mean photon energy on the axis with the filter in?', unit: 'MeV', ans: T.meanAxis, abs: 0.25, why: 'About ' + T.meanAxis + ' MeV for 6.6 MeV electrons: roughly a quarter to a third of the peak energy. Without the filter it is about 1.35 MeV.' },
      { k: 'text', q: 'Compare the mean energy on the axis with the mean energy three-quarters of the way to the field edge, with the filter in and out. Explain what you see and what it means for depth dose off the axis.', model: 'With the filter in, the axis has the harder spectrum: the beam there has passed through the thickest part of the filter, which removes low-energy photons preferentially. Towards the edge the filter is thinner, so the beam is softer; the bremsstrahlung itself is also slightly softer at larger angles. With the filter out, the difference between axis and edge is much smaller. A softer beam off the axis is attenuated faster, so a profile that is flat at 10 cm depth must be over-flattened at shallow depth, which is the origin of the “horns”, and depth-dose data measured on the axis slightly overestimate the dose at depth off the axis.' },
      { k: 'text', q: 'Reshape the filter (the build zone surrounds it) to improve on the standard one. What did you change, what flatness did you reach, and what did it cost in photons reaching the exit plane?', model: 'There is no single answer. A good filter is thickest on the axis and thins towards the edge in proportion to how much the raw fluence exceeds its value at the field edge. Typical findings: a taller cone flattens the centre but digs a hole on the axis if overdone; a wider base is needed for wider fields; a lower-Z material such as aluminium needs more thickness but hardens the beam less and scatters fewer photons. The cost is always output: the flatter the field, the lower the share of the beam energy that arrives, which is why filter-free beams have several times the dose rate.' }] });
  A.push({ id: 'bragg', title: 'Proton range and water-equivalent thickness', module: 'protons', time: '15 minutes', open: ['bench-bragg', 'The Bragg peak'],
    brief: 'Measure proton ranges in water, then the shift caused by slabs of bone and lung, on the two proton benches. 100,000 histories are plenty.',
    steps: [
      { k: 'num', q: 'What is the range (distal 80%) of 150 MeV protons in water?', unit: 'cm', ans: T.r150, abs: 0.2, why: T.r150 + ' cm on this bench. The NIST continuous slowing down range is 15.77 cm. The rule 0.0022 × 150<sup>1.77</sup> gives 15.6 cm.' },
      { k: 'num', q: 'Open “Range through bone and lung”. With 2 cm of bone in the path, what is the range now, measured from the surface?', unit: 'cm', ans: T.rBone, abs: 0.2, why: 'About ' + T.rBone + ' cm.' },
      { k: 'num', q: 'From the shift, what is the stopping power of this bone relative to water?', unit: '', ans: v => 1 + (v[0] - v[1]) / 2, tol: 0.02, why: 'The 2 cm of bone is worth 2 × RSP cm of water, so the range falls by 2 × (RSP − 1): RSP = 1 + shift ÷ 2. About ' + fmt.fix(1 + (T.r150 - T.rBone) / 2, 2) + ' for cortical bone.' },
      { k: 'num', q: 'With 6 cm of lung instead, what is the range?', unit: 'cm', ans: T.rLung, abs: 0.25, why: 'About ' + T.rLung + ' cm. The protons go ' + fmt.fix(T.rLung - T.r150, 1) + ' cm deeper, since the lung is worth only about ' + fmt.fix(6 - (T.rLung - T.r150), 1) + ' cm of water.' },
      { k: 'text', q: 'A CT calibration error makes the planning system’s relative stopping powers 3% too high everywhere. For a target whose distal edge is at 15.8 cm water-equivalent depth, what happens, and why is this more serious than a 3% error in a photon plan?', model: 'The system believes the tissue stops protons 3% more than it does, so it chooses an energy with 3% more range than is needed: the beam overshoots by about 0.03 × 15.8 ≈ 0.5 cm, putting full dose into whatever lies beyond the target. (Stopping powers 3% too low would undershoot by the same amount and leave the distal 5 mm of the target with almost no dose.) In a photon plan a 3% error in attenuation changes the dose at depth by a percent or so everywhere, a small uniform error. In a proton plan the same error moves a very steep dose gradient, so the local dose error is from 100% to nearly zero. This is why range margins of a few percent plus a millimetre or two are added, and why beams are not aimed to stop just in front of a critical organ.' }] });
  A.push({ id: 'ere', title: 'The electron return effect', module: 'fields', time: '20 minutes', open: ['bench-ere', 'The electron return effect'],
    brief: 'Measure the dose at the exit surface of water in front of an air cavity, with and without a magnetic field. Run 8 million histories each time, for the same number of histories in every case, and read the dose at 11.75 cm from the depth panel.',
    steps: [
      { k: 'num', q: 'No field: what is the dose at 11.75 cm depth (just before the cavity), as a percentage of the maximum?', unit: '%', ans: T.ere0, abs: 3, why: 'About ' + T.ere0 + '%. Without a field the dose simply falls a little as the cavity is approached, because fewer electrons are scattered back from air than from water.' },
      { k: 'num', q: '1.5 T: the dose at the same depth, as a percentage of the maximum of that run?', unit: '%', ans: T.ere15, abs: 4, why: 'About ' + T.ere15 + '%.' },
      { k: 'num', q: 'So by what factor has the field raised the dose at the exit surface? Divide your second reading by your first.', unit: '', ans: v => v[1] / v[0], tol: 0.02, why: 'About ' + (T.ere15 / T.ere0).toFixed(2) + ' on this bench, averaged over the last few millimetres of water. Published measurements at 1.5 T report rises of this order, depending on beam, field size and cavity; right at the surface the rise is larger than this bench’s 2.5 mm cells can show.' },
      { k: 'text', q: 'Explain the mechanism, and say what you expect at 0.35 T for the same 5 cm cavity and for a cavity only 5 mm across.', model: 'Electrons leaving the water into air keep the direction they had, mostly forwards. In air nothing scatters them, so in a transverse field they travel on circular arcs and those that left at a shallow enough angle return to the surface they came from, depositing their energy there. The dose just inside the exit surface rises because it now collects electrons twice. The radius scales as 1/B: at 0.35 T it is about four times larger than at 1.5 T (centimetres for MeV electrons), so in a 5 cm cavity many electrons still return and the effect is present, though it is spread over a wider area and its peak is lower. In a 5 mm cavity at 0.35 T most electrons reach the far wall before they have turned back, so the effect almost disappears, while at 1.5 T, with arcs of a few millimetres, much of it survives.' }] });
  A.push({ id: 'tvl', title: 'Tenth-value layers of steel', module: 'shielding', time: '20 minutes', open: ['bench-tvl', 'Tenth-value layers'],
    brief: 'Measure the broad-beam transmission of the 6 MV beam through 10, 20 and 30 cm of steel and find the tenth-value layers. Each thickness is its own run of 2 million histories.',
    steps: [
      { k: 'num', q: 'What share of the beam energy gets through 10 cm of steel?', unit: '%', ans: T.t10, tol: 0.06, why: 'About ' + T.t10 + '%.' },
      { k: 'num', q: 'Through 20 cm?', unit: '%', ans: T.t20, tol: 0.1, why: 'About ' + T.t20 + '%.' },
      { k: 'num', q: 'Through 30 cm?', unit: '%', ans: T.t30, tol: 0.15, why: 'About ' + T.t30 + '%.' },
      { k: 'num', q: 'From your 10 cm reading alone, what is the first tenth-value layer?', unit: 'cm', ans: v => 10 / -Math.log10(v[0] / 100), tol: 0.02, why: 'TVL<sub>1</sub> = 10 cm ÷ −log<sub>10</sub>(T<sub>10</sub>).' },
      { k: 'num', q: 'From your 20 and 30 cm readings, what is the tenth-value layer deep in the barrier?', unit: 'cm', ans: v => 10 / Math.log10(v[1] / v[2]), tol: 0.03, why: 'TVL<sub>e</sub> = 10 cm ÷ log<sub>10</sub>(T<sub>20</sub>/T<sub>30</sub>). NCRP 151 quotes 10 cm for both layers of steel at 6 MV; this bench’s values depend on its generic spectrum and on counting everything that crosses the far face.' },
      { k: 'text', q: 'A primary barrier must give B = 2 × 10<sup>−6</sup>. How thick is it in your steel, and why might a designer still prefer concrete?', model: 'n = −log<sub>10</sub>(2 × 10<sup>−6</sup>) = 5.7 tenth-value layers, so the thickness is TVL<sub>1</sub> + 4.7 × TVL<sub>e</sub>: of the order of 55 to 60 cm of steel, against about 190 cm of ordinary concrete (37 + 4.7 × 33 cm). Steel saves space but costs far more, is harder to form, and for beams above about 10 MV it is itself a source of photoneutrons while doing little to stop them, so a hydrogenous layer has to follow it. Concrete is cheap, structural, and its hydrogen moderates neutrons. Laminated barriers, steel or lead inside concrete, are used where space is short.' }] });
  if (T.flatOut === undefined) A.splice(A.findIndex(a => a.id === 'head'), 1);   // waits for its reference answers
  BL.ASSIGNMENTS = A;
  const rec = () => BL.store.get('assign', {});
  // the record is read again at each save and only the entry of this assignment is named, so what another window saved meanwhile stays
  const save = (id, s) => { const r = rec(); if (s) r[id] = s; else delete r[id]; BL.store.set('assign', r, id); };
  const parse = s => parseFloat(String(s === undefined ? '' : s).replace(',', '.').replace('−', '-').replace('%', ''));

  // the look is in styles/50-questions.css
  const agreed = (a, s) => a.steps.filter((st, k) => ((s || {}).ok || {})[k] === true).length;
  // an action beside the title's link: the word it shows, and what it is about for a screen reader
  const act = (label, about, href, icon) => h('a', { class: 'btn small', href: href }, BL.ui.icon(icon, { size: 16 }), h('span', { class: 'btn-label' }, label, h('span', { class: 'sr', text: ': ' + about })));
  BL.views.assignments = {
    enter(root) {
      const r = rec(), p = BL.ui.page({ id: 'as-list', section: 'assignments', title: 'Assignments', purpose: 'Measure it yourself: each assignment sends you to an experiment, asks for readings and what follows from them, and ends with a short written answer to compare with a model. Numbers are checked against the engine’s own high-statistics answer, or against what follows from your own readings.' });
      root.appendChild(p.root);
      const nDone = A.filter(a => (r[a.id] || {}).done).length, nSteps = A.reduce((s, a) => s + a.steps.length, 0), nOk = A.reduce((s, a) => s + agreed(a, r[a.id]), 0);
      const left = A.filter(a => !(r[a.id] || {}).done).reduce((s, a) => s + (parseInt(a.time, 10) || 0), 0);
      // the numbers stand in one strip once there is something to count; before that one quiet line says what lies ahead
      if (nDone || nOk) p.body.appendChild(h('div', { class: 'pp-strip' }, BL.ui.tiles([BL.ui.tile({ id: 'as-t-done', label: 'Assignments done', value: nDone + ' of ' + A.length, state: A.length && nDone === A.length ? 'good' : '' }), BL.ui.tile({ id: 'as-t-steps', label: 'Steps agreed', value: nOk + ' of ' + nSteps }),
        BL.ui.tile({ id: 'as-t-time', label: 'Time to finish', value: left, unit: 'minutes', sub: 'by the time each one lists' })])));
      else p.body.appendChild(h('p', { class: 'quiz-text', id: 'as-none', text: A.length + ' assignments with ' + nSteps + ' steps, about ' + left + ' minutes in all by the time each one lists. Your progress is counted here once a step agrees.' }));
      p.body.appendChild(h('div', { class: 'items cards', id: 'as-grid' }, A.map((a, i) => {
        const s = r[a.id] || {}, n = agreed(a, s), m = BL.MODULES.find(x => x.id === a.module), href = '#assignment-' + a.id;
        return BL.ui.item({ id: 'assign-' + a.id, level: 2, glyph: h('span', { class: 'quiz-n', 'aria-hidden': 'true', text: String(i + 1) }), title: a.title, href: href, desc: m ? m.title : null,
          meta: [a.time, n + ' of ' + a.steps.length + ' steps agreed'], progress: n && !s.done ? n / a.steps.length : null, state: s.done ? 'done' : n ? 'started' : null, action: act(s.done ? 'Look back' : n ? 'Continue' : 'Start', a.title, href, 'arrow-right') });
      })));
    },
  };
  BL.views.assignment = {
    enter(root, arg) {
      const a = A.find(x => x.id === arg) || A[0], at = A.indexOf(a);
      const plain = st => (st.q || '').replace(/<[^>]+>/g, ''), short = t => (t.length > 60 ? t.slice(0, 58).replace(/[\s,;:.]+\S*$/, '') + '…' : t);
      const rd = BL.ui.reading({ id: 'as-page', eyebrow: 'Assignment ' + (at + 1) + ' of ' + A.length + ' · ' + a.time, title: a.title, lead: a.brief, toc: false });
      rd.root.classList.add('as-page');
      root.appendChild(rd.root);
      let typed = false;      // a reading has been typed on this visit
      const host = rd.body, go = k => { const e = BL.$('as-step-' + k + '-h'); if (e) BL.ui.arrive(e); };
      function draw() {
        const s = rec()[a.id] || { vals: {}, ok: {}, shown: {} };
        BL.clear(host);
        const acts = [], open = h('a', { class: 'btn', href: '#' + a.open[0], id: 'assign-open', on: { click: () => { s.opened = true; save(a.id, s); BL.touchModule(a.module, 'lab'); } } }, BL.ui.icon('arrow-right', { size: 16 }), h('span', { class: 'btn-label', text: 'Open: ' + a.open[1] }));
        const hereNow = () => a.steps.findIndex((st, k) => s.ok[k] !== true);
        // one main button at a time: the experiment first; once it has been opened or a reading typed, the step in hand
        const lead = () => {
          const k = hereNow(), begun = typed || !!s.opened || a.steps.some((st, j) => String(s.vals[j] === undefined ? '' : s.vals[j]).trim() !== ''), b = begun && k >= 0 && acts[k] ? acts[k] : null;
          open.classList.toggle('primary', !s.done && !b); a.steps.forEach((st, j) => { if (acts[j]) acts[j].classList.toggle('primary', acts[j] === b); });
        };
        const typing = () => { if (!typed) { typed = true; lead(); } };
        host.appendChild(h('div', { class: 'row as-open' }, open,
          h('span', { class: 'as-note', text: 'Do the experiment, then come back and enter what you read.' })));
        const nums = () => a.steps.map((st, k) => parse(s.vals[k]));
        const steps = h('ol', { class: 'as-steps', id: 'as-steps' });
        a.steps.forEach((st, k) => {
          const box = h('li', { class: 'as-step' + (s.ok[k] ? ' done' : ''), id: 'as-step-' + k });
          box.appendChild(h('h2', { class: 'as-h', id: 'as-step-' + k + '-h', tabindex: '-1' }, 'Step ' + (k + 1), s.ok[k] === true ? h('span', { class: 'as-ok' }, BL.ui.icon('check', { size: 16, stroke: 2.2 }), 'Done') : null));
          box.appendChild(h('div', { class: 'as-q', id: 'as-q-' + k, html: st.q }));
          if (st.k === 'num') {
            const inp = h('input', { class: 'input num quiz-num', type: 'text', inputmode: 'decimal', id: 'as-' + a.id + '-' + k, autocomplete: 'off', 'aria-label': 'Your answer to step ' + (k + 1) + (st.unit ? ' in ' + st.unit : '') }); inp.value = s.vals[k] === undefined ? '' : s.vals[k];
            // a number the program cannot read is told beside the field (aria-invalid, aria-describedby), and once through the status region;
            // a good entry rebuilds the step, which clears both
            const errId = 'as-err-' + a.id + '-' + k, errBox = h('div', { class: 'as-err-box' });
            const showErr = (text, invalid) => {
              BL.clear(errBox); errBox.appendChild(h('p', { class: 'as-note as-err', id: errId, text: text }));
              inp.setAttribute('aria-describedby', errId); if (invalid) inp.setAttribute('aria-invalid', 'true'); else inp.removeAttribute('aria-invalid');
              try { if (BL.ui && BL.ui.announce) BL.ui.announce(text); } catch (e) { /* the message is on the page */ }
              inp.focus();
            };
            const check = () => {
              s.vals[k] = inp.value; const v = parse(inp.value), all = nums(); all[k] = v;
              if (!isFinite(v)) { showErr('Type a number, for example 1.5. A decimal comma is fine.', true); return; }
              const want = typeof st.ans === 'function' ? st.ans(all) : st.ans;
              if (!isFinite(want)) { showErr('Answer the earlier steps first: this one uses your own readings.', false); return; }
              s.ok[k] = Math.abs(v - want) <= (st.abs !== undefined ? st.abs : Math.abs(want) * (st.tol || 0.02));
              s.tried = s.tried || {}; s.tried[k] = (s.tried[k] || 0) + 1;
              finish(s); BL.ui.keepFocus(draw);
              try { if (BL.ui && BL.ui.announceResults) BL.ui.announceResults('Step ' + (k + 1) + (s.ok[k] ? ': your answer agrees' : ': not within tolerance')); } catch (e) { /* the page still shows the result */ }
            };
            inp.addEventListener('input', typing);
            acts[k] = h('button', { class: 'btn', type: 'button', id: 'as-check-' + a.id + '-' + k, on: { click: check } }, h('span', { class: 'btn-label' }, 'Check', h('span', { class: 'sr', text: ' step ' + (k + 1) })));
            inp.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); check(); } });
            box.appendChild(h('div', { class: 'row' }, h('div', { class: 'input-unit' }, inp, st.unit ? h('span', { text: st.unit }) : null), acts[k],
              s.ok[k] === true ? BL.ui.badge('Agrees', 'good') : s.ok[k] === false ? BL.ui.badge('Not within tolerance', 'bad') : null));
            box.appendChild(errBox);
            if (s.ok[k] === true || ((s.tried || {})[k] || 0) >= 2) box.appendChild(h('div', { class: 'tut-why prose', html: st.why }));
            else if (s.ok[k] === false) box.appendChild(h('p', { class: 'as-note', text: 'Check the run has enough histories and that you are reading the right panel, then try once more; the reference answer appears after a second attempt.' }));
          } else if (st.k === 'text') {
            const ta = h('textarea', { class: 'input', id: 'as-' + a.id + '-' + k, rows: '5', 'aria-label': 'Your written answer to step ' + (k + 1), placeholder: 'Your answer. It stays in this browser.' }); ta.value = s.vals[k] || '';
            ta.addEventListener('input', typing);
            ta.addEventListener('change', () => { s.vals[k] = ta.value; save(a.id, s); });
            box.appendChild(ta);
            if (s.shown[k]) box.appendChild(BL.ui.callout('note', h('p', { class: 'prose', html: st.model }), { title: 'A model answer', id: 'as-model-' + k }));
            else box.appendChild(h('div', { class: 'row' }, acts[k] = h('button', { class: 'btn', type: 'button', id: 'as-model-go-' + k, text: 'Compare with a model answer', on: { click: () => {
              s.vals[k] = ta.value; if ((ta.value || '').trim().length < 20) { BL.toast('Write your own answer first, a sentence or two at least.'); ta.focus(); return; }
              s.shown[k] = true; s.ok[k] = true; finish(s); draw();
              const m = BL.$('as-model-' + k); if (m) BL.ui.arrive(m, 'Step ' + (k + 1) + ': the model answer is shown');      // the button has gone: the focus goes to what it brought
            } } })));
          } else {
            const ok = st.test(); s.ok[k] = ok;
            box.classList.toggle('done', !!ok);
            box.appendChild(h('div', { class: 'row' }, BL.ui.badge(ok ? 'Done' : 'Not yet', ok ? 'good' : ''), h('span', { class: 'as-note', text: 'This step is ticked when the worksheet in the chamber lab is complete.' })));
          }
          steps.appendChild(box);
        });
        host.appendChild(steps);
        finish(s);
        const report = () => a.title + '\n' + a.steps.map((st, k) => (k + 1) + '. ' + st.q.replace(/<[^>]+>/g, '') + '\n   ' + (st.k === 'auto' ? (s.ok[k] ? 'done' : 'not done') : (s.vals[k] || '(no answer)') + (st.unit ? ' ' + st.unit : ''))).join('\n');
        const next = A[at + 1];
        host.appendChild(h('div', { class: 'as-foot' }, s.done ? BL.ui.badge('Assignment complete', 'good') : null,
          h('button', { class: 'btn', type: 'button', id: 'assign-copy', on: { click: () => BL.copy(report(), 'Answers copied') } }, BL.ui.icon('copy', { size: 16 }), h('span', { class: 'btn-label', text: 'Copy my answers' })),
          h('button', { class: 'btn quiet', type: 'button', id: 'assign-save', text: 'Save as a text file', on: { click: () => BL.save('beamline-lab-' + a.id + '-answers.txt', report(), 'text/plain').then(ok => { if (ok) BL.toast('Answers saved'); }) } }),
          h('button', { class: 'btn quiet', type: 'button', id: 'assign-clear', text: 'Clear my answers', on: { click: () => { save(a.id, null); BL.ui.keepFocus(draw); BL.toast('Answers cleared'); } } }),
          h('span', { class: 'grow' }), h('a', { class: 'btn quiet', href: '#assignments', id: 'assign-all', text: 'All assignments' }), next ? h('a', { class: 'btn' + (s.done ? ' primary' : ''), href: '#assignment-' + next.id, id: 'assign-next' }, h('span', { class: 'btn-label', text: 'Next: ' + next.title }), BL.ui.icon('arrow-right', { size: 16 })) : null));
        // the outline beside the steps, and how far along
        const nOk = agreed(a, s), here = hereNow();
        lead();
        rd.setSpine(a.steps.map((st, k) => ({ id: 'as-go-' + k, label: (k + 1) + '. ' + short(plain(st)), state: s.ok[k] === true ? 'done' : '', current: k === here, onSelect: () => go(k) })), { label: 'Steps' });
        rd.setProgress({ value: nOk, max: a.steps.length, text: nOk + ' of ' + a.steps.length + ' steps agreed' });
      }
      function finish(s) { s.done = a.steps.every((st, k) => s.ok[k] === true); save(a.id, s); }
      draw();
      if (arg && arg !== a.id && BL.unknownArg) BL.unknownArg('assignments', arg, 'assignment');
    },
  };
})();
