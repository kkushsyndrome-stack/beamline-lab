/* Beamline Lab syllabus: the modules, their short lessons, and the home page that tracks progress through them. */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt;
  // teap / abr: where the topic sits in each pathway, from the documents listed on the Data page.
  const M = [
    { id: 'photons', title: 'Photon interactions', blurb: 'Photoelectric, Compton and pair production; attenuation, half-value layers and hardening.',
      topics: ['photon', 'atomic'], scenes: ['atten', 'broad', 'harden'], assign: ['hvl'],
      teap: 'Underpins Topic 3.1 “Foundation dosimetry”; the framework does not list interactions as a topic of their own.', abr: 'Part 1 General: “Interactions of photon and particle radiation with matter”. AAPM Report 365, section 3.1.1.',
      lesson: [['Three interactions matter', 'A photon in the therapy range does one of three things. In the <b>photoelectric effect</b> it is absorbed by a bound electron; the probability per gram goes roughly as Z³/E³, so it rules at low energy and in heavy elements. In <b>Compton scattering</b> it hands part of its energy to an electron that is effectively free; per electron this hardly depends on Z, so per gram it follows the number of electrons per gram, which is nearly the same for all elements except hydrogen. In <b>pair production</b>, above 1.022 MeV, it becomes an electron and a positron near a nucleus; per gram this rises with Z and with energy.'],
        ['Which one wins', 'In water Compton scattering dominates from about 30 keV to about 25 MeV, which is why megavoltage dose depends on electron density and megavoltage images have so little contrast. In lead the photoelectric effect lasts to about 0.5 MeV and pair production takes over at about 5 MeV, leaving a narrow window between.'],
        ['Attenuation', 'In narrow-beam geometry the number of photons that have not interacted falls as e<sup>−μx</sup>. μ/ρ is tabulated; multiply by density for the linear coefficient. The half-value layer is ln 2/μ and the mean free path 1/μ. A real beam has a spectrum: the soft end is removed first, the beam hardens, and each successive half-value layer is thicker. In broad-beam geometry scattered photons reach the detector too, and the transmission is higher by the build-up factor.'],
        ['Energy transferred, energy absorbed', 'Not all the energy of an interacting photon stays nearby. μ<sub>tr</sub>/ρ counts what is given to electrons as kinetic energy; μ<sub>en</sub>/ρ removes the part those electrons radiate away again. Dose under equilibrium is energy fluence times μ<sub>en</sub>/ρ.']],
      facts: ['Compton: scattered photon ≤ 0.511 MeV at 90° and ≤ 0.255 MeV at 180°, whatever the incident energy', 'Pair production threshold 1.022 MeV; the positron ends as two 0.511 MeV photons', 'HVL = 0.693/μ; TVL = 3.32 HVL'] },
    { id: 'electrons', title: 'Electron interactions', blurb: 'Collision and radiative losses, stopping power, range and scattering.',
      topics: ['charged'], scenes: ['edepth', 'shower'], assign: ['erange'],
      teap: 'Underpins Topic 3.1 “Foundation dosimetry” and Element 4.1.5b on electron beams.', abr: 'Part 1 General: “Interactions of photon and particle radiation with matter”. AAPM Report 365, section 3.1.1.',
      lesson: [['Two ways to lose energy', 'An electron loses energy in a great many small <b>collisions</b> with atomic electrons, and now and then by <b>bremsstrahlung</b> in the field of a nucleus. The mass collision stopping power is highest in low-Z materials (more electrons per gram, lower mean excitation energy) and is about 2 MeV cm²/g in water across the therapy range. The radiative share grows with both Z and energy: roughly ZE/800 of the collision loss, E in MeV.'],
        ['Delta rays and restricted stopping power', 'Occasionally a collision gives an atomic electron enough energy to travel on its own: a delta ray. The <b>restricted</b> stopping power counts only losses below a cut-off Δ, the energy deposited close to the track. It is what Spencer-Attix cavity theory uses, and with Δ set by the cavity size it is the right quantity for an ionisation chamber. Tracks on the bench show delta rays as short side-branches.'],
        ['Range', 'The CSDA range is the path length found by integrating 1/S. Electrons scatter constantly, so the depth they reach is less than the path they travel. From a depth-dose curve you read R<sub>50</sub>, and the practical range R<sub>p</sub> where the steep fall meets the bremsstrahlung tail. Rules of thumb in water: R<sub>p</sub> ≈ E/2 cm, R<sub>80</sub> ≈ E/3, R<sub>90</sub> ≈ E/4.'],
        ['Scattering', 'Scattering power goes roughly as Z² and falls with the square of the energy. A thin high-Z foil therefore scatters a beam widely for little energy loss, which is how an electron beam is spread, and why low-Z materials are chosen where scattering is unwanted.']],
      facts: ['Electrons in water lose about 2 MeV per cm', 'Radiative ÷ collision ≈ ZE/800', 'Mean energy at the surface ≈ 2.33 MeV/cm × R50'] },
    { id: 'kerma', title: 'Kerma, dose and equilibrium', blurb: 'What the quantities mean, the build-up region, and where equilibrium fails.',
      topics: ['quantities'], scenes: ['kerma', 'interface', 'hetero'], assign: ['buildup'],
      teap: 'Topic 3.1, LO 3.1.8: “Theory of disequilibrium conditions”.', abr: 'Part 1 General: “Dosimetry concepts and units”. AAPM Report 365, section 3.1.1 (kerma, charged-particle equilibrium).',
      lesson: [['Two steps', 'Photons deliver dose in two steps. First they transfer energy to electrons: <b>kerma</b>, the kinetic energy released per unit mass. Then those electrons deposit it along their tracks, somewhere else: <b>absorbed dose</b>. Collision kerma is the part that will be spent in collisions; the rest is radiated away.'],
        ['Equilibrium', 'If as much electron energy enters a small volume as leaves it, there is charged-particle equilibrium and dose equals collision kerma: D = Ψ μ<sub>en</sub>/ρ. In a real beam the photons are attenuated across one electron range, so beyond the depth of maximum there is only <b>transient</b> equilibrium: dose runs parallel to collision kerma and slightly above it, D = β K<sub>col</sub> with β a little more than 1.'],
        ['Build-up', 'At the surface kerma is at its highest but few electrons have yet been set moving upstream, so dose is low. It climbs over about one electron range to the depth of maximum: 0.5 cm for cobalt-60, 1.5 cm at 6 MV, about 3.5 cm at 18 MV. That is skin sparing.'],
        ['Where it fails', 'Equilibrium needs a uniform medium and a uniform photon field over the range of the electrons. It fails in the build-up region, at interfaces between materials, at the edge of a beam, and everywhere in a field narrower than about twice the lateral range of the electrons. A magnetic field that is not uniform breaks it too.']],
      facts: ['D = β K col beyond the depth of maximum; β ≈ 1.005 for cobalt-60', 'K col = Ψ μen/ρ = K (1 − g)', 'W/e for dry air = 33.97 J/C'] },
    { id: 'cavity', title: 'Cavity theory and ion chambers', blurb: 'Bragg-Gray, Spencer-Attix, the Fano theorem and what perturbs a real chamber.',
      topics: ['cavity'], scenes: [], links: [['chamber', 'The chamber lab']], assign: ['cavity'],
      teap: 'Topic 3.1, LO 3.1.1 to 3.1.2: ionisation chambers, principles and operation.', abr: 'Part 2, section 1 “Reference and Relative Dosimetry” (ion chambers). AAPM Report 365, section 3.1.1 (Bragg-Gray and Spencer-Attix).',
      lesson: [['The problem', 'We want dose to water and can only measure charge in a small volume of air. Cavity theory is the bridge. Charge gives dose to the air through W/e, the mean energy spent per ion pair: D<sub>air</sub> = (Q/m)(W/e).'],
        ['Bragg-Gray', 'If the cavity is so small that it does not change the electron fluence crossing it, and the dose in it comes only from those crossing electrons, then D<sub>water</sub> = D<sub>air</sub> × the ratio of mean mass collision stopping powers, water to air. <b>Spencer-Attix</b> refines this: delta rays above a cut-off Δ are counted as part of the fluence and the stopping powers are restricted to losses below Δ. For megavoltage photons the ratio is about 1.13 at cobalt-60, falling to about 1.09 at 18 MV, and it changes little with depth. In an electron beam it changes with depth, because the spectrum does.'],
        ['The Fano theorem', 'In a medium of uniform composition the electron fluence does not depend on density. So a cavity of water gas in water reads the dose to water, whatever its size. No real chamber is like that, but the theorem is the standard test of a Monte Carlo code: get this wrong and the code cannot calculate chambers.'],
        ['Real chambers', 'A real chamber has a wall, a central electrode and a cavity that displaces water. Each is handled by a perturbation factor close to 1. The chamber also collects slightly less charge than was liberated (recombination), reads differently when the polarity is reversed, and contains a mass of air that depends on temperature and pressure. Reference dosimetry is the bookkeeping of all this.']],
      facts: ['Bragg-Gray needs a cavity small against the electron ranges', 'Large-cavity limit: the ratio of μen/ρ replaces the stopping-power ratio', 'A Farmer-type chamber has a 0.6 cm³ cavity and collects about 20 nC per gray'] },
    { id: 'linac', title: 'How a linac makes a beam', blurb: 'From the modulator to the isocentre, part by part.',
      topics: ['linac'], scenes: [], links: [['linac', 'The linac']], assign: ['head'],
      teap: 'Topic 4.1 “Linear accelerator operation, commissioning and QA”, LO 4.1.1 to 4.1.3: electron acceleration, X-ray and electron beam formation, beam shaping, spectra.', abr: 'Part 1 Clinical, therapeutic physics: linac principles. Part 2, section 2 “Treatment Machines”.',
      lesson: [['The chain', 'A modulator makes high-voltage pulses a few microseconds long. They drive an RF source, a magnetron or a klystron, which sends megawatts of microwaves at about 3 GHz down a gas-filled waveguide. An electron gun injects electrons into an evacuated copper guide, where the microwave field bunches and accelerates them. A magnet turns the beam towards the patient.'],
        ['X-rays', 'The electrons strike a dense target and radiate bremsstrahlung, strongly forward. A primary collimator sets the largest field. A flattening filter, thick in the middle, evens out the intensity at the cost of dose rate and with a harder beam on the axis than off it. Two monitor chambers count the dose and watch the symmetry. Jaws and a multileaf collimator shape the field.'],
        ['Electrons', 'For an electron treatment the target and filter move out. The pencil beam, at a current a hundred to a thousand times lower, is spread by scattering foils and collimated close to the skin by an applicator.'],
        ['What an examiner asks', 'What each part does, and what the beam does when it fails. If the beam misses the centre of the filter the field tilts. If the energy drops, the profile shows larger horns. If a sealed monitor chamber leaks, the output follows the weather.']],
      facts: ['“6 MV” names the electron energy; the mean photon energy is about a third of it', 'Duty cycle about 0.001: dose per pulse, not mean dose rate, drives recombination', 'Standing-wave guide: every second cavity is a coupling cavity and can sit off the axis'] },
    { id: 'xbeams', title: 'Photon beams in water', blurb: 'Depth dose, beam quality, profiles, wedges and heterogeneities.',
      topics: ['xbeam'], scenes: ['pdd', 'hetero', 'wedge'], assign: ['pdd'],
      teap: 'Topic 3.1, LO 3.1.7 (relative dosimetry); Element 4.1.5b “Dosimetric features of photon and electron beams”.', abr: 'Part 1 Clinical: photon beam characteristics; PDD, TAR, TPR, TMR, SMR.',
      lesson: [['Percentage depth dose', 'Dose on the axis as a percentage of the maximum, at a fixed source-to-surface distance. It rises with energy (more penetrating), with field size (more scatter reaching the axis) and with SSD (the inverse-square fall-off across the phantom is gentler from further away). Typical values at 10 cm for a 10 × 10 cm² field at 100 cm: 59% for cobalt-60, 67% at 6 MV, 74% at 10 MV, 80% at 18 MV.'],
        ['Ratios that drop the inverse square', 'Tissue-phantom and tissue-maximum ratios compare doses at the same distance from the source with different depths of water above, so they do not depend on SSD. They are the natural quantities for isocentric treatments. TPR<sub>20,10</sub> is also a beam quality index; so is %dd(10)<sub>x</sub>.'],
        ['Profiles', 'Across the beam: a flat central region, then a penumbra. The penumbra has a geometric part (finite source size), a transmission part (through the collimator edge) and a part from electrons and scattered photons spreading sideways in the water, which grows with depth and in low-density tissue.'],
        ['Not just water', 'Beyond lung the dose is higher because less beam was removed. Inside lung, and especially in a small or high-energy field, electrons travel far sideways and the dose on the axis falls: equilibrium is lost. A wedge tilts the isodoses, costs monitor units, and hardens the beam.']],
      facts: ['Depth of maximum: 0.5, 1.5, 2.5, 3.5 cm for cobalt-60, 6, 10, 18 MV', 'Equivalent square = 4 × area ÷ perimeter', 'Mayneord factor corrects PDD for a change of SSD'] },
    { id: 'ebeams', title: 'Electron beams in water', blurb: 'The shape of the depth-dose curve and of the isodoses.',
      topics: ['ebeam'], scenes: ['edepth', 'efield'], assign: ['erange'],
      teap: 'Element 4.1.5b “Dosimetric features of photon and electron beams”; LO 3.1.7 (relative dosimetry).', abr: 'Part 1 Clinical: electron beam characteristics.',
      lesson: [['A finite range', 'An electron beam treats to a chosen depth and spares what lies beyond. The dose is high at the surface (about 80% at 6 MeV, over 90% at 18 MeV), reaches a broad maximum, falls steeply, and ends in a tail of a few percent from bremsstrahlung made in the head and the patient.'],
        ['Choosing the energy', 'R<sub>90</sub>, the therapeutic range, is about E/4 cm; R<sub>80</sub> about E/3; the practical range about E/2. So the energy in MeV is about four times the depth, in centimetres, that must be covered by the 90% isodose.'],
        ['Scatter shapes everything', 'Electrons scatter sideways as they slow down. The low isodoses bulge out beyond the field edge and the high ones pinch in, so the field must be wider than the target at depth. In a field narrower than about the practical range the axis loses lateral scatter equilibrium: the maximum moves towards the surface and the output falls. On an oblique surface the maximum also moves towards the surface.'],
        ['Distance', 'The beam appears to come from a virtual source that is closer than the nominal 100 cm, because of scattering in the foils and the air. Output at an extended distance follows the inverse square from an effective source position, which is measured and is neither that point nor the target.']],
      facts: ['R90 ≈ E/4, R80 ≈ E/3, Rp ≈ E/2 (cm of water, E in MeV)', 'Mean energy at depth z: E0 (1 − z/Rp)', 'About 0.5 mm of lead per MeV to stop the electrons'] },
    { id: 'refdos', title: 'Reference dosimetry', blurb: 'TG-51 and TRS-398: from an electrometer reading to dose per monitor unit.',
      topics: ['refdos'], scenes: [], links: [['chamber-worksheet', 'A reference-dosimetry session']], assign: ['refdos'],
      teap: 'Topic 3.1, LO 3.1.5 to 3.1.6: traceability to a primary standard, “theory of key dosimetry protocols”, cross-calibration.', abr: 'Part 2, section 1: “Absolute calibration for photon and electron beams”. AAPM Report 365 names TG-51 and TRS-398.',
      lesson: [['One equation', 'D<sub>w</sub> = M k<sub>Q</sub> N<sub>D,w</sub>. A standards laboratory gives the chamber a calibration coefficient in cobalt-60. k<sub>Q</sub> converts it to your beam. M is your reading, corrected for everything that makes it differ from what the laboratory would have read.'],
        ['The corrections', 'Temperature and pressure change the mass of air in a vented chamber: correct to 22 °C and 101.33 kPa under TG-51, to 20 °C and 101.3 kPa under TRS-398, and make sure the certificate uses the same. Polarity: the mean of the two polarities over the one used. Recombination: by the two-voltage method, with different formulae for pulsed and continuous beams.'],
        ['Beam quality', 'k<sub>Q</sub> is tabulated against a number that describes the beam: %dd(10)<sub>x</sub> in TG-51 (the photon part of the depth dose at 10 cm, found with a lead foil at 10 MV and above) or TPR<sub>20,10</sub> in TRS-398. For electrons both use R<sub>50</sub>, and measure at d<sub>ref</sub> = 0.6 R<sub>50</sub> − 0.1 cm.'],
        ['Where the reference point is', 'Photons: 10 cm depth in water, 10 × 10 cm². The chamber centre sits at the reference depth; the effective point of measurement shift (0.6 of the cavity radius) is applied only when measuring depth-dose curves. The dose at 10 cm is then carried to the depth of maximum, or wherever the clinic defines its monitor unit, with the clinical depth-dose data.']],
      facts: ['TG-51: 22 °C, 101.33 kPa. TRS-398: 20 °C, 101.3 kPa', 'Pulsed beam: P ion = (1 − VH/VL) ÷ (MH/ML − VH/VL)', 'Electrons: R50 = 1.029 I50 − 0.06 cm; d ref = 0.6 R50 − 0.1 cm'] },
    { id: 'protons', title: 'Proton beams', blurb: 'The Bragg peak, range and its uncertainty, and how a peak is spread out.',
      topics: ['proton'], scenes: ['bragg', 'pinsert'], assign: ['bragg'],
      teap: 'Topic 10.1 “Proton therapy”, LO 10.1.2 to 10.1.4: interactions, LET, RBE, dosimetry protocols, accelerators, scanning.', abr: 'Part 2, section 2: “Proton accelerators and beam characteristics”; oral exam category 1.',
      lesson: [['Why a peak', 'A proton loses energy almost continuously and faster the slower it goes (as 1/v²), and it is heavy enough to travel nearly straight. So protons of one energy all stop at nearly the same depth, leaving a low entrance dose, a sharp peak, and nothing beyond.'],
        ['Range', 'In water R ≈ 0.0022 E<sup>1.77</sup> cm: about 4 cm at 70 MeV, 16 cm at 150 MeV, 26 cm at 200 MeV. Not every proton stops at exactly the same depth: range straggling is about 1% of the range, so deep peaks are wider. Multiple scattering widens the beam, most near the end of range. About 1% of the protons are lost per centimetre to nuclear reactions, which also make neutrons.'],
        ['Covering a target', 'One peak is too narrow. A spread-out Bragg peak adds peaks of different range, by a modulator wheel in passive scattering or layer by layer in pencil-beam scanning. Scanning also shapes the dose on the near side of the target and allows intensity modulation.'],
        ['Uncertainty', 'The range in a patient is predicted from CT numbers through relative stopping power and is uncertain by a few percent, plus set-up and anatomy changes. A photon plan that is slightly wrong changes the dose slightly; a proton range that is slightly wrong misses or overshoots. Proton dose is reported with a relative biological effectiveness of 1.1, though the real value rises at the far edge of the peak.']],
      facts: ['R ≈ 0.0022 E^1.77 cm in water', 'Straggling about 1% of range; nuclear losses about 1% per cm', 'Generic RBE 1.1'] },
    { id: 'fields', title: 'Beams in magnetic fields', blurb: 'What a transverse field does to dose, and to an ionisation chamber.',
      topics: ['mrl'], scenes: ['bfield', 'ere', 'orbits'], assign: ['ere'],
      teap: 'Topic 10.2 “MRI linacs”, LO 10.2.2: “linac dosimetry within an MRI environment”.', abr: 'Not named in the ABR content guides read; an elective in the AAPM residency essentials (TG-249.B).',
      lesson: [['Only the electrons care', 'A magnetic field does not touch photons. It acts on the electrons they set moving: the Lorentz force is at right angles to the field and to the velocity, so between collisions an electron travels on an arc of radius r = p/(qB). At 1.5 T a 1 MeV electron would turn on a 3 mm radius in vacuum.'],
        ['In uniform water', 'Electrons scatter long before completing a turn, so the effects are modest: the build-up distance shortens, and the dose distribution shifts sideways by a few millimetres at 1.5 T with unequal penumbrae on the two sides.'],
        ['At an air cavity', 'In air there is nothing to scatter them. Electrons leaving tissue into air curve round and come back to the surface they left: the <b>electron return effect</b>, a local rise in dose at the exit surface that depends on field strength and on the size of the cavity. Electrons that escape along the field lines stream out of the beam and can deposit dose outside it.'],
        ['Chambers', 'An ionisation chamber is an air cavity, so its reading changes in a field by an amount that depends on field strength, chamber type and its orientation to the field and the beam. Reference dosimetry adds a magnetic-field correction factor, and thin air gaps around a chamber in a solid phantom matter far more than they do without a field.']],
      facts: ['r [cm] = p [MeV/c] ÷ (2.998 B [T])', 'Transverse field: effects are in the direction perpendicular to both field and beam', 'Measure in water, with no air gaps'] },
    { id: 'shielding', title: 'Shielding', blurb: 'Primary and secondary barriers, tenth-value layers, and neutrons.',
      topics: ['shield'], scenes: ['tvl'], assign: ['tvl'],
      teap: 'Topic 2.2 “Radiation shielding and surveys for linear accelerators”, LO 2.2.1 to 2.2.3: barrier calculations, surveys, bunker design.', abr: 'Part 1: shielding design for therapeutic installations. Part 2: “Shielding and Radiation Safety”. Oral: “Treatment room shielding”.',
      lesson: [['The calculation', 'For each point outside the room decide the design goal P, then work back. For the primary beam the transmission allowed is B = P d² / (W U T): workload W (dose at 1 m per week), use factor U (fraction of time the beam points that way), occupancy T, distance d. The number of tenth-value layers is n = −log<sub>10</sub>B.'],
        ['Tenth-value layers', 'The first tenth-value layer differs from the rest because the spectrum hardens in the barrier. For ordinary concrete NCRP 151 gives 37 and 33 cm at 6 MV, 45 and 43 cm at 18 MV. Thickness = TVL<sub>1</sub> + (n − 1) TVL<sub>e</sub>.'],
        ['Secondary barriers', 'Walls the beam never points at must still stop leakage from the head (0.1% of the useful beam at 1 m, in all directions, no use factor) and scatter from the patient. Leakage follows monitor units, so intensity-modulated treatments raise the leakage workload several-fold without changing the primary workload. If the two contributions need nearly the same thickness, add a half-value layer to the larger.'],
        ['Above 10 MV', 'High-energy photons knock neutrons out of the heavy metals of the head. Neutrons scatter down the maze and are captured, giving gamma rays; the door needs a hydrogenous layer, often borated, and lead. Steel or lead in a primary barrier saves space but makes neutrons of its own.']],
      facts: ['NCRP 151 design goals: 0.1 mSv/week controlled, 0.02 mSv/week uncontrolled', 'Concrete TVL1/TVLe: 37/33 cm at 6 MV, 41/37 at 10 MV, 45/43 at 18 MV', 'Leakage: 0.1% of the useful beam at 1 m'] },
    { id: 'montecarlo', title: 'Monte Carlo itself', blurb: 'How the bench works, what its uncertainties mean, and how codes are tested.',
      topics: ['mc'], scenes: [], links: [['chamber', 'The Fano test'], ['data', 'How this engine works']], assign: ['cavity'],
      teap: 'Not named in the curriculum framework; assumed wherever dose calculation algorithms are assessed.', abr: 'Not named in the ABR content guides read. AAPM Report 365, section 3.1.8 “Computational methods”.',
      lesson: [['One history at a time', 'A Monte Carlo code follows one particle at a time. For a photon it samples the distance to the next interaction, s = −ln(ξ)/μ, then which interaction, then the outcome, from the cross-sections. The secondaries are followed in turn. Dose is the average over many such histories.'],
        ['Electrons need a short cut', 'An electron has hundreds of thousands of collisions. Codes group them into <b>condensed-history</b> steps: a straight step, a mean energy loss, and one sampled deflection for all the scattering in the step. Collisions and bremsstrahlung above chosen thresholds are still treated one by one. Getting steps right at a boundary between a solid and a gas is the hard part, and the Fano test is how it is checked.'],
        ['Uncertainty', 'The statistical uncertainty falls as 1/√N: four times the histories for half the uncertainty. Smaller voxels each collect fewer events. Efficiency is 1/(s²T), and variance reduction tries to raise it without biasing the answer. None of this touches the systematic uncertainties: the cross-sections, the model of the source, the geometry.'],
        ['This engine', 'The bench runs a real transport code with honest simplifications: listed on the Data page with the tests it passes. It works on a slice, so a “field” is a strip. Every reading it gives comes with an uncertainty; treat a difference smaller than that as no difference.']],
      facts: ['Uncertainty ∝ 1/√N', 'Efficiency = 1/(s² T)', 'A code that fails the Fano test cannot calculate an ion chamber'] },
  ];

  // The twelve short built-in modules are the fallback until the full syllabus modules arrive from src/content. A module with
  // the same id replaces its built-in (photons), and `supersededBy` hides a built-in once the module that replaces it exists.
  const META = {
    photons: { area: 'physics', refs: [['podgorsak', 'Chapter 1'], ['attix', 'the chapters on photon interactions'], ['johns', 'the chapters on interactions of radiation with matter']] },
    electrons: { area: 'physics', supersededBy: 'particleint', refs: [['podgorsak', 'Chapter 1'], ['attix', 'the chapters on charged-particle interactions and stopping power'], ['andreo', 'the chapters on charged-particle interactions']] },
    kerma: { area: 'dosimetry', supersededBy: 'quantities', refs: [['podgorsak', 'Chapter 2'], ['attix', 'the chapters on kerma, absorbed dose and equilibrium']] },
    cavity: { area: 'dosimetry', supersededBy: 'ionchambers', refs: [['podgorsak', 'Chapter 3'], ['andreo', 'the chapters on cavity theory'], ['attix', 'the chapters on cavity theory']] },
    linac: { area: 'machines', supersededBy: 'linacprinciples', refs: [['podgorsak', 'Chapter 5'], ['karzmark', 'the chapters on accelerator components'], ['greene', '']] },
    xbeams: { area: 'beams', supersededBy: 'photonbeams', refs: [['podgorsak', 'Chapter 6'], ['khan', 'the chapters on dose distribution and scatter analysis'], ['metcalfe', '']] },
    ebeams: { area: 'beams', supersededBy: 'electronbeams', refs: [['podgorsak', 'Chapter 8'], ['khan', 'the chapter on electron beam therapy']] },
    refdos: { area: 'dosimetry', supersededBy: 'refdosimetry', refs: [['tg51', ''], ['trs398', ''], ['tg51add', ''], ['podgorsak', 'Chapter 9']] },
    protons: { area: 'particles', supersededBy: 'protonphysics', refs: [['paganetti', 'the chapters on the physics of proton interactions and range']] },
    fields: { area: 'particles', supersededBy: 'mrlinac', refs: [] },
    shielding: { area: 'protection', supersededBy: 'linacshielding', refs: [['ncrp151', ''], ['srs47', ''], ['podgorsak', 'Chapter 16']] },
    montecarlo: { area: 'physics', refs: [['seco', 'the chapters on Monte Carlo fundamentals'], ['tg105', '']] },
  };
  for (const m of M) { Object.assign(m, META[m.id] || {}); BL.addModule(m); }

  // ---------- small helpers ----------
  const arr = x => (Array.isArray(x) ? x : []);
  const str = x => (x === undefined || x === null ? '' : String(x));
  const areaName = k => { const a = arr(BL.AREAS).find(x => x && x[0] === k); return a ? a[1] : k === 'other' ? 'Other modules' : str(k); };
  const stripTags = s => str(s).replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many || one + 's');

  // ---------- pathways (roles) ----------
  // Which pathways each module serves. The 59 modules written for radiation oncology (romp) are listed here; those that teach
  // foundations or practice shared with the other pathways also serve dimp and/or hp. A module that carries its own `roles`
  // keeps them, and a module that is not listed here and has no `roles` serves every pathway.
  const RA = ['romp', 'dimp', 'hp'], RD = ['romp', 'dimp'], RH = ['romp', 'hp'], RO = ['romp'];
  const ROLE_MAP = {
    photons: RA, electrons: RA, kerma: RA, cavity: RA, linac: RO, xbeams: RO, ebeams: RO, refdos: RO, protons: RO, fields: RO, shielding: RH, montecarlo: RA,
    atomnuc: RA, quantities: RA, particleint: RA, ionchambers: RA, detectors: RA,
    photonbeams: RO, electronbeams: RO, beamdata: RO, brachysources: RO, brachysafety: RH, brachyplanning: RO, ldrbrachy: RO,
    positioning: RO, igrt: RO, motion: RO, refdosimetry: RO, reldosimetry: RO, smallfields: RO, invivo: RO,
    imagingfundamentals: RD, ctsim: RD, mri: RD, nucmed: RA, kvunits: RD, kvdosimetry: RD, kvplanning: RO,
    linacprinciples: RO, beamshaping: RO, othermachines: RO, protonphysics: RO, protonsystems: RO, mrlinac: RO,
    tpsalgorithms: RO, conformalplanning: RO, planimaging: RO, imrtplanning: RO, electronplanning: RO, stereotactic: RO, specialtechniques: RO,
    clinicalinduction: RD, anatomy: RD, statistics: RA, informatics: RA, ai: RD,
    regulation: RA, protectionpractice: RA, incidents: RA, linacshielding: RH, roomshielding: RA,
    linacacceptance: RO, linacqa: RO, imagingqa: RD, tpsqa: RO, plancheck: RO, qualitymanagement: RA,
    cellradbio: RA, fractionation: RO, radiationrisk: RA,
  };
  // The order of areas and of modules that a pathway meets first (other areas follow in BL.AREAS order).
  const ROLE_AREAS = { dimp: ['imaging', 'physics', 'dosimetry', 'qa', 'radbio', 'protection', 'professional'], hp: ['protection', 'physics', 'radbio', 'dosimetry', 'professional', 'qa', 'imaging'] };
  const ROLE_FIRST = {
    dimp: ['imagingfundamentals', 'ctsim', 'mri', 'nucmed', 'imagingqa', 'radiationrisk', 'protectionpractice'],
    hp: ['protectionpractice', 'regulation', 'radiationrisk', 'incidents', 'roomshielding', 'linacshielding', 'brachysafety', 'nucmed', 'detectors', 'atomnuc', 'quantities'],
  };
  // The three curricula written first are radiation oncology ones; others carry their own `roles`.
  const CUR_ROLES = { teap: ['romp'], abr: ['romp'], aapm: ['romp'] };
  const curRoles = k => { const c = (BL.CURRICULA || {})[k]; return c && Array.isArray(c.roles) ? c.roles : CUR_ROLES[k] || null; };
  function applyRoles() {
    for (const m of arr(BL.MODULES)) if (m && typeof m === 'object' && !Array.isArray(m.roles)) { const pr = BL.CURRICULA_PLAN && BL.CURRICULA_PLAN[m.id] && BL.CURRICULA_PLAN[m.id].roles; if (ROLE_MAP[m.id]) m.roles = ROLE_MAP[m.id].slice(); else if (Array.isArray(pr) && pr.length) m.roles = pr.slice(); }
    const C = BL.CURRICULA || {};
    for (const k of Object.keys(C)) if (C[k] && typeof C[k] === 'object' && !Array.isArray(C[k].roles) && CUR_ROLES[k]) C[k].roles = CUR_ROLES[k].slice();
  }
  const rolesOf = m => (m && Array.isArray(m.roles) && m.roles.length ? m.roles : ROLE_MAP[m && m.id] || null);
  const showAllNow = () => (BL.showAll ? BL.showAll() : true);
  const roleNow = () => (BL.role ? BL.role() : null);
  const serves = (item, role) => (BL.serves ? BL.serves(item, role) : true);

  // Every module once (a later entry with the same id replaces an earlier one), whatever else is in the list.
  function allModules() {
    applyRoles();
    const out = [], at = new Map();
    for (const m of arr(BL.MODULES)) {
      if (!m || typeof m !== 'object' || !m.id) continue;
      const id = String(m.id);
      if (at.has(id)) out[at.get(id)] = m; else { at.set(id, out.length); out.push(m); }
    }
    return out;
  }
  // The modules a trainee sees: a built-in whose successor exists is left out, and so is a module that does not serve the chosen
  // pathway (unless every section is shown, or `every` is true).
  function visible(every) {
    const all = allModules(), ids = new Set(all.map(m => String(m.id)));
    const out = all.filter(m => !(m.supersededBy && String(m.supersededBy) !== String(m.id) && ids.has(String(m.supersededBy))));
    return every || showAllNow() ? out : out.filter(m => serves(m));
  }
  // Does a question topic serve the chosen pathway: yes if any module that lists the topic does, or if no module lists it.
  function topicServes(key, role) {
    const mods = allModules().filter(m => (Array.isArray(m.topics) && m.topics.length ? m.topics.map(String) : [String(m.id)]).indexOf(String(key)) >= 0);
    return !mods.length || mods.some(m => serves(m, role));
  }
  // A tutorial serves the pathways of its modules unless it names its own; one that names no known module serves everyone.
  function tutorialRoles(t) {
    if (t && Array.isArray(t.roles) && t.roles.length) return t.roles;
    const all = allModules(), set = new Set();
    for (const id of arr(t && t.modules)) {
      const m = all.find(x => String(x.id) === String(id)), r = m ? rolesOf(m) : null;
      if (!r) return null;
      r.forEach(x => set.add(x));
    }
    return set.size ? Array.from(set) : null;
  }
  const tutorialServes = (t, role) => serves({ roles: tutorialRoles(t) }, role);
  const planOf = m => (BL.CURRICULA_PLAN && BL.CURRICULA_PLAN[m.id]) || null;
  // Ids whose saved progress counts for this module: its own and those of the modules it replaces.
  function idsFor(m) { const out = [String(m.id)]; for (const o of allModules()) if (o.supersededBy && String(o.supersededBy) === String(m.id) && String(o.id) !== String(m.id)) out.push(String(o.id)); return out; }
  const topicsOf = m => { const t = arr(m.topics).map(String); return t.length ? t : [String(m.id)]; };

  // ---------- order: areas in BL.AREAS order; within an area the pathway's own order, then section D of the coverage matrix ----------
  let planKey = null, planPos = {};
  function planIndex(m) {
    if (planKey !== BL.CURRICULA_PLAN) { planKey = BL.CURRICULA_PLAN; planPos = {}; if (planKey) Object.keys(planKey).forEach((k, i) => { planPos[k] = i; }); }
    return m.id in planPos ? planPos[m.id] : 1e6;
  }
  const cmpParts = (a, b) => { for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (a[i] === undefined ? -1 : a[i]) - (b[i] === undefined ? -1 : b[i]); if (d) return d; } return 0; };
  function loKey(m) {
    const ids = arr(m.lo).length ? arr(m.lo) : arr((planOf(m) || {}).lo);
    let best = null;
    for (const id of ids) { const p = str(id).split('.').map(x => parseInt(x, 10)); if (p.some(isNaN)) continue; if (!best || cmpParts(p, best) < 0) best = p; }
    return best;
  }
  const ABR_RANK = { G: 0, C: 1, T: 2, P: 3, O: 4 };
  function abrKey(m) {
    let best = null;
    for (const c of arr((planOf(m) || {}).abr)) {
      const x = /^([A-Z]+)(\d+)(?:\.(\d+))?/.exec(str(c)); if (!x) continue;
      const p = [x[1][0] in ABR_RANK ? ABR_RANK[x[1][0]] : 9, parseInt(x[2], 10), x[3] ? parseInt(x[3], 10) : 0];
      if (!best || cmpParts(p, best) < 0) best = p;
    }
    return best;
  }
  function orderIn(list, pathway) {
    const keyed = list.map((m, i) => ({ m: m, i: i, k: pathway === 'abr' ? abrKey(m) : loKey(m), p: planIndex(m) }));
    keyed.sort((a, b) => {
      if (pathway === 'abr') { if (!a.k !== !b.k) return a.k ? -1 : 1; } else if (!a.k !== !b.k) return a.k ? 1 : -1;   // TEAP: foundation modules with no outcome id come first
      if (a.k && b.k) { const d = cmpParts(a.k, b.k); if (d) return d; }
      return a.p - b.p || a.i - b.i;
    });
    return keyed.map(x => x.m);
  }
  // [{ key, name, mods }] for the areas that have modules, in BL.AREAS order, then any module with an unknown or missing area.
  function byArea(list, pathway) {
    const keys = arr(BL.AREAS).map(a => a[0]), groups = [], role = roleNow();
    const known = new Set(keys), first = ROLE_AREAS[role] || [], firstMods = ROLE_FIRST[role] || [];
    const ranked = first.filter(k => known.has(k)).concat(keys.filter(k => first.indexOf(k) < 0));
    for (const k of ranked.concat(['other'])) {
      const mods = list.filter(m => (k === 'other' ? !known.has(m.area) : m.area === k));
      if (!mods.length) continue;
      let ord = orderIn(mods, pathway);
      if (firstMods.length) { const rk = m => { const i = firstMods.indexOf(m.id); return i < 0 ? 99 : i; }; ord = ord.map((m, i) => [m, i]).sort((a, b) => rk(a[0]) - rk(b[0]) || a[1] - b[1]).map(x => x[0]); }
      groups.push({ key: k, name: areaName(k), mods: ord });
    }
    return groups;
  }
  const flat = pathway => byArea(visible(), pathway).reduce((a, g) => a.concat(g.mods), []);

  // ---------- questions: counts by topic (built once per bank) ----------
  let QI = null, QK = '';
  function qIndex() {
    const B = arr(BL.BANK), k = B.length + ':' + (B.length ? str(B[0] && B[0].id) + '/' + str(B[B.length - 1] && B[B.length - 1].id) : '');
    if (QI && k === QK) return QI;
    QI = Object.create(null); QK = k;
    for (const q of B) {
      if (!q || q.t === undefined) continue;
      const e = QI[q.t] || (QI[q.t] = { mc: [], sa: [], wp: [] });
      e[q.kind === 'sa' ? 'sa' : q.kind === 'wp' ? 'wp' : 'mc'].push(q.id);
    }
    return QI;
  }
  const qCounts = t => qIndex()[t] || { mc: [], sa: [], wp: [] };
  const quizRec = () => { const r = BL.store.get('quiz', null); return r && typeof r === 'object' ? r : {}; };

  // ---------- progress ----------
  const prog = () => { const p = BL.store.get('modules', {}); return p && typeof p === 'object' ? p : {}; };
  // The flags of one module in a saved 'modules' record (the module's own and those of the modules it replaces).
  function flagsIn(all, m) {
    const p = {}; if (!all || typeof all !== 'object') return p;
    for (const id of idsFor(m)) { const o = all[id]; if (!o || typeof o !== 'object') continue; for (const k of Object.keys(o)) { if (k === 't') p.t = Math.max(p.t || 0, o.t || 0); else if (o[k]) p[k] = o[k]; } }
    return p;
  }
  const flags = m => flagsIn(prog(), m);
  function tutorialsFor(m) {
    const mine = new Set(idsFor(m)), named = new Set(arr(m.tutorials).map(String)), out = [];
    for (const t of arr(BL.TUTORIALS)) if (t && t.id && (named.has(String(t.id)) || arr(t.modules).some(x => mine.has(String(x))))) out.push(t);
    return out;
  }
  function tutorialDoneIn(st, id, p) {
    const e = st && typeof st === 'object' ? st[id] : null;
    if (e === true || (e && typeof e === 'object' && (e.done || e.complete || e.finished))) return true;
    return !!(p && p.tut && p.tut[id]);
  }
  const tutorialDone = (id, p) => tutorialDoneIn(BL.store.get('tutorials', {}), id, p);
  // ---------- practical questions: what each answer is worth ----------
  // The questions of a tutorial are its `ask` entries; a trainee's answers are in the saved 'tutorials' record under
  // <tutorial id>.a['<step>.<question>']. A question with a number as its answer counts 1 when the latest check was right. A written
  // question counts when the trainee marked it themselves (`mk`: 2 covered, 1 partly, 0 missed): 1 for covered, 0.5 for partly. A mark
  // given after the model answer was seen first (`sf`) counts at most as partly. An unmarked written answer, a wrong number and a
  // number not yet checked count nothing. The mark is the trainee's own and is not checked.
  const asksOf = s => (s && s.ask ? (Array.isArray(s.ask) ? s.ask : [s.ask]) : []);
  const isNumAsk = a => !!a && a.ans !== undefined && a.ans !== null && isFinite(Number(a.ans));
  // The model answer was seen first: the trainee pressed "show the model answer without answering" (sf), or an older record holds an
  // answer that was shown but not written (shown, fewer than 12 letters or digits of text).
  function seenFirst(e) {
    if (!e || typeof e !== 'object') return false;
    if (e.sf === true) return true;
    return e.shown === true && (String(e.text || '').match(/[\p{L}\p{N}]/gu) || []).length < 12;
  }
  function writtenMark(e) {            // the mark that counts: 0, 1 or 2 (a mark after the model answer was seen first is at most 1); -1 for none
    const mk = e && typeof e.mk === 'number' && isFinite(e.mk) ? Math.max(0, Math.min(2, Math.round(e.mk))) : -1;
    return mk >= 0 && seenFirst(e) ? Math.min(mk, 1) : mk;
  }
  function askCredit(q, e) {
    if (!q || !e || typeof e !== 'object') return 0;
    if (isNumAsk(q)) return e.ok === true ? 1 : 0;
    const mk = writtenMark(e);
    return mk >= 2 ? 1 : mk === 1 ? 0.5 : 0;
  }
  const tutorialAsks = t => { const out = []; arr(t && t.steps).forEach((s, k) => asksOf(s).forEach((q, i) => out.push({ key: k + '.' + i, q: q }))); return out; };
  // The practical questions of some tutorials against a saved 'tutorials' record: every question is one item worth up to 1; a tutorial with
  // no questions is one item, worth 1 when finished (`finished(id)`). { items, questions, credit, qCredit, share }: share = credit / items;
  // qCredit is the credit of the questions alone.
  function practicalOf(tuts, rec, finished) {
    const st = rec && typeof rec === 'object' ? rec : {}, out = { items: 0, questions: 0, credit: 0, qCredit: 0, share: 0 };
    for (const t of tuts) {
      const asks = tutorialAsks(t), e = st[t.id], a = e && typeof e === 'object' && e.a && typeof e.a === 'object' ? e.a : {};
      const fin = !!(finished && finished(t.id));
      out.items++; out.questions += asks.length;
      if (!fin) continue;                                  // a tutorial's answers count only once it is finished
      if (!asks.length) { out.credit++; continue; }        // a finished tutorial with no questions counts 1
      let c = 0; for (const x of asks) c += askCredit(x.q, a[x.key]);
      out.qCredit += c; out.credit += c / asks.length;
    }
    out.share = out.items ? out.credit / out.items : 0;
    return out;
  }
  // The practical share of one module: the mean over its tutorials of (finished ? questions secure / questions : 0). rec: a saved 'tutorials' record, modsRec: a saved 'modules'
  // record (both the saved ones when left out).
  function practicalShare(m, rec, modsRec) {
    const st = rec === undefined ? BL.store.get('tutorials', {}) : rec, p = flagsIn(modsRec === undefined ? prog() : modsRec, m);
    return practicalOf(tutorialsFor(m), st, id => tutorialDoneIn(st, id, p));
  }
  // What counts, in one rule (shown on the home page, the module page and the study plan, from PROGRESS_RULE below):
  //   a lesson is read when the trainee scrolls to its end (opening it is only "opened"); a question is secure when the latest
  //   answer to it was right (attempted is every question answered at least once); a tutorial is finished when at least half of
  //   its questions were answered, as the tutorial page itself requires, and a module's practical share is the mean over its tutorials
  //   of (finished ? the share of its practical questions that are secure : 0), a right number 1, a written answer marked covered 1, partly 0.5
  //   (see askCredit); a finished tutorial with no questions counts 1. Answers in an unfinished tutorial count nothing, so the share is never above
  //   the share of finished tutorials.
  // Saved progress from before this rule loads unchanged. A record that holds only `read: true` was written when opening a
  // lesson set it, so it now counts as opened, not read; a question answered wrong at its latest attempt is attempted, not secure.
  // So no module's value rises on loading an older record, and the study plan's ticks follow the same figures.
  const PROGRESS_RULE = 'A lesson counts as read when you scroll to its end, a question counts as secure only when your latest answer to it was right, and a practical question counts when its number was right or you marked your own written answer as covered (half for partly) once you have finished its tutorial; opening a page or answering wrongly adds nothing.';
  // 0 not attempted, 1 attempted but the latest answer was not right, 2 secure. kind: 'mc', 'sa' or 'wp'. rec is the saved 'quiz' record.
  function qState(rec, kind, id) {
    if (kind === 'mc') {
      const s = (rec.seen || {})[id]; if (!s || !s.n) return 0;
      return (s.last !== undefined ? s.last : s.ok >= s.n) ? 2 : 1;
    }
    if (kind === 'wp') {
      const s = (rec.wp || {})[id]; if (!s || !s.n) return 0;
      return (s.last !== undefined ? s.last === 2 : s.ok >= s.n) ? 2 : 1;
    }
    const s = (rec.sa || {})[id]; if (!s) return 0;
    return s.marks > 0 && s.score / s.marks >= 0.8 ? 2 : 1;
  }
  // The one counting rule for questions (the home page, the module pages, the About page and the progress file all use it): a question
  // is attempted when the record holds an answer to it of any kind (multiple choice, written or worked), and secure when the latest
  // answer was right. questions: bank entries ({ id, kind }); rec: the saved 'quiz' record. Returns { total, attempted, secure }.
  function countRecord(rec, questions) {
    const r = rec && typeof rec === 'object' ? rec : {}, out = { total: 0, attempted: 0, secure: 0 };
    for (const q of questions || []) {
      if (!q) continue;
      out.total++;
      const s = qState(r, q.kind === 'sa' ? 'sa' : q.kind === 'wp' ? 'wp' : 'mc', q.id);
      if (s) out.attempted++;
      if (s === 2) out.secure++;
    }
    return out;
  }
  // { total, attempted, secure } over the questions of the given topics (rec: a saved 'quiz' record; the saved one when left out)
  function questionStats(topics, rec) {
    const qs = [];
    for (const t of topics) { const c = qCounts(t); for (const k of ['mc', 'sa', 'wp']) for (const id of c[k]) qs.push({ id: id, kind: k }); }
    return countRecord(rec === undefined ? quizRec() : rec, qs);
  }
  // Share of a module done: read to the end, practised (experiments opened, assignments finished), questions secure, tutorials finished.
  // Only the parts a module has count, so a module with no tutorial is not held back by one.
  BL.moduleProgress = function (m, depth) {
    m = m || {};
    if (m.supersededBy && String(m.supersededBy) !== String(m.id) && !(depth > 3)) {
      const s = allModules().find(x => String(x.id) === String(m.supersededBy));
      if (s) return BL.moduleProgress(s, (depth || 0) + 1);
    }
    const p = flags(m), as = BL.store.get('assign', {}) || {}, parts = [];
    const q = questionStats(topicsOf(m)), tot = q.total, tried = q.attempted, secure = q.secure;
    const hasLab = arr(m.scenes).length + arr(m.links).length > 0, nAs = arr(m.assign).length;
    const adone = arr(m.assign).filter(a => as[a] && as[a].done).length;
    const read = !!p.end;
    parts.push([0.2, read ? 1 : 0]);
    if (hasLab || nAs) parts.push([0.25, ((hasLab ? (p.lab ? 1 : 0) : 0) + (nAs ? adone / nAs : 0)) / ((hasLab ? 1 : 0) + (nAs ? 1 : 0))]);
    if (tot) parts.push([0.35, Math.min(1, secure / Math.min(tot, 20))]);
    const tuts = tutorialsFor(m), tdone = tuts.filter(t => tutorialDone(t.id, p)).length, pr = practicalShare(m);
    if (tuts.length) parts.push([0.2, pr.share]);        // mean over the tutorials of (finished ? share of its questions secure : 0)
    let w = 0, v = 0; for (const x of parts) { w += x[0]; v += x[0] * x[1]; }
    return { value: w ? Math.min(1, v / w) : 0, tried: tried, attempted: tried, secure: secure, total: tot, read: read, opened: !!(p.opened || p.read || p.end), lab: !!p.lab, assigned: adone, tutorials: tuts.length, tutorialsDone: p.tutorial === true ? tuts.length : tdone, practical: { questions: pr.questions, secure: pr.qCredit, share: pr.share } };
  };
  // what: 'opened' (the page was opened), 'read' (the end of the lesson was reached), 'lab', 'tutorial' or 'assign'. 'read' also writes
  // the `end` flag that the progress figures look for, so an older record with only `read` is not counted as read to the end.
  BL.touchModule = function (id, what) {
    if (!id || !what) return;
    const p = prog(); p[id] = Object.assign({}, p[id], { [what]: true }, what === 'read' ? { end: true } : null, { t: Date.now() }); BL.store.set('modules', p);
    try { if (BL.activity) BL.activity.mark(what === 'read' || what === 'opened' ? 'lesson' : what); } catch (e) { /* the streak is a convenience */ }
    if (what === 'read') { try { if (BL.missions) { const m = allModules().find(x => String(x.id) === String(id)); BL.missions.complete('home-firstlesson', { value: m ? str(m.title) : String(id), note: 'Read' }); } } catch (e) { /* missions are optional */ } }
  };
  if (BL.addMission) BL.addMission({ id: 'home-firstlesson', section: 'home', title: 'Read your first lesson', level: 1, auto: true, goal: 'Open any module of the syllabus and read its lesson to the end.',
    learn: 'Each lesson ends with the facts worth remembering; the questions and simulators of the module test exactly those.' });
  // while the home page is built each module's progress is worked out once (mpMemo, a Map for the length of one enter); otherwise as asked
  let mpMemo = null;
  const mpOf = m => { if (!mpMemo) return BL.moduleProgress(m); let v = mpMemo.get(m); if (!v) { v = BL.moduleProgress(m); mpMemo.set(m, v); } return v; };
  const overall = list => (list.length ? list.reduce((s, m) => s + mpOf(m).value, 0) / list.length : 0);

  // ---------- saved view state: pathway, which areas are open ----------
  const ss = () => { const s = BL.store.get('syllabus', {}); return { pathway: s && s.pathway === 'abr' ? 'abr' : 'teap', open: (s && s.open && typeof s.open === 'object') ? s.open : {} }; };
  const ssSave = patch => BL.store.set('syllabus', Object.assign(ss(), patch));

  // ---------- curriculum text ----------
  let loCache = null, loFor = null;
  function loMap() {
    if (loCache && loFor === BL.CURRICULA) return loCache;
    loFor = BL.CURRICULA; loCache = {};
    const walk = (x, d) => {
      if (!x || typeof x !== 'object' || d > 8) return;
      if (Array.isArray(x)) { for (const y of x) walk(y, d + 1); return; }
      if (x.id && typeof x.text === 'string') loCache[x.id] = x.text; else if (x.id && typeof x.title === 'string') loCache[x.id] = x.title;
      for (const k of ['areas', 'topics', 'los', 'els']) if (x[k]) walk(x[k], d + 1);
    };
    try { if (BL.CURRICULA) for (const k of Object.keys(BL.CURRICULA)) walk(BL.CURRICULA[k].areas, 0); } catch (e) { loCache = {}; }
    return loCache;
  }

  BL.syllabus = { visible: visible, all: allModules, byArea: byArea, flat: flat, orderIn: orderIn, areaName: areaName, tutorialsFor: tutorialsFor, tutorialDone: tutorialDone, askCredit: askCredit, seenFirst: seenFirst, practicalShare: practicalShare, counts: qCounts, questionStats: questionStats, countRecord: countRecord, topicsOf: topicsOf, progressRule: PROGRESS_RULE, overall: overall, loText: id => loMap()[id],
    rolesOf: rolesOf, applyRoles: applyRoles, topicServes: topicServes, tutorialRoles: tutorialRoles, tutorialServes: tutorialServes, roleMap: ROLE_MAP, curriculumRoles: curRoles, curriculaFor: curriculaFor };
  BL.alias('role', 'home');
  // Study-plan items (BL.plan, when that section exists): { over: [...], soon: [...] }, not done, for the chosen pathway.
  function dueItems(days) {
    const out = { over: [], soon: [] };
    try {
      if (!BL.plan || typeof BL.plan.dueSoon !== 'function') return out;
      const d = new Date(), today = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      for (const it of arr(BL.plan.dueSoon(days === undefined || days === null ? 7 : days))) {
        if (!it || it.done || (Array.isArray(it.roles) && it.roles.length && !serves(it))) continue;
        (str(it.due).slice(0, 10) < today ? out.over : out.soon).push(it);
      }
    } catch (e) { /* the plan is optional */ }
    return out;
  }
  // ---------- by learning outcome ----------
  // The nine curricula, and which three belong to each pathway. A record with no pathway is offered all nine.
  const OUTCOME_CURRICULA = ['teap', 'abr', 'aapm', 'dimp_teap', 'dimp_abr', 'dimp_aapm', 'hp_iaea', 'hp_abhp', 'hp_anz'];
  const ROLE_CURRICULA = { romp: ['teap', 'abr', 'aapm'], dimp: ['dimp_teap', 'dimp_abr', 'dimp_aapm'], hp: ['hp_iaea', 'hp_abhp', 'hp_anz'] };
  const isObj = x => x !== null && typeof x === 'object' && !Array.isArray(x);
  // the local calendar date of a moment (the trainee's own day, as the activity record keeps it), never the UTC one
  const isoDate = ms => { const d = new Date(ms); return isFinite(d.getTime()) ? d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') : ''; };
  // The curricula a saved state is read against: the three of its pathway (state.role), else all nine (only those the program holds).
  function outcomeCurricula(state) {
    const C = BL.CURRICULA || {}, role = isObj(state) ? state.role : null, have = k => !!(C[k] && isObj(C[k]) && arr(C[k].areas).length);
    return (ROLE_CURRICULA[role] || OUTCOME_CURRICULA).filter(have);
  }
  // One row per learning outcome of a curriculum, in the curriculum's own order, read from a saved state ({ quiz, modules, tutorials, ... }).
  // The modules of an outcome are those of the Curriculum map page (BL.learn.mapIndex), so the two pages never disagree. Over those modules
  // (a module replaced by a successor counts as the successor, once): read = lessons read to the end; attempted, secure and total = their
  // questions by the one counting rule (countRecord); practicalSecure and practicalTotal = their practical questions (askCredit: a right
  // number 1, a written answer marked covered 1, partly 0.5); last = the date of the latest activity the record holds (YYYY-MM-DD), '' when none.
  function byOutcome(state, key) {
    const st = isObj(state) ? state : {}, C = (BL.CURRICULA || {})[key];
    if (!C || !Array.isArray(C.areas)) return [];
    const quiz = isObj(st.quiz) ? st.quiz : {}, modsRec = isObj(st.modules) ? st.modules : {}, tutRec = isObj(st.tutorials) ? st.tutorials : {};
    const ix = BL.learn && typeof BL.learn.mapIndex === 'function' ? (BL.learn.mapIndex().idx[key] || {}) : {};
    const all = allModules(), byId = new Map(all.map(m => [String(m.id), m]));
    const resolve = id => { let m = byId.get(String(id)), n = 0; while (m && m.supersededBy && String(m.supersededBy) !== String(m.id) && byId.has(String(m.supersededBy)) && n++ < 4) m = byId.get(String(m.supersededBy)); return m || null; };
    const stamp = v => (isObj(v) && typeof v.t === 'number' && isFinite(v.t) ? v.t : 0);
    const per = new Map(), tutFlags = {};                                                    // per module: what does not depend on the outcome
    const of = m => {
      const k = String(m.id); let e = per.get(k); if (e) return e;
      const qs = []; for (const t of topicsOf(m)) { const c = qCounts(t); for (const kd of ['mc', 'sa', 'wp']) for (const id of c[kd]) qs.push({ id: id, kind: kd }); }
      const f = flagsIn(modsRec, m);
      const tuts = tutorialsFor(m); for (const t of tuts) tutFlags[t.id] = f;
      e = { m: m, read: !!f.end, t: f.t || 0, qs: qs, tuts: tuts }; per.set(k, e); return e;
    };
    const rows = [];
    for (const a of C.areas) for (const tp of arr(a.topics)) for (const l of arr(tp.los)) {
      const mods = ix[l.id] ? ix[l.id].mods.slice() : [], seen = new Set(), es = [];
      for (const id of mods) { const m = resolve(id); if (m && !seen.has(String(m.id))) { seen.add(String(m.id)); es.push(of(m)); } }
      const qseen = new Set(), qs = [], tseen = new Set(), tuts = [];
      let last = 0, read = 0;
      for (const e of es) {
        if (e.read) read++;
        last = Math.max(last, e.t);
        for (const q of e.qs) if (!qseen.has(q.id)) { qseen.add(q.id); qs.push(q); }
        for (const t of e.tuts) if (!tseen.has(String(t.id))) { tseen.add(String(t.id)); tuts.push(t); }
      }
      const c = countRecord(quiz, qs);
      for (const q of qs) { const v = q.kind === 'sa' ? (quiz.sa || {})[q.id] : q.kind === 'wp' ? (quiz.wp || {})[q.id] : (quiz.seen || {})[q.id]; last = Math.max(last, stamp(v)); }
      const pr = practicalOf(tuts, tutRec, id => tutorialDoneIn(tutRec, id, tutFlags[id]));
      const pTotal = pr.questions, pSecure = pr.qCredit;
      for (const t of tuts) { const e = tutRec[t.id], rec = isObj(e) && isObj(e.a) ? e.a : {}; for (const x of tutorialAsks(t)) { const r = rec[x.key]; if (isObj(r) && typeof r.mt === 'number') last = Math.max(last, r.mt); } }
      rows.push({ id: l.id, text: str(l.text), area: str(a.title), modules: mods, moduleCount: es.length, read: read, attempted: c.attempted, secure: c.secure, total: c.total, practicalSecure: pSecure, practicalTotal: pTotal, last: last ? isoDate(last) : '' });
    }
    return rows;
  }
  BL.syllabus.byOutcome = byOutcome; BL.syllabus.outcomeCurricula = outcomeCurricula;
  BL.syllabus.dueItems = dueItems;

  // Shared page furniture for the front door, learning and assessment pages (DESIGN.md 3c and 3b): a page head, meters,
  // bar rows. Other files in this area read them from BL.pg when their view opens.
  BL.addStyle('pg', `
    .pg { display: flex; flex-direction: column; gap: var(--sp-5); }
    .pg-head { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 12px 28px; }
    .pg-head-main { flex: 1 1 440px; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
    .pg-head-side { flex: 0 1 400px; min-width: min(100%, 260px); display: flex; flex-direction: column; gap: 6px; }
    .pg-title { font-size: var(--t-3xl); letter-spacing: 0; }
    h1.pg-title.pg-h1 { font-size: calc(34px * var(--ts)); }
    .pg-lead { color: var(--ink-2); font-size: var(--t-l); max-width: 72ch; line-height: 1.5; }
    .pg-sub { color: var(--ink-3); font-size: var(--t-s); }
    .pg-sec { display: flex; flex-direction: column; gap: var(--sp-3); }
    .pg-sec-h { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 14px; }
    .pg-sec-h h2 { font-size: var(--t-xl); min-width: 0; overflow-wrap: anywhere; }
    .pg-sec-h .grow { flex: 1 1 220px; min-width: 0; }      /* a note beside a section title moves under it rather than squeezing (the curriculum map at 390 px) */
    .pg-cols { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(300px, 1fr); gap: var(--sp-4); align-items: start; }
    @media (max-width: 900px) { .pg-cols { grid-template-columns: minmax(0, 1fr); } }
    .ui-dash > .span-all { grid-column: 1 / -1; }
    .panel.warn { border-left: 3px solid var(--warn); }
    .pg-meter { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 4px 12px; align-items: center; }
    .pg-meter .bar { grid-column: 1 / -1; height: 8px; border-radius: 4px; } .pg-meter .bar > i { border-radius: 4px; }
    .pg-meter b { font-family: var(--font-m); font-weight: 500; font-variant-numeric: tabular-nums; }
    /* the rows share one set of columns, so the numbers' column is as wide as the longest number and no wider */
    .hb { display: grid; grid-template-columns: minmax(96px, 220px) minmax(0, 1fr) max-content; gap: 10px 12px; }
    .hb > .hb-row { grid-column: 1 / -1; }
    .hb-row { display: grid; grid-template-columns: minmax(96px, 220px) minmax(0, 1fr) max-content; gap: 4px 12px; align-items: center; font-size: var(--t-s); }
    @supports (grid-template-columns: subgrid) { .hb > .hb-row { grid-template-columns: subgrid; } }
    .hb-row .hb-n { white-space: nowrap; font-family: var(--font-m); font-variant-numeric: tabular-nums; text-align: right; color: var(--ink); }
    .hb-row .hb-sub { grid-column: 2 / 4; color: var(--ink-3); font-size: var(--t-xs); margin-top: -2px; }
    .hb-track { position: relative; height: 12px; border-radius: 6px; background: var(--well); overflow: hidden; }
    .hb-track > i { position: absolute; left: 0; top: 0; bottom: 0; background: var(--s1); border-radius: 6px; }
    .hb-track > u { position: absolute; top: 0; bottom: 0; width: 2px; background: var(--ink-2); text-decoration: none; }
    .hb-track.light > i { background: var(--ink-3); opacity: .6; }
    .pg-empty { color: var(--ink-3); font-size: var(--t-s); padding: var(--sp-3) 0; }
    .hb.is-thin .hb-track { height: 8px; } .hb.is-thin .hb-track, .hb.is-thin .hb-track > i { border-radius: var(--r-xs); }
    .hb.is-neutral .hb-track { background: var(--line); } .hb.is-neutral .hb-track > i { background: var(--ink-3); opacity: 1; }
    @media (max-width: 560px) { .hb, .hb-row { grid-template-columns: minmax(0, 1fr) max-content; } .hb-row .hb-track { grid-column: 1 / -1; grid-row: 2; } .hb-row .hb-sub { grid-column: 1 / -1; } h1.pg-title.pg-h1 { font-size: calc(28px * var(--ts)); } .pg-title { font-size: calc(26px * var(--ts)); } }
  `);
  // The calm page: hairlines and space instead of boxes, one 34 px title (28 on a phone), one accent,
  // tiles as one strip. It applies to every page built on .pg (questions, missions, tutorials, data, assignments, plan, map,
  // library, the MR physics hub and the rest); a page that needs something louder says so in its own rule.
  BL.addStyle('pg-calm', `
    .pg [hidden] { display: none !important; }
    h1.pg-title { font-size: calc(34px * var(--ts)); line-height: 1.15; }
    .pg-head { gap: 6px 28px; }
    .pg-lead { font-size: var(--t-m); line-height: 1.5; color: var(--ink-2); max-width: 68ch; }
    .pg .ui-tiles, .pg .ui-tiles.dense { gap: var(--sp-2) var(--sp-6); margin-left: 0; clip-path: none; padding: var(--sp-3) 0; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); grid-template-columns: repeat(auto-fit, minmax(min(100%, 150px), 1fr)); }
    .pg .ui-tiles .ui-tile, .pg .ui-tiles.dense .ui-tile, .pg .panel .ui-tiles.dense .ui-tile, .pg .card .ui-tiles.dense .ui-tile { background: none; border: 0; border-radius: 0; padding: 0; box-shadow: none; }
    .pg .ui-tiles .ui-tile[data-state] { padding-left: 10px; border-left: 3px solid var(--line-2); }
    .pg .ui-tiles .ui-tile[data-state="good"] { border-left-color: var(--good); } .pg .ui-tiles .ui-tile[data-state="warn"] { border-left-color: var(--warn); } .pg .ui-tiles .ui-tile[data-state="bad"] { border-left-color: var(--bad); }
    .pg .ui-tiles.dense .ui-tile-num, .pg .ui-tiles .ui-tile-num { font-size: calc(20px * var(--ts)); }
    .pg .ui-tiles .ui-tile::before { display: none; }
    .pg .panel, .pg .card, .pg .ui-panel { background: none; border: 0; border-top: 1px solid var(--line); border-radius: 0; box-shadow: none; }
    .pg .callout, .pg .callout.warn, .pg .callout.good, .pg .callout.bad, .pg .callout.tip { background: none; border-top-color: transparent; border-right-color: transparent; border-bottom-color: transparent; border-radius: 0; padding: 6px 0 6px 14px; }
    .syl-lesson .callout, .syl-lesson .callout.warn, .syl-lesson .callout.good, .syl-lesson .callout.bad, .syl-lesson .callout.tip { background: none; border-top-color: transparent; border-right-color: transparent; border-bottom-color: transparent; border-radius: 0; padding: 6px 0 6px 14px; }
    .pg .ui-disc { background: none; border: 0; border-top: 1px solid var(--line); border-radius: 0; box-shadow: none; }
    .pg .ui-disc > .ui-disc-body { padding-inline: 0; }
    .pg .card.pad, .pg .pad { padding: var(--sp-4) 0; }
    .pg .panel > header { border-bottom: 0; padding: var(--sp-3) 0 0; min-height: 0; }
    .pg .panel > .body { padding: var(--sp-3) 0 var(--sp-2); }
    @media (max-width: 560px) { h1.pg-title { font-size: calc(28px * var(--ts)); } .pg-head { gap: 4px; } }
  `);
  const pgBar = (f, cls) => { const b = h('div', { class: 'bar' + (cls ? ' ' + cls : ''), role: 'presentation' }, h('i')); b.firstChild.style.width = Math.round(100 * Math.max(0, Math.min(1, f || 0))) + '%'; return b; };
  // pgHead({ eyebrow, title, lead, h1, id, titleId, leadId, after, side }): the title row of a page. The title is the page's h1 unless h1 is false;
  // h1: true (the home page) also uses the larger size.
  function pgHead(o) {
    return h('header', { class: 'pg-head', id: o.id || null },
      h('div', { class: 'pg-head-main' }, o.eyebrow ? h('div', { class: 'wb-eyebrow legend' }, o.eyebrow) : null,
        h(o.h1 === false ? 'h2' : 'h1', { class: 'pg-title' + (o.h1 === true ? ' pg-h1' : ''), id: o.titleId || null }, o.title), o.lead ? h('p', { class: 'pg-lead', id: o.leadId || null }, o.lead) : null, o.after || null),
      o.side ? h('div', { class: 'pg-head-side' }, o.side) : null);
  }
  const pgMeter = (label, f, text, id) => h('div', { class: 'pg-meter' }, h('span', { class: 'small', text: label }), h('b', { text: text, id: id || null }), pgBar(f));
  // hbars([{ label, value (0..1), text, sub, light, mark (0..1), title }], { id, label, tone, thin }): horizontal bars with the number
  // beside each. The numbers' column is as wide as the longest number (every row shares it). tone: 'neutral' draws the bar in quiet
  // ink on a hairline track (coverage, not achievement); thin: true makes the track 8 px. A full bar fills its whole track.
  function hbars(rows, o) {
    o = o || {};
    return h('div', { class: 'hb' + (o.tone === 'neutral' ? ' is-neutral' : '') + (o.thin ? ' is-thin' : ''), id: o.id || null, role: 'list', 'aria-label': o.label || null }, rows.map(r => h('div', { class: 'hb-row', role: 'listitem' },
      h('span', { text: r.label }), h('div', { class: 'hb-track' + (r.light ? ' light' : ''), title: r.title || null }, (() => { const i = h('i'); i.style.width = Math.round(100 * Math.max(0, Math.min(1, r.value || 0))) + '%'; return i; })(),
        r.mark !== undefined && r.mark !== null ? (() => { const u = h('u'); u.style.left = 'calc(' + Math.round(100 * Math.max(0, Math.min(1, r.mark))) + '% - 1px)'; return u; })() : null),
      h('span', { class: 'hb-n', text: r.text }), r.sub ? h('span', { class: 'hb-sub', text: r.sub }) : null)));
  }
  BL.pg = { head: pgHead, meter: pgMeter, bars: hbars, bar: pgBar };

  BL.addStyle('syl', `
    .syl-due ul { list-style: none; padding: 0; margin: 4px 0 0; display: grid; gap: 4px; } .syl-due li { display: flex; flex-wrap: wrap; gap: 2px 10px; align-items: baseline; }
    .syl-steps { padding-left: 0; list-style: none; counter-reset: syl; display: grid; gap: 8px; font-size: var(--t-s); } .syl-steps li { counter-increment: syl; display: grid; grid-template-columns: 24px minmax(0, 1fr); gap: 10px; align-items: start; }
    .syl-steps li::before { content: counter(syl); display: grid; place-items: center; width: 22px; height: 22px; border-radius: 50%; background: var(--tint); color: var(--accent); font-family: var(--font-m); font-size: var(--t-xs); }
    .syl-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; }
    .syl-areas { border-top: 1px solid var(--line); }
    .syl-areas.is-empty { border: 0; }
    .syl-area { min-width: 0; scroll-margin-top: calc(var(--top-h, 53px) + 12px); }
    .syl-area + .syl-area { border-top: 1px solid var(--line); }
    .syl-area-h { display: grid; grid-template-columns: 18px minmax(0, 1fr) auto 120px 4.4em; align-items: center; gap: 12px; width: 100%; min-height: 50px; padding: 8px 4px; background: none; border: 0; text-align: left; cursor: pointer; color: var(--ink); font: inherit; }
    .syl-area-h:hover .syl-an { color: var(--accent); }
    .syl-area-h:focus-visible { outline-offset: -2px; }
    .syl-an { font-family: var(--font-d); font-weight: 600; font-size: var(--t-l); letter-spacing: .01em; min-width: 0; }
    .syl-area-n { font-size: var(--t-s); color: var(--ink-3); white-space: nowrap; }
    .syl-area-p { font-family: var(--font-m); font-size: var(--t-s); color: var(--ink-2); text-align: right; }
    .syl-chev { flex: none; color: var(--ink-3); transition: transform var(--t-mid) var(--ease); }
    .syl-area-h[aria-expanded="true"] .syl-chev { transform: rotate(90deg); }
    .syl-body { padding: 2px 4px 16px 34px; } .syl-body[hidden] { display: none; }
    .syl-body.grid { grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr)); gap: 8px; }
    .module { gap: 8px; padding: 14px 16px; }
    .module h3 { font-size: var(--t-l); }
    .module .no { font-family: var(--font-d); font-size: var(--t-xs); letter-spacing: .08em; text-transform: uppercase; color: var(--ink-3); }
    .module .syl-mc { display: flex; gap: 14px; flex-wrap: wrap; font-size: var(--t-s); color: var(--ink-3); } .module .syl-mc span { display: inline-flex; gap: 5px; align-items: center; }
    .syl-mod.module { gap: 6px; padding: 10px 0; border: 0; border-top: 1px solid var(--line); border-radius: 0; background: none; box-shadow: none; }
    .syl-mod.module:hover h3, .syl-mod.module:focus-visible h3 { color: var(--accent); text-decoration: underline; }
    .syl-mod h3 { font-size: calc(15.5px * var(--ts)); line-height: 1.25; }
    .syl-mod p { font-size: var(--t-s); line-height: 1.45; }
    .syl-mod .foot { gap: 10px; }
    .syl-clamp { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
    .syl-note { display: flex; flex-direction: column; gap: 4px; padding-top: var(--sp-4); border-top: 1px solid var(--line); color: var(--ink-2); font-size: var(--t-s); max-width: 100ch; }
    .syl-note h2 { font-size: var(--t-l); color: var(--ink); }
    @media (max-width: 767.98px) {
      .syl-area-h { grid-template-columns: 18px minmax(0, 1fr) auto; padding: 8px 4px; gap: 10px; }
      .syl-area-h .bar { display: none; } .syl-area-n { display: none; }
      .syl-body { padding: 2px 4px 14px; }
    }
    .syl-lo { list-style: none; padding: 0; margin: 8px 0 0; display: grid; gap: 6px; } .syl-lo li { display: flex; gap: 10px; align-items: baseline; } .syl-lo b { font-family: var(--font-m); font-weight: 500; flex: none; min-width: 3.4em; color: var(--ink-2); font-size: var(--t-s); }
    .syl-item { display: flex; gap: 10px; align-items: center; padding: 10px 0; border-top: 1px solid var(--line); } .syl-item:first-child { border-top: 0; }
    .syl-item .grow { min-width: 0; }
    .syl-refs { list-style: none; padding: 0; margin: 0; display: grid; gap: 12px; max-width: 90ch; } .syl-refs li { padding-left: 12px; border-left: 2px solid var(--line-2); }
    .syl-tick { display: inline-flex; align-items: center; justify-content: center; width: 18px; color: var(--ink-3); flex: none; } .syl-tick.on { color: var(--good); }
    .syl-ticks { display: grid; gap: 6px; font-size: var(--t-s); } .syl-ticks > div { display: flex; gap: 8px; align-items: center; }
    .syl-hit { display: block; padding: 8px 10px; border-radius: 6px; text-decoration: none; color: var(--ink); border: 1px solid transparent; } .syl-hit:hover, .syl-hit:focus-visible { background: var(--well); border-color: var(--line); }
    .syl-hit mark { background: var(--tint); color: inherit; border-radius: 2px; padding: 0 1px; }
    .btn.syl-act { display: flex; gap: 12px; align-items: flex-start; justify-content: flex-start; white-space: normal; text-align: left; height: auto; padding: 10px 14px; max-width: 100%; }
    .syl-act b { font-family: var(--font-d); letter-spacing: .02em; } .syl-act .small { display: block; font-family: var(--font-b); font-weight: 400; letter-spacing: 0; color: var(--ink-2); margin-top: 2px; }
    .syl-act .ui-icon { margin-top: 2px; color: var(--accent); }
    .syl-welcome p + p { margin-top: 8px; }
  `);

  const bar = pgBar;
  const pctText = p => (p.value >= 0.95 ? 'Done' : p.value > 0 ? Math.round(100 * p.value) + '%' : 'Not started');
  const nQuestions = m => topicsOf(m).reduce((a, t) => { const c = qCounts(t); return a + c.mc.length + c.sa.length + c.wp.length; }, 0);
  const icon = (n, s) => BL.ui.icon(n, { size: s || 16 });
  const chev = () => BL.ui.icon('chevron-right', { size: 16, class: 'syl-chev' });
  const SEC_ICON = { bench: 'atom', linac: 'beam', tank: 'drop', tps: 'target', chamber: 'chamber', mlc: 'grid', imaging: 'scan', ct: 'scan', detectors: 'chamber', geom: 'ruler', uncert: 'chart', shielding: 'shield', beams: 'beam', brachy: 'target', motion: 'crosshair', radbio: 'flask', qa: 'check', kv: 'beam', particles: 'atom', mrl: 'layers' };
  const secIcon = id => SEC_ICON[id] || 'flask';

  // ---------- home ----------
  const roleShort = r => { const x = arr(BL.ROLES).find(y => y[0] === r); return x ? (x[2] || x[1]) : str(r); };
  // What each pathway is, in two lines, and what the home page says to it.
  const PATHWAYS = {
    romp: { who: 'For radiation oncology medical physics trainees and registrars, from first year to the examinations.',
      covers: 'Covers the ACPSEM TEAP ROMP framework and the ABR Therapeutic content: beams, dosimetry, linacs, planning, brachytherapy, QA and shielding.',
      status: 'Full syllabus', lead: 'A teaching simulator for medical physics trainees in radiation oncology: lessons, guided practicals on real Monte Carlo simulations, and an original question bank, mapped to the ACPSEM TEAP ROMP and the ABR Therapeutic pathways.', kicker: 'Radiation oncology medical physics' },
    dimp: { who: 'For diagnostic imaging medical physics trainees: X-ray, CT, MRI and nuclear medicine physics.',
      covers: 'Follows the ACPSEM TEAP DIMP framework v2.0, the ABR Diagnostic Medical Physics content and the imaging parts of AAPM Report 365: 29 dedicated modules plus shared foundations, with X-ray, image quality, CT, MR, PET and nuclear medicine labs.',
      status: 'Full syllabus', lead: 'A teaching simulator for diagnostic imaging medical physics trainees: the physics of radiation and its detection, CT, MRI and nuclear medicine fundamentals, radiation protection and risk, with simulators you can change one thing at a time. The dedicated imaging syllabus is being written.', kicker: 'Diagnostic imaging medical physics' },
    hp: { who: 'For radiation safety officers and health physicists, in hospitals, industry and research.',
      covers: 'Follows the IAEA postgraduate radiation protection syllabus (TCS-18 Rev. 1), the American Board of Health Physics domains and Australian and New Zealand regulator expectations: 22 dedicated modules plus shared foundations, with survey, dose assessment and shielding labs.',
      status: 'Full syllabus', lead: 'A teaching simulator for health physicists and radiation safety officers: radiation and matter, detection, dose quantities and risk, regulation, shielding and incidents, with simulators you can change one thing at a time. The dedicated health physics syllabus is being written.', kicker: 'Health physics and radiation safety' },
  };
  PATHWAYS.romp.name = 'ROMP'; PATHWAYS.dimp.name = 'DIMP'; PATHWAYS.hp.name = 'Health physics';
  // Where a first hour starts for each pathway: the first candidate that exists is used.
  const RECS = {
    romp: { modules: ['photons', 'atomnuc'], tutorials: ['attenlead', 'pddmv6'], sims: ['bench', 'tank'], feat: ['bench', 'linac', 'tank', 'tps', 'chamber', 'mlc'] },
    dimp: { modules: ['imagingfundamentals', 'ctsim', 'photons'], tutorials: ['ctnoisedose', 'ctkernel', 'ctslice', 'attenlead'], sims: ['imaging', 'ct', 'bench'], feat: ['imaging', 'ct', 'bench', 'detectors', 'geom', 'uncert'] },
    hp: { modules: ['protectionpractice', 'radiationrisk', 'regulation', 'photons'], tutorials: ['attenlead', 'shieldprimary'], sims: ['shielding', 'detectors', 'bench'], feat: ['shielding', 'detectors', 'chamber', 'bench', 'uncert', 'geom'] },
  };
  // The questions the home page counts, and which set that is: the chosen pathway's, or the whole bank (no pathway chosen, or every
  // section shown). The About page and the progress file use the same function for their "your pathway" line.
  function questionPool() {
    const role = BL.role ? BL.role() : null, every = showAllNow(), pathway = !!(role && PATHWAYS[role]) && !every;
    return { pathway: pathway, questions: arr(BL.BANK).filter(x => every || !x || topicServes(x.t)) };
  }
  BL.syllabus.questionPool = questionPool;
  const chosen = () => { const r = BL.role ? BL.role() : null; return r && PATHWAYS[r] ? r : null; };
  // Simulators and tools that serve a pathway, the featured ones first.
  function featured(role, max) {
    const secs = BL.sections(null, true).filter(s => s.id !== 'home' && BL.views[s.id] && ['physics', 'beamlab', 'planning', 'imaging', 'clinic', 'protect'].indexOf(s.group) >= 0 && serves(s, role));
    const want = (RECS[role] || RECS.romp).feat, out = [];
    for (const id of want) { const s = secs.find(x => x.id === id); if (s) out.push(s); }
    for (const s of secs) if (out.length < (max || 6) && out.indexOf(s) < 0) out.push(s);
    return out.slice(0, max || 6);
  }
  BL.syllabus.featured = featured;
  // Which curricula (BL.CURRICULA entries) serve a pathway, and whether any is written yet.
  function curriculaFor(role) {
    const C = BL.CURRICULA || {};
    return Object.keys(C).filter(k => C[k] && serves({ roles: curRoles(k) }, role));
  }
  // The pathway chooser, step one of a newcomer's hero: a row a pathway (its glyph in a 56 px lit window, its
  // name, its short name and one short line of what it covers, the words of PATHWAYS[k].covers), then "Show me everything". The
  // frameworks a pathway follows (PATHWAYS[k].covers, word for word) are the row's description, read with its name, so a row on a
  // phone stays short. Pressing a row chooses it; no row is chosen for the trainee. The rows are built into the hero by homeView.
  const PICK_GLYPH = { romp: 'linac', dimp: 'ct', hp: 'shielding' };
  const PICK_LINE = {
    romp: 'Beams, dosimetry, linacs, planning, brachytherapy, QA and shielding',
    dimp: 'X-ray, image quality, CT, MR, PET and nuclear medicine',
    hp: 'Survey, dose assessment and shielding',
  };
  function choosePick(r, all) {
    return () => {
      BL.store.set('roleSkip', true);
      BL.setRole(r, all);
      BL.go('home');
      // the first time: a short tour of the shell, a simulator and its missions (re-opened from the help menu)
      // it starts only while Home is still open: who has gone on to a lab is not brought back
      if (BL.ui && BL.ui.tour && !BL.store.get('tourDone', false)) setTimeout(() => { try { if (!BL.ui.tour.isOpen() && !BL.store.get('tourDone', false) && BL.route().name === 'home') BL.ui.tour.start(); } catch (e) { console.error(e); } }, 450);
    };
  }
  function chooserRows() {
    const cur = chosen(), lit = (id, size) => { try { return BL.litWindow ? BL.litWindow(id, { size: size }) : null; } catch (e) { return null; } };
    // the short name after a space, so a screen reader says "physics ROMP", not "physicsROMP"
    const row = (id, glyph, title, short, line, desc, onClick, pressed) => h('button', { class: 'choose-row', type: 'button', id: id, 'data-role': pressed === null ? null : id.replace('role-pick-', ''), 'aria-pressed': pressed === null ? null : String(pressed), 'aria-describedby': desc ? id + '-d' : null, on: { click: onClick } },
      lit(glyph, 56), h('span', { class: 'choose-txt' }, h('span', { class: 't' }, title, short ? ' ' : null, short ? h('small', { text: short }) : null), h('span', { class: 's', text: line }), desc ? h('span', { class: 'sr', id: id + '-d', text: desc }) : null), BL.ui.icon('chevron-right', { size: 16 }));
    const rows = Object.keys(PATHWAYS).map(k => {
      const R = arr(BL.ROLES).find(x => x[0] === k), full = R ? R[1] : PATHWAYS[k].name;
      return row('role-pick-' + k, PICK_GLYPH[k] || 'map', full, PATHWAYS[k].name !== full ? PATHWAYS[k].name : '', PICK_LINE[k] || PATHWAYS[k].covers, PICK_LINE[k] ? PATHWAYS[k].covers : '', choosePick(k, false), cur === k);
    });
    rows.push(row('role-all', 'map', 'Show me everything', '', 'No pathway: every lesson and lab in one list', '', choosePick(null, true), null));
    return h('div', { class: 'choose', id: 'role-chooser', role: 'group', 'aria-labelledby': 'role-title' }, rows,
      h('p', { class: 'choose-note', id: 'role-note', text: 'Kept on this device only. Change your pathway at any time from the top bar; “everything” keeps every section in view until you choose one.' }));
  }
  // Honest note for the pathways whose dedicated syllabus is not finished.
  function welcome(wrap, role) {
    if (role === 'romp') return;
    const p = PATHWAYS[role], vis = visible(), own = vis.filter(m => { const r = rolesOf(m); return r && r.length === 1 && r[0] === role; });
    const shared = vis.filter(m => own.indexOf(m) < 0), sims = featured(role, 8);
    const written = curriculaFor(role).filter(k => BL.CURRICULA[k] && arr(BL.CURRICULA[k].areas).length);
    const link = m => h('a', { href: '#module-' + m.id, text: str(m.title) || str(m.id) });
    const list = (items, n) => items.slice(0, n).reduce((a, x, i) => a.concat(i ? [', ', x] : [x]), []);
    const pick = ROLE_FIRST[role] || [];
    const top = shared.slice().sort((a, b) => { const i = pick.indexOf(a.id), j = pick.indexOf(b.id); return (i < 0 ? 99 : i) - (j < 0 ? 99 : j); });
    const body = h('div', { class: 'stack', style: 'gap:6px' },
      h('p', { text: written.length ? 'A dedicated syllabus map for your pathway is available: open the curriculum map to see what it asks for and where this program teaches it.' : 'The dedicated ' + p.name + ' syllabus is still being written, so there are not yet modules or a curriculum map that follow your framework item by item. Rather than leave you with an empty page, the program shows what is already useful to you.' }),
      own.length ? h('p', null, own.length + (own.length === 1 ? ' module is' : ' modules are') + ' written for your pathway: ', list(own.map(link), 6), '.') : null,
      top.length ? h('p', null, top.length + ' shared ' + (top.length === 1 ? 'module serves' : 'modules serve') + ' your pathway as well as others, for example ', list(top.map(link), 6), '. Their examples are often drawn from radiotherapy, but the physics is the same.') : null,
      sims.length ? h('p', null, 'Tools you can use now: ', list(sims.map(s => h('a', { href: '#' + s.id, text: s.title })), 8), '.') : null,
      h('p', { class: 'small', text: 'Questions, tutorials and search already follow your pathway. Anything marked “Shared” was written first for radiation oncology: check it against your own framework before relying on it for an examination.' }));
    const c = BL.ui.callout('note', body, { title: 'Welcome to the ' + p.name + ' pathway', id: 'home-welcome' });
    c.classList.add('syl-welcome'); c.setAttribute('data-role', role);
    wrap.appendChild(c);
  }
  function moduleCard(m, pathway) {
    const p = mpOf(m), nq = nQuestions(m), nt = tutorialsFor(m).length, plan = planOf(m);
    const codes = pathway === 'abr' ? arr(plan && plan.abr).slice(0, 3).join(', ') : arr(m.lo).concat(arr(m.lo).length ? [] : arr(plan && plan.lo)).slice(0, 3).join(', ');
    const role = roleNow(), other = role && role !== 'romp';
    let sentence = pathway === 'abr' ? m.abr : m.teap, tag = (pathway === 'abr' ? 'ABR ' : 'TEAP ') + (codes || 'foundation');
    if (other) {
      const r = rolesOf(m) || [];
      sentence = m.roleNote && m.roleNote[role] ? m.roleNote[role] : '';
      tag = r.length === 1 ? roleShort(role) + ' module' : r.length >= 3 || !r.length ? 'Shared by every pathway' : 'Shared with ' + r.filter(x => x !== role).map(roleShort).join(' and ');
    }
    return h('a', { class: 'module syl-mod', href: '#module-' + m.id, id: 'mod-' + m.id },
      h('span', { class: 'no', text: tag }),
      h('h3', { text: str(m.title) || str(m.id) }),
      m.blurb ? h('p', { text: str(m.blurb) }) : null,
      sentence ? h('p', { class: 'small dim', text: str(sentence) }) : null,
      h('div', { class: 'syl-mc' }, h('span', null, icon('table', 14), plural(nq, 'question')), h('span', null, icon('flask', 14), plural(nt, 'tutorial'))),
      h('div', { class: 'foot' }, bar(p.value), h('span', { class: 'chip' + (p.value >= 0.95 ? ' good' : p.value > 0 ? ' accent' : ''), text: pctText(p) })));
  }
  function continueTarget(list) {
    if (!list.length) return null;
    const unfinished = m => mpOf(m).value < 0.95;
    let recent = null, rt = 0;
    for (const m of list) { const t = flags(m).t || 0; if (t > rt) { rt = t; recent = m; } }
    if (recent && unfinished(recent)) return recent;
    const from = recent ? list.indexOf(recent) : -1;
    for (let i = 1; i <= list.length; i++) { const m = list[(from + i) % list.length]; if (unfinished(m)) return m; }
    return list[0];
  }
  // the lesson Home offers: the Continue target; once that lesson is read to its end it stands under Done, so the next lesson of the
  // pathway not yet read takes its place (the Continue target again only when every lesson is read)
  function lessonTarget(list) {
    const c = continueTarget(list), from = c ? list.indexOf(c) : -1;
    if (!c || !flags(c).end) return c;
    for (let i = 1; i < list.length; i++) { const m = list[(from + i) % list.length]; if (!flags(m).end && mpOf(m).value < 0.95) return m; }
    return c;
  }
  // for the shell (core.js): a lesson read to its end (the id of an older lesson stands for the one that took its place), and the
  // lesson Home offers, but for the page open now (its address without the #); null when every lesson is read
  BL.syllabus.isRead = id => {
    const all = allModules(), by = x => all.find(m => String(m.id) === String(x));
    let m = by(id); for (let i = 0; m && m.supersededBy && i < 4; i++) { const s = by(m.supersededBy); if (!s) break; m = s; }
    return !!m && !!flags(m).end;
  };
  BL.syllabus.nextLesson = open => { const m = lessonTarget(flat(ss().pathway).filter(x => 'module-' + x.id !== open)); return m && !flags(m).end ? m : null; };

  // ---------- home: today, continue where you left off, progress ----------
  const LEVEL_WORD = { 1: 'Level 1', 2: 'Level 2', 3: 'Level 3' };
  const ago = t => { const s = Math.max(0, (Date.now() - (+t || 0)) / 1000), hr = Math.round(s / 3600), dy = Math.round(s / 86400); return s < 90 ? 'just now' : s < 3600 ? Math.round(s / 60) + ' minutes ago' : s < 86400 ? hr + (hr === 1 ? ' hour ago' : ' hours ago') : s < 172800 ? 'yesterday' : dy + ' days ago'; };
  // the name of a place the trainee has been (a route), for "Recently"
  function placeName(route) {
    const m = /^([a-z]+)(?:-([a-z0-9-]+))?$/.exec(route || '');
    if (!m || !BL.views[m[1]]) return null;
    if (m[1] === 'tutorial') {
      const t = arr(BL.TUTORIALS).find(x => x.id === m[2]); if (!t) return null;
      const s = (BL.store.get('tutorials', {}) || {})[t.id] || {}, n = arr(t.steps).length;
      return { kind: 'Tutorial', title: str(t.title), sub: s.done ? 'finished' : n ? 'step ' + Math.min(n, (s.step || 0) + 1) + ' of ' + n : '' };
    }
    if (m[1] === 'challenge') { const L = BL.G && arr(BL.G.LEVELS).find(x => x.id === m[2]); return L ? { kind: 'Challenge', title: str(L.title), sub: '' } : null; }
    if (m[1] === 'bench' && m[2]) { const sc = arr(BL.SCENES).find(x => x.id === m[2]); if (sc) return { kind: 'Experiment', title: str(sc.title), sub: '' }; }
    const sec = BL.sections(null, true).find(s => s.id === m[1]); if (!sec) return null;
    const p = m[2] ? arr(BL.PRESETS && BL.PRESETS[m[1]]).find(x => String(x.id) === m[2]) : null;
    return { kind: 'Simulator', title: sec.title, sub: p ? str(p.title) : '' };
  }
  // the mission to suggest today: the one under way, else an open one on the pathway's featured simulators, easiest first
  // The water tank's "Measure dmax of a 6 MV beam" as the first mission of a pathway that has the Beam lab,
  // until the stage merge. Switched off: the owner confirms it there; until then a newcomer's first mission is the 3.0.2 suggestion.
  const TANK_FIRST = false;
  function suggestMission(role, o) {
    const M = BL.missions; if (!M) return null;
    const a = M.active(); if (a) { const m = M.get(a), s = M.state(a); if (m && !m.auto && !s.result) return m; }
    const feat = (RECS[role] || RECS.romp).feat, shown = id => !!BL.views[id] && BL.sections(null).some(s => s.id === id);
    const tankFirst = o && typeof o.tankFirst === 'boolean' ? o.tankFirst : TANK_FIRST;
    if (tankFirst && BL.sections(null, true).some(s => s.id === 'tank' && s.group === 'beamlab' && serves(s, role || null))) {
      const t = M.get('tank-dmax'); if (t && !t.auto && !M.state(t.id).done && shown(t.section)) return t;
    }
    const rank = m => { const i = feat.indexOf(m.section); return (i < 0 ? 50 : i) + 10 * (m.level - 1); };
    return M.list(null).filter(m => !m.auto && !M.state(m.id).done && shown(m.section)).sort((x, y) => rank(x) - rank(y))[0] || null;
  }
  // today: about fifteen minutes from what is due for review, the study plan (or the module under way) and one mission
  function todayPlan(role, next) {
    const items = [], nDue = BL.quizDue ? BL.quizDue() : 0;
    if (nDue) { const k = Math.min(nDue, 10); items.push({ id: 'review', icon: 'reset', title: 'Review ' + plural(k, 'question') + ' due today', sub: nDue > 10 ? nDue + ' are due; ten at a time keeps it short' : 'Spaced review keeps what you have learned', min: Math.max(2, Math.round(k / 2)), href: '#questions-due' }); }
    const due = dueItems(0), p = due.over[0] || due.soon[0];
    if (p) items.push({ id: 'plan', icon: 'calendar', title: str(p.title), sub: (due.over[0] ? 'Overdue (due ' + str(p.due).slice(0, 10) + ')' : 'Due today') + ' in your study plan', min: Math.max(5, Math.min(10, +p.minutes || 10)), href: str(p.href) || '#plan' });
    else if (next && !flags(next).end) { const np = mpOf(next); items.push({ id: 'read', icon: 'book', title: (np.value > 0.01 ? 'Read on: ' : 'Read: ') + (str(next.title) || str(next.id)), sub: areaName(next.area || 'other') + ' · ' + pctText(np).toLowerCase(), min: 8, href: '#module-' + next.id }); }
    const m = suggestMission(role);
    if (m) { const sec = BL.sections(null, true).find(s => s.id === m.section), s = BL.missions.state(m.id), running = s.active && !s.result, mt = BL.meta ? BL.meta(m.section) : null, nm = (mt && mt.title) || (sec && sec.title) || ''; items.push({ id: 'mission', icon: 'flag', title: (running ? 'Carry on: ' : 'Mission: ') + m.title, sub: (nm ? nm + ' · ' : '') + (m.goal || LEVEL_WORD[m.level]), short: nm || LEVEL_WORD[m.level], min: 5, mission: m, running: running }); }
    if (items.reduce((a, x) => a + x.min, 0) < 12 && BL.views.questions) items.push({ id: 'rapid', icon: 'bolt', title: 'Rapid fire: twenty quick questions', sub: 'Keep a streak going; each answer is explained at once', min: 5, href: '#questions-rapid' });
    return items.slice(0, 4);
  }
  // milestones: what the trainee has reached, and the next one with how far there is to go
  BL.syllabus.suggestMission = suggestMission; BL.syllabus.tankFirst = TANK_FIRST;
  function milestones(x) {
    const tut = BL.store.get('tutorials', {}) || {}, quiz = quizRec(), p = prog();
    const n = { read: Object.keys(p).filter(k => p[k] && p[k].end).length, tut: Object.keys(tut).filter(k => k.charAt(0) !== '_' && tut[k] && tut[k].done).length, papers: arr(quiz.papers).length,
      done: x.vis.filter(m => mpOf(m).value >= 0.95).length, best: x.streak.best || 0 };
    return [['First lesson read', n.read, 1], ['First question right', x.right, 1], ['First mission done', x.msum.done, 1], ['First tutorial finished', n.tut, 1], ['Three days in a row', n.best, 3],
      ['50 questions attempted', x.tried, 50], ['A module done', n.done, 1], ['Three stars on a mission', x.msum.three, 1], ['A timed paper sat', n.papers, 1], ['A week in a row', n.best, 7],
      ['Ten missions done', x.msum.done, 10], ['250 questions right', x.right, 250]].map(r => ({ name: r[0], have: Math.min(r[1], r[2]), need: r[2], ok: r[1] >= r[2] }));
  }
  // ---------- home: the launch pad ----------
  // The parts of the page, each built by its own function from the store, in the order a trainee reads them: the head (the h1, the
  // pathway and the one search), the hero #home-today (the next action in words, the trail of three stops, the one Start, and the lit
  // window #home-continue-card that draws the stored last run), then a 12-column grid (Labs for your pathway, Progress, Pinned and
  // recent), the due panel, the welcome note of a pathway still being written, a newcomer's first hour, the syllabus and the note.
  // Nothing here computes a physics number: the last run is drawn exactly as the workbench kit stored it (store key lastRun).
  const DOW = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const NB = '\u00a0';
  // a stored moment as a day word: today, yesterday, a weekday within the week, else the date
  function dayWord(ms) {
    const t = +ms; if (!isFinite(t) || t <= 0) return '';
    const d = new Date(t), d0 = new Date(); d.setHours(0, 0, 0, 0); d0.setHours(0, 0, 0, 0);
    const n = Math.round((d0.getTime() - d.getTime()) / 86400000);
    return n <= 0 ? 'today' : n === 1 ? 'yesterday' : n < 7 ? DOW[d.getDay()] : d.getDate() + ' ' + MON[d.getMonth()] + (d.getFullYear() !== d0.getFullYear() ? ' ' + d.getFullYear() : '');
  }
  // the stored last run (lastRun, written by the workbench kit when a run ends: { id, setup, title, when, lead: [{ label, value, unit }],
  // x: { label, unit }, y: { label, unit }, series: [{ name, dash, pts }] }; the column form x: [...], series: [{ y: [...] }] is read
  // too), normalised for drawing as stored, or null when there is no curve. The same reading as All labs' "Your last run".
  function lastRun() {
    let L = null; try { L = BL.store.get('lastRun', null); } catch (e) { L = null; }
    if (!isObj(L) || !L.id || !BL.views[L.id] || !Array.isArray(L.series) || !L.series.length) return null;
    const xs = Array.isArray(L.x) ? L.x : null, series = [];
    for (const s of L.series.slice(0, 2)) {
      let pts = [];
      if (Array.isArray(s) && Array.isArray(s[0])) pts = s;
      else if (s && Array.isArray(s.pts)) pts = s.pts;
      else if (xs && s && Array.isArray(s.y)) pts = s.y.map((y, i) => [xs[i], y]);
      else if (xs && Array.isArray(s)) pts = s.map((y, i) => [xs[i], y]);
      pts = pts.filter(p => Array.isArray(p) && isFinite(p[0]) && isFinite(p[1])).map(p => [+p[0], +p[1]]);
      if (pts.length > 1) series.push({ name: str(s && s.name), dash: s && (Array.isArray(s.dash) || s.dash === true) ? s.dash : undefined, pts: pts });      // a list or true (dashed) is the lab's own form; else the kit gives the forms (solid, then dashed)
    }
    if (!series.length) return null;
    const axis = (a, b) => { const o = isObj(a) ? a : isObj(b) ? b : {}; return { label: str(o.label || o.name), unit: str(o.unit) }; };
    const lead = arr(L.lead).filter(r => r && r.value !== undefined && r.value !== null && String(r.value).trim()).slice(0, 3).map(r => ({ label: str(r.label), value: String(r.value), unit: str(r.unit) }));
    const setup = L.setup && /^[a-z0-9-]+$/.test(String(L.setup)) ? String(L.setup) : '';
    return { id: String(L.id), setup: setup, title: str(L.title) || (BL.meta && BL.meta(L.id) ? BL.meta(L.id).title : String(L.id)), when: +L.when || 0, series: series, x: axis(L.x, L.xAxis), y: axis(L.y, L.yAxis), lead: lead };
  }
  // the result sentence of a run: its title, then each read-out as stored ("Water tank · 6 MV depth dose: Maximum at 1.5 cm, At 10 cm 68.2 %.")
  const runSentence = run => run.title + (run.lead.length ? ': ' + run.lead.map(r => r.label + ' ' + r.value + (r.unit ? NB + r.unit : '')).join(', ') : '') + '.';
  // where the trainee stopped in a lesson (store key readAt, written by the lesson page: module id -> the heading's section). Read
  // tolerantly: a section id ('syl-sec-2', its digits the 0-based section), a section index (2), or { id, i, title }.
  // Gives { i (0-based, -1 when not known), n (sections), title } or null.
  function readAtOf(m) {
    let R = null; try { R = BL.store.get('readAt', null); } catch (e) { R = null; }
    if (!isObj(R) || !m) return null;
    const v = R[m.id]; if (v === undefined || v === null) return null;
    const lesson = arr(m.lesson), n = lesson.length, digits = x => { const d = /(\d+)\s*$/.exec(String(x)); return d ? +d[1] : NaN; };
    let i = NaN, title = '';
    if (typeof v === 'number') i = v;
    else if (typeof v === 'string') i = digits(v);
    else if (isObj(v)) { i = typeof v.i === 'number' ? v.i : digits(v.id); title = str(v.title || v.heading); }
    const ok = i >= 0 && i < n && Math.floor(i) === i;
    if (!title && ok) { const s = lesson[i]; title = Array.isArray(s) ? stripTags(s[0]) : ''; }
    return title ? { i: ok ? i : -1, n: n, title: title } : null;
  }
  // the glyph of a step: its simulator's, or that of the page it opens
  const STEP_GLYPH = { review: 'questions', rapid: 'questions', plan: 'plan', read: 'library' };
  const stepGlyph = x => (x && x.mission ? x.mission.section : x && STEP_GLYPH[x.id]) || 'library';
  // the action of a step in words (the hero's h2) and on the button
  function stepWords(x) {
    if (!x) return { say: 'Nothing is waiting', go: 'Start' };
    if (x.id === 'read' && x.module) { const f = flags(x.module), started = mpOf(x.module).value > 0.01 || !!f.read || !!f.end || !!readAtOf(x.module), t = str(x.module.title) || str(x.module.id); return { say: (started ? 'Carry on reading: ' : 'Start reading: ') + t, go: started ? 'Carry on reading' : 'Start reading' }; }
    if (x.mission) return { say: x.title, go: x.running ? 'Carry on' : 'Start the mission' };
    if (x.id === 'review') return { say: x.title, go: 'Start the review' };
    return { say: x.title, go: 'Start' };
  }
  // a step in a few words, for the folded trail's one line ("Now: read. Then a mission in the Water tank.")
  function briefStep(x) {
    if (!x) return '';
    if (x.mission) { const m = BL.meta ? BL.meta(x.mission.section) : null; return 'a mission' + (m ? ' in the ' + m.title : ''); }
    return { read: 'read', review: 'review the questions due', plan: 'your study plan', rapid: 'quick questions' }[x.id] || str(x.title);
  }
  // the last thing done, for the trail's first stop: the stored run, else the newest place visited, else the pathway just chosen. A
  // lesson counts once it is read to its end, and a page that is one of the coming steps (ahead: their addresses) is not named here too.
  function doneStop(role, isNew, ahead) {
    const run = lastRun();
    if (run) return { id: 'done', title: run.title, sub: [BL.meta && BL.meta(run.id) ? BL.meta(run.id).title : '', dayWord(run.when)].filter(Boolean).join(', '), href: '#' + run.id + (run.setup ? '-' + run.setup : '') };
    for (const p of BL.places ? BL.places() : []) {
      if (ahead && ahead.indexOf('#' + p.r) >= 0) continue;
      if (p.r.indexOf('module-') === 0) { const m = allModules().find(x => 'module-' + x.id === p.r); if (m && flags(m).end) return { id: 'done', title: 'Read: ' + (str(m.title) || str(m.id)), sub: ago(p.t), href: '#' + p.r }; continue; }
      const nm = placeName(p.r); if (nm) return { id: 'done', title: nm.title + (nm.sub ? ' · ' + nm.sub : ''), sub: nm.kind + ', ' + ago(p.t), href: '#' + p.r };
    }
    if (role && isNew) return { id: 'done', title: 'Pathway chosen: ' + PATHWAYS[role].name, sub: 'Change it at any time from the top bar', href: '#role' };
    return null;
  }
  const lit = (id, size, label) => { try { return BL.litWindow ? BL.litWindow(id, { size: size, label: label }) : null; } catch (e) { return null; } };
  const glyph = (id, size) => { try { return BL.glyph ? BL.glyph(id, { size: size }) : null; } catch (e) { return null; } };
  const tierNow = () => { try { return BL.ui && BL.ui.tier ? BL.ui.tier() : 'wide'; } catch (e) { return 'wide'; } };
  const narrow = () => { const t = tierNow(); return t === 'compact' || t === 'medium'; };

  // the trail: at most three stops (done, now, then) on one line; each stop's name begins Done, Now or Then
  function trail(stops, goItem) {
    const K = { done: 'Done', now: 'Now', then: 'Then' };
    return h('ol', { class: 'trail', id: 'home-plan', 'aria-label': 'Your next steps' }, stops.map(s => {
      const inner = [h('span', { class: 'node', 'aria-hidden': 'true' }, s.kind === 'done' ? BL.ui.icon('check', { size: 12 }) : null),
        h('span', { class: 'k', text: K[s.kind] }), h('span', { class: 't', text: s.item.title }), s.sub ? h('span', { class: 's', text: s.sub }) : null];
      const tag = s.item.href ? 'a' : 'button';
      // the name, in sentence case whatever the eyebrow's capitals: "Now: Read: Photon interactions. Radiation physics · about 15 min"
      const ctl = h(tag, { class: 'home-plan-i', id: 'home-plan-' + s.item.id, href: s.item.href || null, type: s.item.href ? null : 'button', 'aria-label': K[s.kind] + ': ' + s.item.title + (s.say || s.sub ? '. ' + (s.say || s.sub) : ''), on: s.item.href ? null : { click: () => goItem(s.item) } }, inner);
      return h('li', { class: s.kind, 'aria-current': s.kind === 'now' ? 'step' : null }, ctl);
    }));
  }

  // the lit window: the stored last run on a plate chart; else, before a lesson, that lesson's first figure; else the next step's glyph
  // at 148 px
  let drawnRun = -1, drawnFig = '';
  function litWindow(o) {
    const fig = h('figure', { class: 'lw', id: 'home-continue-card', 'aria-labelledby': 'home-lw-cap' });
    const cap = h('figcaption', { class: 'lw-cap' }, h('span', { class: 'cap', id: 'home-lw-cap' }, h('b', { text: o.cap }), o.sub ? h('span', { class: 'sub', id: 'home-lw-sub', text: o.sub }) : null),
      o.href ? h('a', { class: 'link plain', id: 'home-lw-open', href: o.href }, o.hrefText, BL.ui.icon('arrow-right', { size: 16 })) : null);
    const plot = h('div', { class: 'lw-plot' + (o.run ? ' has-run' : ''), id: 'home-lw-plot' });
    fig.appendChild(cap); fig.appendChild(plot);
    if (o.run && o.run.lead.length) fig.appendChild(h('dl', { class: 'lw-read', id: 'home-lw-read' }, o.run.lead.map(r => h('div', null, h('dt', { text: r.label }),
      h('dd', null, h('span', { class: 'num', text: r.value }), r.unit ? h('span', { class: 'unit', text: r.unit }) : null)))));
    if (o.cover) { plot.classList.add('has-fig'); plot.appendChild(o.cover.el); }
    else if (!o.run) { const g = glyph(o.glyph, 148); if (g) plot.appendChild(g); }
    fig.blRun = o.run || null; fig.blCover = o.cover || null; fig.blAlt = o.alt || null; fig.blGlyph = o.glyph || 'library';
    return fig;
  }
  // the lesson's figure, computed a moment after the page stands (it may take some tens of milliseconds); -> a function that calls it off
  function drawCover(fig) {
    const c = fig && fig.blCover, plot = fig && fig.querySelector('.lw-plot'); if (!c || !plot) return null;
    const t = setTimeout(() => {
      if (!fig.isConnected) return;
      const first = drawnFig !== c.title; drawnFig = c.title;
      if (first) plot.setAttribute('data-draw', 'start');
      const says = (cap, sub) => { const b = fig.querySelector('#home-lw-cap b'), s = fig.querySelector('#home-lw-sub'); if (b && cap) b.textContent = cap; if (s && sub) s.textContent = sub; };
      try { const part = c.mount(); if (part) says('', c.title + ': ' + part); }      // of two charts the window shows one: it says which
      catch (e) { console.error(e); BL.clear(plot); plot.classList.remove('has-fig'); plot.removeAttribute('data-draw'); const g = glyph(fig.blGlyph, 148); if (g) plot.appendChild(g); if (fig.blAlt) says(fig.blAlt.cap, fig.blAlt.sub); return; }
      if (first) requestAnimationFrame(() => requestAnimationFrame(() => plot.setAttribute('data-draw', 'done')));
    }, 30);
    return () => clearTimeout(t);
  }
  // draws the run into the plate once the window is in the page (BL.Chart measures its box); the curve draws in once a session.
  // The chart fills the plot cell: the box is laid over the cell (it adds no height of its own), and the chart's height is the cell's
  // height less its legend, measured again whenever the cell changes size (a two-line heading, 150 % text, a tier change), so no band
  // of empty plate opens between the curve and the read-outs. Gives { ch, off } or null.
  function drawRun(fig) {
    const run = fig && fig.blRun, plot = fig && fig.querySelector('.lw-plot');
    if (!run || !plot || !BL.Chart) { if (run && plot && !plot.firstChild) { const g = glyph(run.id, 148); if (g) plot.appendChild(g); } return null; }
    const box = h('div', { class: 'lw-chart' }); plot.appendChild(box);
    const first = drawnRun !== run.when;
    if (first) plot.setAttribute('data-draw', 'start');
    let ch = null;
    const room = () => { const cs = getComputedStyle(plot), top = ch && ch.top && !ch.top.hidden ? ch.top.offsetHeight + 4 : 0; return Math.max(96, Math.floor(plot.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - top)); };
    try {
      ch = new BL.Chart(box, { plate: true, label: 'Your last run, ' + runSentence(run), aspect: 0.44, minH: 150, maxH: 216 });
      ch.minH = ch.maxH = room();
      ch.set({ x: { label: run.x.label, unit: run.x.unit }, y: { label: run.y.label, unit: run.y.unit }, series: run.series.map(s => ({ name: s.name, dash: s.dash, pts: s.pts })) });
    } catch (e) { console.error(e); BL.clear(plot); const g = glyph(run.id, 148); if (g) plot.appendChild(g); plot.removeAttribute('data-draw'); return null; }
    let lastH = -1, ro = null;
    const fit = () => { if (!ch || ch.dead || !plot.isConnected) return; const r = room(); if (r === lastH) return; lastH = r; ch.minH = ch.maxH = r; ch.dirty = true; ch.draw(); };
    fit();
    if (window.ResizeObserver) { ro = new ResizeObserver(() => { if (ch && ch.soon) requestAnimationFrame(fit); }); ro.observe(plot); }
    if (first) {
      drawnRun = run.when;
      const go = () => plot.setAttribute('data-draw', 'done');
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => requestAnimationFrame(go)); else go();
    }
    return { ch: ch, off: () => { if (ro) ro.disconnect(); ro = null; } };
  }

  // Labs for your pathway: the Continue target first, the water tank second, then the pathway's own (the bench never first), last
  // "All labs" with the number of sections. Tiles as on All labs at medium: a 56 px lit window, the name (the link, stretched over
  // the tile), the blurb (its description), the facts, and a pin beside it.
  function featuredIds(role) {
    const can = id => !!BL.views[id] && BL.sections(null, true).some(s => s.id === id);
    let cont = null; try { cont = BL.launcher && BL.launcher.next ? BL.launcher.next() : null; } catch (e) { cont = null; }
    const out = [], add = id => { if (id && can(id) && out.indexOf(id) < 0) out.push(id); };
    const tankOk = BL.sections(null, true).some(s => s.id === 'tank' && serves(s, role || null));
    if (cont === 'bench') { if (tankOk) add('tank'); add('bench'); } else { add(cont); if (tankOk) add('tank'); }
    for (const s of featured(role || null, 8)) { if (out.length >= 5) break; if (!(out.length === 0 && s.id === 'bench')) add(s.id); }
    if (out[0] === 'bench' && out.length > 1) out.push(out.shift());
    return out.slice(0, 5);
  }
  function factsLine(id) {
    const m = BL.meta ? BL.meta(id) : null, parts = [];
    const n = arr(BL.PRESETS && BL.PRESETS[id]).length || (m && m.setups > 0 ? m.setups : 0), k = m && m.missions > 0 ? m.missions : 0;
    const part = (v, one, many) => h('span', null, h('span', { class: 'num', text: String(v) }), NB + (v === 1 ? one : many));
    if (n) parts.push(part(n, 'set-up', 'set-ups'));
    if (k) parts.push(part(k, 'mission', 'missions'));
    return parts.length ? h('p', { class: 'home-tile-facts' }, parts.reduce((a, x, i) => a.concat(i ? [' · ', x] : [x]), [])) : null;
  }
  function featuredSection(role, onPin) {
    const ids = featuredIds(role), total = BL.sections(null, true).filter(s => BL.views[s.id] && s.id !== 'home').length;      // as All labs counts them
    const pinned = id => !!(BL.pins && BL.pins.has(id));
    const tile = id => {
      const m = BL.meta ? BL.meta(id) : null, sec = BL.sections(null, true).find(s => s.id === id), title = (m && m.title) || (sec && sec.title) || id, blurb = m && m.blurb ? m.blurb : '';
      const pin = h('button', { type: 'button', class: 'btn quiet home-pin', id: 'home-pin-' + id, 'data-pin': id, 'aria-pressed': String(pinned(id)), 'aria-label': 'Pin ' + title }, BL.ui.icon(pinned(id) ? 'pinned' : 'pin', { size: 16 }));
      pin.addEventListener('click', () => { if (!BL.pins) return; BL.pins.toggle(id); const on = pinned(id); pin.setAttribute('aria-pressed', String(on)); BL.clear(pin); pin.appendChild(BL.ui.icon(on ? 'pinned' : 'pin', { size: 16 })); if (onPin) onPin(); });
      return h('li', { class: 'home-tile', 'data-id': id }, lit(id, 56),
        h('div', { class: 'home-tile-txt' }, h('p', { class: 'home-tile-name' }, h('a', { class: 'syl-feat-i', id: 'home-t-' + id, href: '#' + id, 'data-sec': id, 'aria-describedby': blurb ? 'home-b-' + id : null, text: title })),
          blurb ? h('p', { class: 'home-tile-blurb', id: 'home-b-' + id, text: blurb }) : null, factsLine(id)), pin);
    };
    const all = h('li', { class: 'home-tile all' }, h('p', { class: 'home-tile-name' }, h('a', { id: 'home-t-all', href: '#labs' }, 'All labs', h('span', { class: 'sr', text: ', ' }), h('span', { class: 'num', text: String(total) }), h('span', { class: 'sr', text: ' sections' }))),
      BL.ui.icon('arrow-right', { size: 20 }));
    return h('section', { class: 'home-col home-feat', id: 'home-featured', 'aria-labelledby': 'home-featured-title' },
      h('div', { class: 'sec-head' }, h('h2', { id: 'home-featured-title', text: role ? 'Labs for your pathway' : 'Labs to try first' }),
        h('a', { class: 'link plain more', id: 'home-all-labs', href: '#labs' }, 'All labs', h('span', { class: 'sr', text: ', ' }), h('span', { class: 'num', text: String(total) }), BL.ui.icon('arrow-right', { size: 16 }))),
      h('ul', { class: 'tiles', id: 'home-tiles-labs' }, ids.map(tile), all));
  }

  // Progress: the streak as seven squares, three read-outs, the next milestone and its bar, and the areas as rows (those with
  // progress first, the rest under a disclosure). Zeros are quiet under "Your first lesson starts the count". Below 900 px of view
  // width the column folds to one line with a disclosure.
  function progressSection(x) {
    const days = BL.activity ? BL.activity.days() : {}, s = x.streak, sq = [];
    let on7 = 0;
    for (let i = 6; i >= 0; i--) { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - i); const k = BL.activity ? BL.activity.day(d.getTime()) : ''; const on = !!days[k]; if (on) on7++; sq.push(h('i', { class: (on ? 'on' : '') + (i === 0 ? ' today' : '') || null }, on ? BL.ui.icon('check', { size: 12 }) : null)); }
    const d6 = new Date(); d6.setDate(d6.getDate() - 6);
    const streakEl = h('div', { class: 'prog-row home-streak' + (s.current ? ' on' : ''), id: 'home-streak', role: 'group', 'aria-label': 'Streak: ' + plural(s.current, 'day') + ' in a row; best ' + plural(s.best || 0, 'day') },
      h('span', { class: 'lbl', text: s.current ? 'Streak: ' + plural(s.current, 'day') + ' in a row' : 'Streak' }), h('span', { class: 'val' + (s.best ? '' : ' zero'), text: s.best ? 'best ' + plural(s.best, 'day') : 'none yet' }),
      h('span', { class: 'squares', role: 'img', 'aria-label': 'Studied on ' + on7 + ' of the last 7 days, ' + DOW[d6.getDay()] + ' to today' }, sq),
      h('p', { class: 'small dim home-streak-say', text: s.today ? 'Active today. Your best is ' + plural(s.best || s.current, 'day') + '.' : s.current ? 'Do one thing today to keep it going.' : 'Answer a question, finish a tutorial step or a mission to start one.' }));
    const read = (label, scope, have, of, id) => h('div', { id: id }, h('dt', null, label, scope ? h('span', { class: 'scope', text: scope }) : null),
      h('dd', null, h('span', { class: 'num' + (have ? '' : ' zero'), text: String(have) }), h('small', { text: ' / ' + of })));
    const tiles = h('dl', { class: 'readouts home-reads', id: 'home-tiles' }, read('Questions attempted', x.scope, x.tried, x.pool.length, 'home-t-tried'), read('Questions secure', x.scope, x.right, x.pool.length, 'home-t-right'),
      read('Mission stars', '', x.msum.stars, x.msum.max, 'home-t-missions'));
    // "Not started" only while no lesson is begun at all; a begun syllabus under 1 % says so, never "Not started"
    const begunAny = x.ov > 0 || x.vis.some(m => { const f = flags(m); return !!(f.read || f.end || f.t); });
    const sylText = !begunAny ? 'Not started' : x.ov < 0.01 ? 'Under 1%' : Math.round(100 * x.ov) + '%';
    const syl = h('div', { class: 'prog-row', id: 'home-t-syllabus' }, h('span', { class: 'lbl', text: 'Syllabus done' }), h('span', { class: 'val' + (begunAny ? '' : ' zero'), text: sylText }), bar(x.ov));
    const ms = milestones(x), got = ms.filter(m => m.ok), nx = ms.find(m => !m.ok);
    const mEl = h('div', { class: 'prog-row home-ms', id: 'home-milestones' },
      nx ? h('span', { class: 'lbl', id: 'home-ms-next' }, 'Next milestone: ' + nx.name) : h('span', { class: 'lbl', text: 'Every milestone reached' }),
      nx ? h('span', { class: 'val', text: nx.have + ' of ' + nx.need }) : null, nx ? bar(nx.have / nx.need) : null,
      h('p', { class: 'small dim home-ms-got' }, 'Milestones · ' + got.length + ' of ' + ms.length + (got.length ? ' reached: ' : ' reached'), got.map((m, i) => h('span', { class: 'home-ms-i' }, i ? ', ' : '', m.name))));
    const groups = byArea(x.vis, x.pathway), rows = groups.map(g => ({ g: g, v: overall(g.mods) }));
    const ringRow = r => h('button', { type: 'button', class: 'home-ring area-row', id: 'home-ring-' + r.g.key, title: r.g.name + ': ' + Math.round(100 * r.v) + '% done. Open it in the syllabus', on: { click: () => x.openArea(r.g.key) } },
      h('span', { class: 'nm', text: r.g.name }), bar(r.v, 'thin'), h('span', { class: 'val', text: Math.round(100 * r.v) + '%' }));
    const begun = rows.filter(r => r.v > 0.005), rest = rows.filter(r => r.v <= 0.005);
    const rings = rows.length ? h('div', { class: 'prog-row home-areas-p' }, h('span', { class: 'lbl', id: 'home-rings-l', text: 'Mastery by area' }),
      h('div', { class: 'area-rows', id: 'home-rings', role: 'group', 'aria-labelledby': 'home-rings-l' }, begun.map(ringRow),
        rest.length ? h('details', { class: 'prog-fold home-rings-more' }, h('summary', null, h('span', { text: begun.length ? plural(rest.length, 'area') + ' not started' : 'Every area, ' + plural(rest.length, 'area') + ', none started yet' }), BL.ui.icon('chevron-down', { size: 16 })), rest.map(ringRow)) : null),
      h('p', { class: 'small dim', text: 'The share of each area done: read to the end, practised, questions secure, tutorials finished.' })) : h('p', { class: 'small muted', text: 'No modules are loaded.' });
    const panel = h('div', { class: 'home-panel prog' + (x.fresh ? ' is-fresh' : '') }, x.fresh ? h('p', { class: 'home-first-count', id: 'home-first-count', text: 'Your first lesson starts the count' }) : null,
      streakEl, tiles, syl, mEl, rings, h('p', { class: 'small dim', id: 'home-progress-rule', text: PROGRESS_RULE }));
    const line = x.fresh ? 'Your first lesson starts the count' : plural(s.current, 'day') + ' in a row · ' + x.right + ' secure · ' + got.length + ' of ' + ms.length + ' milestones';
    const fold = h('details', { class: 'home-prog-fold', open: narrow() ? null : '' }, h('summary', null, h('span', { class: 'home-prog-line' }, line), BL.ui.icon('chevron-down', { size: 16 })), panel);
    return h('section', { class: 'home-col home-prog', id: 'home-progress', 'aria-labelledby': 'home-progress-title' }, h('div', { class: 'sec-head' }, h('h2', { id: 'home-progress-title', text: 'Progress' })), fold);
  }

  // Pinned and recent: glyph chips (a 36 px lit window, the name, and when it was opened), the pins first
  function pinsSection() {
    const pins = BL.pins ? BL.pins.list() : [], visits = {}, recent = [];
    for (const p of BL.places ? BL.places() : []) {
      const m = /^([a-z]+)/.exec(p.r), id = m ? m[1] : '';
      if (id && !(id in visits)) visits[id] = p.t;
      if (recent.length >= 5 || p.r.indexOf('module-') === 0) continue;
      const nm = placeName(p.r); if (!nm || pins.indexOf(id) >= 0) continue;
      recent.push({ r: p.r, id: nm.kind === 'Simulator' || nm.kind === 'Experiment' ? id : (nm.kind === 'Tutorial' ? 'tutorials' : 'challenges'), title: nm.title + (nm.sub ? ' · ' + nm.sub : ''), when: ago(p.t) });
    }
    const chip = (href, id, title, small) => h('li', null, h('a', { class: 'gchip', href: href }, lit(id, 36), h('span', null, title, small ? h('small', { text: small }) : null)));
    const nameOfId = id => { const m = BL.meta ? BL.meta(id) : null; return (m && m.title) || id; };
    if (!pins.length && !recent.length) return null;
    return h('section', { class: 'home-col home-pr', id: 'home-pr', 'aria-labelledby': 'home-pr-title' }, h('div', { class: 'sec-head' }, h('h2', { id: 'home-pr-title', text: pins.length && recent.length ? 'Pinned and recent' : pins.length ? 'Pinned' : 'Recent' })),
      h('div', { class: 'gchips' },
        pins.length ? h('ul', { class: 'gchip-list', id: 'home-pins', 'aria-label': 'Pinned' }, pins.map(id => chip('#' + id, id, nameOfId(id), 'Pinned' + (visits[id] ? ' · ' + ago(visits[id]) : '')))) : null,
        recent.length ? h('ul', { class: 'gchip-list', id: 'home-recent', 'aria-label': 'Recent' }, recent.map(r => chip('#' + r.r, r.id, r.title, r.when))) : null));
  }

  let homeOffs = [];
  BL.views.home = {
    enter(root, arg) {
      mpMemo = new Map();
      try { homeEnter(root, arg); } finally { mpMemo = null; }
    },
    leave() { for (const f of homeOffs.splice(0)) { try { f(); } catch (e) { /* ignore */ } } },
  };
  function homeEnter(root, arg) {
    {
      for (const f of homeOffs.splice(0)) { try { f(); } catch (e) { /* ignore */ } }
      const role = chosen(), other = !!role && role !== 'romp', forced = arg === 'chooser', every = showAllNow();
      const choosing = forced || (!role && !BL.store.get('roleSkip', false));
      const st = ss(), vis = visible(), list = flat(st.pathway), wrap = h('div', { class: 'wrap pg home' + (choosing ? ' is-choosing' : '') });
      root.appendChild(wrap);
      const ov = overall(vis), next = lessonTarget(list), rec = quizRec();
      const qp = questionPool(), pool = qp.questions, counted = countRecord(rec, pool), tried = counted.attempted, right = counted.secure;
      // the palette is the one search: the box on this page opens it with the typed words (the #search address still gives a results page)
      const go = () => { const q = input.value.trim(); if (BL.ui && BL.ui.palette) BL.ui.palette.open(q); else { if (BL.search) BL.search.pending = q; BL.go('search' + (q && /^[a-z0-9]+$/.test(q) ? '-' + q : '')); } };
      const input = h('input', { class: 'input', id: 'home-search', type: 'search', placeholder: 'Search lessons and questions', 'aria-label': 'Search lessons, tutorials, simulators, readings and questions', 'aria-describedby': 'home-search-hint', on: { keydown: ev => { if (ev.key === 'Enter') { ev.preventDefault(); go(); } } } });
      const written = role && curriculaFor(role).some(k => BL.CURRICULA[k] && arr(BL.CURRICULA[k].areas).length);
      const lead = role ? (written ? PATHWAYS[role].lead.replace(/ The dedicated [^.]+ is being written\.$/, '') : PATHWAYS[role].lead) : '';
      const leadText = role ? lead : 'Explore radiation transport, operate virtual instruments and test your understanding. Your training pathway brings the relevant experiments, lessons and exam questions together.';

      // the head: the h1 (quiet; for speech only at the compact tier, where the top bar names the page), the pathway and the search.
      // The hint is the search box's description only (hidden, read through aria-describedby), so no spacing setting can cut it.
      wrap.appendChild(h('header', { class: 'home-head' }, h('h1', { class: tierNow() === 'compact' ? 'sr' : null, id: 'home-title', text: 'Home' }),
        role ? h('p', { class: 'home-path', id: 'home-pathway-line' }, 'Pathway: ' + PATHWAYS[role].name + (every ? ' (every section is shown). ' : '. '), h('a', { href: '#role', id: 'home-change-role', class: 'link', text: 'Change pathway' }))
          : h('p', { class: 'home-path', text: 'Radiation physics for clinical training' }),
        h('div', { class: 'home-search', role: 'search' }, input, BL.ui.button({ id: 'home-search-go', label: 'Search', icon: 'search', onClick: go })),
        h('div', { id: 'home-search-hint', hidden: '', text: 'Press / anywhere to search, or Ctrl K to jump to a page.' })));

      const M = BL.missions, msum = M ? M.summary(M.list(null)) : { done: 0, stars: 0, max: 0, three: 0, total: 0 };
      const streak = BL.activity ? BL.activity.streak() : { current: 0, best: 0, today: false };
      const isNew = ov < 0.02 && !tried && !msum.done;
      const fresh = isNew && !streak.current && !streak.best;           // nothing done yet: every progress figure is zero
      const goItem = x => { if (x.mission) { if (x.running) BL.go(x.mission.section + (x.mission.preset ? '-' + x.mission.preset : '')); else BL.missions.start(x.mission.id); } else if (x.href) BL.go(x.href.slice(1)); };
      const rec0 = RECS[role] || null;
      const pickMod = ids => { for (const id of ids) { const m = list.find(x => x.id === id); if (m) return m; } return null; };
      const firstMod = (rec0 && pickMod(rec0.modules)) || list.find(m => m.area === 'physics') || list[0];
      let fig = null, startBtn = null;
      // Continue (a quiet link): once there is progress or a place visited; a new trainee sees the one action of the hero
      const recentNow = (BL.places ? BL.places() : []).some(p => p.r.indexOf('module-') !== 0 && placeName(p.r));
      const contOn = !!next && (!isNew || recentNow);
      const contLink = (href, text) => h('a', { class: 'link', href: href, id: 'home-continue' }, text);
      // it names the next lesson only while that lesson is not read to its end; else the newest place there is something to continue in
      // (BL.resume), unless the hero links there already (taken: addresses), else the study plan
      const contElse = taken => {
        let res = null; try { res = BL.resume ? BL.resume() : null; } catch (e) { res = null; }
        return res && res.r && res.name && !taken.has('#' + res.r) ? contLink('#' + res.r, 'Continue: ' + res.name) : BL.views.plan ? contLink('#plan', 'See your study plan') : null;
      };
      let contNext = contOn && !flags(next).end;
      let cont = !contOn ? null : !contNext ? contElse(new Set()) : contLink('#module-' + next.id, (ov > 0.01 && (mpOf(next).opened || mpOf(next).value > 0) ? 'Continue: ' : 'Next: ') + (next.title || next.id));

      if (choosing) {
        // the newcomer's hero: step one is the chooser; beside it a plate says what will be drawn there (the first scan)
        // a newcomer is at step one of three (then a first lesson and a first scan); a trainee who has a pathway is changing it
        const title = h('h2', { class: 'hero-next choose-h', id: 'role-title', tabindex: '-1' }, h('span', { class: 'eyebrow', text: role ? 'Your pathway' : 'Step 1 of 3' }), h('span', { text: 'Choose your pathway' }));
        fig = litWindow({ cap: 'Your first scan', sub: 'It draws here, with its read-outs', glyph: 'tank' });
        wrap.appendChild(h('section', { class: 'hero new', id: 'home-today', 'aria-labelledby': 'role-title' },
          h('div', { class: 'hero-text', id: 'home-welcome' }, title, h('p', { class: 'hero-at', text: 'It decides which lessons, labs and questions come first.' + (role ? '' : ' Then a first lesson and a first scan.') })),
          chooserRows(), fig, cont && cont.getAttribute('href') !== '#plan' ? h('p', { class: 'choose-cont' }, 'Or carry on where you were. ', cont) : null));
        if (forced) {
          // route role: the focus goes to "Choose your pathway" once the page has arrived (after its h1 took it), never on Back
          let n = 0;
          const tick = () => {
            if (!title.isConnected) { if (n++ < 30) requestAnimationFrame(tick); return; }
            if (BL.navKind && BL.navKind() === 'back') return;
            const a = document.activeElement, atH1 = a && a.tagName === 'H1';
            if (atH1 || n > 20) { if (!a || a === document.body || atH1 || a === document.documentElement) try { title.focus({ preventScroll: true }); } catch (e) { /* ignore */ } return; }
            n++; requestAnimationFrame(tick);
          };
          if (typeof requestAnimationFrame === 'function') requestAnimationFrame(tick);
        }
      } else {
        // the hero: the next action in words, where the trainee stopped, the trail of three stops, the one Start, and the lit window
        const all4 = todayPlan(role, next), mis = all4.find(x => x.mission);
        let plan = all4.length > 1 ? [all4[0]].concat(mis && mis !== all4[0] ? [mis] : [all4[1]]) : all4;
        if (isNew && firstMod) {
          // a first hour: read the first lesson of the pathway, then its first mission. The lesson is the Continue target (the first of
          // the syllabus order), the one the shell's Continue row names, so the page shows one first lesson
          const m0 = next || firstMod;
          const readItem = { id: 'read', icon: 'book', title: 'Read: ' + (str(m0.title) || str(m0.id)), sub: areaName(m0.area || 'other'), min: 15, href: '#module-' + m0.id, module: m0 };
          plan = [readItem].concat(mis ? [mis] : plan.filter(x => x.id !== 'read').slice(0, 1));
        }
        for (const x of plan) if (x.id === 'read' && !x.module) x.module = next;
        const mins = plan.reduce((a, x) => a + x.min, 0), now = plan[0] || null, words = stepWords(now);
        const at = now && now.module ? readAtOf(now.module) : null;
        const atLine = at ? h('p', { class: 'hero-at', id: 'home-today-at' }, 'You stopped at ', h('b', { text: at.title }), at.i >= 0 ? ', section ' + (at.i + 1) + ' of ' + at.n + '.' : '.')
          : now && now.id === 'read' && now.module && words.go === 'Start reading' ? h('p', { class: 'hero-at', id: 'home-today-at', text: [areaName(now.module.area || 'other'), arr(now.module.lesson).length ? plural(arr(now.module.lesson).length, 'section') : '', 'about ' + (now.min || 15) + ' minutes'].filter(Boolean).join(' · ') })
          : now ? h('p', { class: 'hero-at', id: 'home-today-at', text: str(now.sub) + (now.sub ? '.' : '') }) : h('p', { class: 'hero-at', id: 'home-today-at', text: 'No review is due and no mission is waiting. Open any simulator, or read on in the syllabus.' });
        const done = doneStop(role, isNew, plan.map(x => x.href)), stops = [];
        if (done) stops.push({ kind: 'done', item: done, sub: done.sub });
        plan.slice(0, done ? 2 : 3).forEach((x, i) => stops.push({ kind: i ? 'then' : 'now', item: x, sub: [i ? x.short || x.sub : x.sub, x.min ? 'about ' + x.min + ' min' : ''].filter(Boolean).join(' · '), say: i && x.short && x.sub ? [x.sub, x.min ? 'about ' + x.min + ' min' : ''].filter(Boolean).join(' · ') : '' }));
        const run = lastRun();
        // before a lesson: a figure of it; a lesson without one shows the lab that comes after it
        const read = !run && now && now.id === 'read' && now.module ? now.module : null, cov = read && BL.figures && BL.figures.cover ? BL.figures.cover(read.id) : null, lab = read && plan[1] && plan[1].mission && BL.meta ? BL.meta(plan[1].mission.section) : null;
        fig = run ? litWindow({ run: run, cap: 'Your last run', sub: [run.title, dayWord(run.when)].filter(Boolean).join(' · '), href: '#' + run.id + (run.setup ? '-' + run.setup : ''), hrefText: 'Open this set-up' })
          : cov ? litWindow({ cover: cov, cap: 'From this lesson', sub: cov.title, alt: { cap: 'Next: a lesson', sub: now.title } })
          : lab ? litWindow({ cap: 'Then: ' + lab.title, sub: plan[1].title, glyph: plan[1].mission.section, href: '#' + plan[1].mission.section, hrefText: 'Open the lab' })
          : litWindow({ cap: now ? 'Next: ' + (BL.meta && now.mission && BL.meta(now.mission.section) ? BL.meta(now.mission.section).title : now.id === 'read' ? 'a lesson' : now.id === 'plan' ? 'your study plan' : 'questions') : 'Nothing is waiting', sub: now ? now.title : '', glyph: stepGlyph(now) });
        // Continue never names the hero's own step in other words: when the trail already holds that lesson it goes where the shell's
        // Continue row goes (BL.resume), unless the hero links there too; then to the study plan
        if (contNext && plan.concat(done || []).some(x => x.href === '#module-' + next.id)) contNext = false;
        if (contOn && !contNext) {
          const taken = new Set(stops.map(x => x.item.href).concat([fig && fig.querySelector('#home-lw-open') ? fig.querySelector('#home-lw-open').getAttribute('href') : '', '#module-' + next.id]));
          cont = contElse(taken);
        }
        startBtn = now ? BL.ui.button({ id: 'home-start', label: words.go, kind: 'primary', icon: 'play', onClick: () => goItem(now) }) : null;
        if (startBtn) startBtn.classList.add('big');
        const d0 = new Date();
        wrap.appendChild(h('section', { class: 'hero', id: 'home-today', 'aria-labelledby': 'home-today-legend home-today-title' },
          h('div', { class: 'hero-text' },
            h('p', { class: 'hero-eye' }, h('span', { class: 'eyebrow', id: 'home-today-legend', text: 'Today' }), h('span', { class: 'hero-min', id: 'home-today-min', text: plan.length ? 'About ' + Math.max(5, Math.round(mins / 5) * 5) + ' minutes' : '' }),
              h('span', { class: 'hero-date', text: DOW[d0.getDay()] + ' ' + d0.getDate() + ' ' + MON[d0.getMonth()] + (streak.current ? ' · streak ' + plural(streak.current, 'day') + (streak.today ? ', kept today' : '') : '') })),
            h('h2', { class: 'hero-next', id: 'home-today-title', text: words.say }), atLine,
            stops.length ? h('details', { class: 'trail-fold', id: 'home-plan-fold', open: tierNow() === 'compact' ? null : '' },
              h('summary', null, h('span', { class: 'dot', 'aria-hidden': 'true' }), h('span', null, h('b', { text: 'Now: ' }), briefStep(now) + '.' + (plan[1] ? ' Then ' + briefStep(plan[1]) + '.' : '')), BL.ui.icon('chevron-down', { size: 16 })),
              trail(stops, goItem)) : null),
          // Continue keeps 3.0.2's line under it (the area and how far) while it names the next lesson
          h('div', { class: 'hero-act' }, startBtn, cont, cont && contNext ? h('span', { class: 'hero-cont-s', id: 'home-continue-s', text: areaName(next.area || 'other') + ' · ' + pctText(mpOf(next)).toLowerCase() }) : null),
          fig));
      }
      if (!next) wrap.appendChild(h('p', { class: 'muted', id: 'home-empty', text: 'No modules are loaded in this build.' }));

      // the grid: Labs for your pathway (7 columns), Progress (5), Pinned and recent (12)
      const openArea = key => { const o = Object.assign({}, ss().open); o[key] = true; ssSave({ open: o }); drawAreas(); const e = BL.$('areasec-' + key); if (e && e.scrollIntoView) e.scrollIntoView({ behavior: BL.ui.reduced() ? 'auto' : 'smooth', block: 'start' }); const b = BL.$('area-' + key); if (b) try { b.focus({ preventScroll: true }); } catch (e2) { /* ignore */ } };
      const grid = h('div', { class: 'grid12 home-grid' });
      let prSec = null;
      const drawPins = () => { const n = pinsSection(); if (prSec && prSec.parentNode) { if (n) prSec.parentNode.replaceChild(n, prSec); else prSec.remove(); } else if (n) grid.appendChild(n); prSec = n; };
      grid.appendChild(featuredSection(role, drawPins));
      grid.appendChild(progressSection({ scope: role ? (every ? ' (whole bank)' : ' (your pathway)') : '', vis: vis, pathway: st.pathway, tried: tried, right: right, pool: pool, ov: ov, msum: msum, streak: streak, fresh: fresh, openArea: openArea }));
      wrap.appendChild(grid);
      drawPins();
      // below 900 px of view width Progress is one line with a disclosure; from 900 px it is open
      const foldEl = grid.querySelector('.home-prog-fold'), trailFold = wrap.querySelector('#home-plan-fold');
      // at the compact tier the top bar names the page, so the h1 is for speech only (the house .sr class)
      if (BL.ui && BL.ui.onTier) homeOffs.push(BL.ui.onTier(() => { if (foldEl) foldEl.open = !narrow(); if (trailFold) trailFold.open = tierNow() !== 'compact'; const t1 = document.getElementById('home-title'); if (t1) t1.classList.toggle('sr', tierNow() === 'compact'); }));

      if (role && !choosing) welcome(wrap, role);
      const due = dueItems(7);
      if (due.over.length || due.soon.length) {
        const row = it => h('li', null, h('a', { href: str(it.href) || '#plan', text: str(it.title) }), h('span', { class: 'small dim', text: str(it.due).slice(0, 10) + (it.kind ? ' · ' + it.kind : '') + (it.bySupervisor ? ' · set by your supervisor' : '') }));
        wrap.appendChild(BL.ui.panel('Due soon', h('div', { class: 'syl-due stack', style: 'gap:8px' },
          due.over.length ? h('div', { id: 'home-due-over' }, BL.ui.badge(due.over.length + ' overdue', 'warn'), h('ul', null, due.over.slice(0, 5).map(row))) : null,
          due.soon.length ? h('div', { id: 'home-due-soon' }, BL.ui.badge(due.soon.length + ' in the next 7 days', 'accent'), h('ul', null, due.soon.slice(0, 5).map(row))) : null),
          { id: 'home-due', class: due.over.length ? 'warn' : '', actions: [h('a', { class: 'btn small', href: '#plan', id: 'home-due-plan', text: 'Open the study plan' })] }));
      }

      // a suggested first hour (for a trainee who has not begun), numbered
      if (isNew) {
        const mine = arr(BL.TUTORIALS).filter(t => t && t.id && (every || tutorialServes(t))).sort((a, b) => (a.level || 9) - (b.level || 9));
        const tut = (rec0 && rec0.tutorials.map(id => mine.find(t => t.id === id)).find(Boolean)) || mine[0];
        const m1 = next || firstMod, topic = m1 ? topicsOf(m1)[0] : '';      // the lesson the hero names, so the page has one first lesson
        const simSec = rec0 ? featured(role, 12).find(x => rec0.sims.indexOf(x.id) >= 0) || featured(role, 1)[0] : null;
        const steps = role ? [
          ['Read a first lesson (about 15 minutes). ', m1 ? h('a', { href: '#module-' + m1.id, text: m1.title || m1.id }) : 'Choose any module below.'],
          ['Do one guided practical (about 25 minutes). ', tut ? h('a', { href: '#tutorial-' + tut.id, text: tut.title || tut.id }) : (simSec ? h('a', { href: '#' + simSec.id, text: 'Open ' + simSec.title + ' and change one thing at a time' }) : 'No tutorial serves your pathway yet.')],
          ['Answer ten questions on what you read (about 10 minutes). ', h('a', { href: '#questions' + (topic && /^[a-z0-9]+$/.test(topic) ? '-' + topic : ''), text: 'Start the questions' })],
          ['Look around a simulator (about 10 minutes). ', simSec ? h('a', { href: '#' + simSec.id, text: 'Open ' + simSec.title }) : h('a', { href: '#bench', text: 'Open the bench' })],
          ['Then search with the / key, or change your pathway from the button at the top.', '']] : [
          ['Read a first lesson (about 15 minutes). ', m1 ? h('a', { href: '#module-' + m1.id, text: m1.title || m1.id }) : 'Choose any module below.'],
          ['Do one guided practical (about 25 minutes). ', tut ? h('a', { href: '#tutorial-' + tut.id, text: tut.title || tut.id }) : h('a', { href: '#bench', text: 'Open the bench and change one thing at a time' })],
          ['Answer ten questions on what you read (about 10 minutes). ', h('a', { href: '#questions' + (topic && /^[a-z0-9]+$/.test(topic) ? '-' + topic : ''), text: 'Start the questions' })],
          ['Look around the bench (about 10 minutes). ', h('a', { href: '#bench', text: 'Open the bench' })],
          ['Then choose your pathway above and search with the / key.', '']];
        wrap.appendChild(h('section', { class: 'pg-sec home-first', id: 'home-first', 'aria-labelledby': 'home-first-title' }, h('div', { class: 'pg-sec-h' }, h('h2', { id: 'home-first-title', text: role ? 'A first hour, for the ' + PATHWAYS[role].name + ' pathway' : 'A first hour' })),
          h('ol', { class: 'syl-steps', id: 'home-first-hour' }, steps.map(s => h('li', null, h('span', null, s[0], s[1]))))));
      }

      // the syllabus: one row per area (collapsed unless opened), each opening onto its modules; a 12 px square a module
      const areasBox = h('div', { class: 'syl-areas', id: 'home-areas' });
      const squares = mods => h('span', { class: 'squares s12', 'aria-hidden': 'true' }, mods.map(m => { const v = mpOf(m).value; return h('i', { class: v >= 0.95 ? 'on' : v > 0.005 ? 'half' : null }, v >= 0.95 ? BL.ui.icon('check', { size: 12 }) : null); }));
      const drawAreas = () => {
        BL.clear(areasBox);
        const s = ss(), groups = byArea(visible(), s.pathway);
        for (const g of groups) {
          let open = !!s.open[g.key];
          const avg = overall(g.mods), body = h('div', { class: 'grid syl-body', id: 'area-body-' + g.key });
          const fill = () => { if (!body.firstChild) for (const m of g.mods) body.appendChild(moduleCard(m, ss().pathway)); };
          const nDone = g.mods.filter(m => mpOf(m).value >= 0.95).length, nPart = g.mods.filter(m => { const v = mpOf(m).value; return v > 0.005 && v < 0.95; }).length;
          const head = h('button', { class: 'syl-area-h', type: 'button', id: 'area-' + g.key, 'aria-expanded': String(open), 'aria-controls': 'area-body-' + g.key, 'aria-label': g.name + ': ' + plural(g.mods.length, 'module') + ', ' + Math.round(100 * avg) + '% done' + (nDone || nPart ? ' (' + [nDone ? nDone + ' done' : '', nPart ? nPart + ' begun' : ''].filter(Boolean).join(', ') + ')' : '') },
            chev(), h('span', { class: 'syl-an', text: g.name }), h('span', { class: 'syl-area-n', text: plural(g.mods.length, 'module') }), squares(g.mods), h('span', { class: 'syl-area-p', text: Math.round(100 * avg) + '%' }));
          head.addEventListener('click', () => { open = !open; head.setAttribute('aria-expanded', String(open)); body.hidden = !open; if (open) fill(); const o = Object.assign({}, ss().open); o[g.key] = open; ssSave({ open: o }); });
          if (open) fill(); body.hidden = !open;
          areasBox.appendChild(h('section', { class: 'syl-area', id: 'areasec-' + g.key }, head, body));
        }
        areasBox.classList.toggle('is-empty', !groups.length);
        if (!groups.length) areasBox.appendChild(BL.ui.callout('note', 'No modules are loaded in this build.'));
      };
      const setAll = open => { const o = {}; for (const g of byArea(visible(), ss().pathway)) o[g.key] = open; ssSave({ open: o }); drawAreas(); };
      const pathBox = h('div');
      const drawPath = () => { BL.clear(pathBox); pathBox.appendChild(BL.seg('home-pathway', [['teap', 'ACPSEM TEAP'], ['abr', 'ABR and AAPM']], ss().pathway, v => { ssSave({ pathway: v }); drawPath(); drawAreas(); })); };
      if (!other) drawPath();
      wrap.appendChild(h('section', { class: 'pg-sec', id: 'home-syllabus', 'aria-labelledby': 'home-syllabus-title' },
        h('div', { class: 'pg-sec-h' }, h('h2', { id: 'home-syllabus-title', text: 'Syllabus' }), h('span', { class: 'small dim grow', text: plural(vis.length, 'lesson') + (role && !every ? ' in the ' + PATHWAYS[role].name + ' pathway' : '') + ', in ' + plural(byArea(vis, st.pathway).length, 'area') + '. Take them in any order.' })),
        h('div', { class: 'syl-tools' }, other ? null : h('span', { class: 'legend', text: 'Outcome codes' }), other ? null : pathBox, h('span', { class: 'grow' }),
          BL.ui.button({ id: 'home-expand', label: 'Expand all', kind: 'quiet', size: 'small', onClick: () => setAll(true) }), BL.ui.button({ id: 'home-collapse', label: 'Collapse all', kind: 'quiet', size: 'small', onClick: () => setAll(false) })),
        areasBox));
      drawAreas();
      wrap.appendChild(h('section', { class: 'syl-note', id: 'home-note', 'aria-labelledby': 'home-note-title' }, h('h2', { id: 'home-note-title', text: 'What this is and is not' }),
        h('p', { id: 'home-lead', text: leadText }),
        h('p', { html: 'The transport engine is checked against NIST data, EGS4 electron ranges and the Fano test (see <a href="#data">Data</a> and <a href="#about-validation">Validation</a>), but it works on a two-dimensional slice and simplifies some physics. It teaches mechanisms and orders of magnitude; it is not a treatment planning system or a commissioning tool, and nothing here is for clinical use. The questions are original and are not past examination questions. Where the lessons name the ACPSEM, ABR or AAPM documents, check the current versions. Progress is kept only in this browser.' })));

      // the last run is drawn once the window is in the page (the chart measures its box)
      const dr = drawRun(fig);
      if (dr) homeOffs.push(() => { try { dr.off(); dr.ch.destroy(); } catch (e) { /* ignore */ } });
      const dc = drawCover(fig); if (dc) homeOffs.push(dc);
    }
  }

  // #role opens the pathway chooser again (the home page, with the chooser as its hero and the focus on "Choose your pathway").
  BL.views.role = { enter(root) { BL.views.home.enter(root, 'chooser'); }, leave() { BL.views.home.leave(); } };

  // ---------- a module ----------
  const SKEY = 'syl-sec-';
  function refList(m) {
    const items = arr(m.refs).filter(Array.isArray);
    if (!items.length) return h('p', { class: 'muted small', text: 'No reading list is attached to this module yet.' });
    return h('ul', { class: 'syl-refs', id: 'mod-refs' }, items.map(r => {
      const key = str(r[0]), ref = BL.REFS && Object.prototype.hasOwnProperty.call(BL.REFS, key) ? BL.REFS[key] : null;
      return h('li', { 'data-ref': key },
        ref && ref.cite ? h('span', { text: str(ref.cite) }) : h('span', null, BL.ui.badge('Citation not found', 'warn'), ' ', h('span', { class: 'small dim', text: 'key: ' + key })),
        r[1] ? h('div', { class: 'small muted', text: 'Read: ' + str(r[1]) }) : null,
        ref && (ref.kind || ref.free) ? h('div', { class: 'small dim', text: [ref.kind, ref.free ? 'free to read' : ''].filter(Boolean).join(' · ') }) : null);
    }));
  }
  function moduleNotFound(wrap, arg) {
    wrap.appendChild(BL.ui.callout('warn', h('p', null, h('b', { text: arg ? 'No module called “' + arg + '”. ' : 'No module chosen. ' }), h('a', { href: '#home', text: 'Back to the syllabus' }))));
  }

  // A paragraph of more than 150 words is shown as two or three shorter ones, cut where a sentence ends outside any inline tag.
  // The words are the same; only the paragraph break is new (a reading aid, not an edit of the lesson).
  // It works on the html text, so it needs no layout and a test can check every module. Only top-level paragraphs are cut.
  const LONG_WORDS = 150, VOID_TAG = /^(br|hr|img|wbr|input)$/i;
  function wordCount(t) { return t.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').split(/\s+/).filter(Boolean).length; }
  function tagDepth(t) { let d = 0, m; const re = /<(\/?)([a-z][a-z0-9]*)[^>]*?(\/?)>/gi; while ((m = re.exec(t))) { if (m[3] || VOID_TAG.test(m[2])) continue; d += m[1] ? -1 : 1; } return d; }
  function splitPara(html) {
    const total = wordCount(html);
    if (total <= LONG_WORDS) return [html];
    const cuts = [], re = /([.!?][)”"']?)(\s+)(?=(?:<(?!\/)[a-z][^>]*>)*[A-Z(“"'])/g; let m;
    while ((m = re.exec(html))) {
      const at = m.index + m[1].length, head = html.slice(0, at);
      if (tagDepth(head) === 0) cuts.push([at, at + m[2].length, wordCount(head)]);
    }
    if (!cuts.length) return [html];
    const n = Math.ceil(total / 90), picks = [];
    for (let k = 1; k < n; k++) { const want = total * k / n; let best = null; for (const c of cuts) if (picks.indexOf(c) < 0 && (!best || Math.abs(c[2] - want) < Math.abs(best[2] - want))) best = c; if (best) picks.push(best); }
    picks.sort((x, y) => x[0] - y[0]);
    let pos = 0; const parts = [];
    for (const c of picks) { parts.push(html.slice(pos, c[0])); pos = c[1]; }
    parts.push(html.slice(pos));
    return parts;
  }
  function splitLongHtml(html) {
    return String(html).replace(/<p((?:\s[^>]*)?)>([\s\S]*?)<\/p>/gi, (all, attrs, body) => (wordCount(body) <= LONG_WORDS ? all : splitPara(body).map(x => '<p' + attrs + '>' + x + '</p>').join('')));
  }
  BL.syllabus = BL.syllabus || {}; BL.syllabus.splitLongHtml = splitLongHtml;
  // Calls onEnd once when `el` (a marker after the last line of a lesson) comes into view. Returns a function that stops watching.
  function watchEnd(el, onEnd) {
    let io = null, off = null, over = false;
    const stop = () => { try { if (io) io.disconnect(); } catch (e) { /* already gone */ } if (off) off(); io = null; off = null; };
    const hit = () => { if (over) return; over = true; stop(); onEnd(); };
    try { if (typeof IntersectionObserver === 'function') { io = new IntersectionObserver(es => { if (arr(es).some(e => e && e.isIntersecting)) hit(); }); io.observe(el); } } catch (e) { io = null; }
    if (!io) {
      const check = () => { try { if (el.getBoundingClientRect().top <= (window.innerHeight || 0)) hit(); } catch (e) { /* no layout */ } };
      window.addEventListener('scroll', check, true); window.addEventListener('resize', check);
      off = () => { window.removeEventListener('scroll', check, true); window.removeEventListener('resize', check); };
    }
    return stop;
  }
  // ---------- the reading frame ----------
  // readingFrame(rd, { sections, spineTitle, mark, onSection, onAt }) turns what BL.ui.reading gives into the reading page:
  // the head, then an outline beside the text (the spine), the text, and the blocks beside it. In order in the page: head (eyebrow,
  // h1, lead), outline, Contents bar, text, blocks. How many columns stand side by side is data-cols on the root, measured
  // against the text size, so a larger text gives up its side columns before its measure: 1 the text alone (Contents bar, blocks
  // after it), 2 text and blocks (Contents bar), 3 and 4 all three (4: the wide sizes).
  //   sections: [{ el, title, words }]   el: the section or heading to go to; words: its length, for the minutes left
  //   spineTitle: the outline's title ('In this lesson'); mark: { i, text } a word under one entry ("You stopped here")
  //   onSection(i): section i has become the one being read; onAt(i): it has been that for 0.8 s
  //   onCols(c): how many columns stand side by side has changed (c is data-cols, '1' to '4')
  // Gives { main, sub, contents, at(), go(i, { still }), refresh(), off() }. Call off() when the page is left.
  function readingFrame(rd, o) {
    o = o || {};
    const root = rd.root, grid = root.querySelector('.rd-grid'), secs = arr(o.sections), id = root.id || 'read', n = secs.length;
    const total = secs.map((s, i) => secs.slice(i).reduce((a, x) => a + (x.words || 0), 0));       // words from the start of section i to the end
    const minutes = w => Math.max(1, Math.round(w / 200));
    root.classList.add('rd-frame');
    if (rd.contents) rd.contents.remove();                 // the Contents button of this page stands in its bar, after the h1
    grid.insertBefore(rd.head, grid.firstChild);
    const cbtn = h('button', { type: 'button', class: 'btn quiet rd-contents', id: id + '-contents', hidden: n ? null : true }, icon('menu'), h('span', { class: 'btn-label', text: 'Contents' }), BL.ui.icon('chevron-down', { size: 14 }));
    const where = h('span', { class: 'rd-at', id: id + '-at' });
    const sub = h('div', { class: 'rd-sub', id: id + '-sub', hidden: n ? null : true }, cbtn, where);
    const main = h('div', { class: 'rd-main' }, sub);
    grid.insertBefore(main, rd.body); main.appendChild(rd.body);
    let at = -1, held = -1, heldY = null, settling = 0, timer = 0, frame = 0, dead = false;

    // go to a section: its heading clear of the top bar (scroll-margin-top in 70-reading.css), the focus on it
    function go(i, how) {
      const s = secs[i]; if (!s || !s.el) return false;
      held = i; heldY = null;
      const head = (s.el.querySelector && s.el.querySelector('h2, h3')) || s.el;
      const still = (how && how.still) || (BL.ui.reduced && BL.ui.reduced());
      try { head.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' }); } catch (e) { /* no layout */ }
      try { if (!head.hasAttribute('tabindex')) head.setAttribute('tabindex', '-1'); head.focus({ preventScroll: true }); } catch (e) { /* the page has moved anyway */ }
      settle(400); show(i); return true;
    }
    BL.ui.menu(cbtn, { id: id + '-contents-menu', label: 'Contents', title: o.spineTitle || 'On this page', items: () => secs.map((s, i) => ({ label: s.title, sub: o.mark && o.mark.i === i ? o.mark.text : '', current: i === at, onSelect: () => go(i) })) });

    // the outline
    const foot = h('p', { class: 'rd-spine-foot' }), links = [];
    if (n && rd.spine) {
      const r = BL.route ? BL.route() : null, here = r ? '#' + r.name + (r.arg ? '-' + r.arg : '') : '#home';
      rd.spine.appendChild(h('p', { class: 'eyebrow', text: o.spineTitle || 'On this page' }));
      rd.spine.appendChild(h('ol', null, secs.map((s, i) => {
        const a = h('a', { href: here, 'data-i': String(i), on: { click: ev => { if (ev && (ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.button > 0)) return; if (ev && ev.preventDefault) ev.preventDefault(); go(i); } } },
          h('span', { text: s.title }), o.mark && o.mark.i === i ? h('span', { class: 'rd-mark' }, h('span', { class: 'sr', text: ', ' }), o.mark.text) : null);
        links.push(a); return h('li', null, a);
      })));
      rd.spine.appendChild(foot); rd.spine.hidden = false; rd.spine.setAttribute('aria-label', o.spineTitle || 'Contents');
    }
    const line = h('i'); if (rd.progress && n) { rd.progress.appendChild(line); rd.progress.hidden = false; }

    function show(i) {
      if (i === at || i < 0 || i >= n) return;
      at = i;
      links.forEach((a, k) => { if (k === i) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current'); });
      BL.clear(where).append('Section ' + (i + 1) + ' of ' + n, h('span', { class: 'rd-at-t', text: ': ' + secs[i].title }));
      BL.clear(foot).append(h('span', { text: 'Section ' + (i + 1) + ' of ' + n + (total[i] ? ' ·' : '') }), ' ', total[i] ? h('span', { text: 'about ' + minutes(total[i]) + (minutes(total[i]) === 1 ? ' minute left' : ' minutes left') }) : '');
      if (o.onSection) o.onSection(i);
      // the outline keeps the current entry in sight when it has a scroll of its own
      const a = links[i], sp = rd.spine;
      try { if (a && sp.scrollHeight > sp.clientHeight + 1) { const t = a.offsetTop, b = t + a.offsetHeight; if (t < sp.scrollTop) sp.scrollTop = t - 8; else if (b > sp.scrollTop + sp.clientHeight) sp.scrollTop = b - sp.clientHeight + 8; } } catch (e) { /* no layout */ }
      clearTimeout(timer);
      if (o.onAt) timer = setTimeout(() => { if (!dead) o.onAt(i); }, 800);
    }
    // the section being read: the last one whose start has passed a line a little below the bars
    // A jump holds its section (a short last section cannot reach that line) until the page moves again: by hand, or in any other way
    // once the jump has come to rest (find in page, a screen reader, the scrollbar).
    const topBar = () => { try { return parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--top-h')) || 48; } catch (e) { return 48; } };
    function measure() {
      frame = 0; if (dead || !n) return;
      let vh = 0, box = null;
      try { vh = window.innerHeight || 0; box = rd.body.getBoundingClientRect(); } catch (e) { return; }
      if (!vh || !box || !box.height) return;              // no layout (the tests' stand-in page)
      const bars = topBar() + (sub.offsetHeight || 0), mark = bars + Math.min(120, 0.15 * vh);
      let i = 0;
      for (let k = 1; k < n; k++) if (secs[k].el.getBoundingClientRect().top <= mark) i = k; else break;
      if (held >= 0 && heldY !== null && Math.abs(window.scrollY - heldY) > 2) held = -1;
      show(held >= 0 ? held : i);
      const f = (bars - box.top) / Math.max(1, box.height - (vh - bars));
      line.style.width = (100 * Math.max(0, Math.min(1, f))).toFixed(1) + '%';
    }
    const soon = () => { if (!frame && !dead) frame = requestAnimationFrame(measure); };
    const settle = ms => { clearTimeout(settling); settling = setTimeout(() => { if (held >= 0 && heldY === null) heldY = window.scrollY || 0; }, ms); };
    const free = () => { held = -1; }, moved = () => { if (held >= 0 && heldY === null) settle(200); soon(); };
    const LET = ['wheel', 'touchmove', 'pointerdown', 'keydown'];
    window.addEventListener('scroll', moved, { passive: true });
    LET.forEach(k => window.addEventListener(k, free, { passive: true, capture: true }));
    // the columns, against the text size (1 em is the type of the text)
    let ro = null, cols = '';
    function columns() {
      let w = 0, em = 17;
      try { const cs = getComputedStyle(root); w = root.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0); em = parseFloat(getComputedStyle(rd.body).fontSize) || 17; } catch (e) { return; }
      if (!(w > 0)) return;
      const r = w / em, c = r >= 78 ? '4' : r >= 63 ? '3' : r >= 50 ? '2' : '1';
      if (c !== cols) { cols = c; root.setAttribute('data-cols', c); if (o.onCols) o.onCols(c); }
    }
    columns();
    try { ro = new ResizeObserver(() => { columns(); soon(); }); ro.observe(root); ro.observe(rd.head); } catch (e) { ro = null; }
    return {
      main: main, sub: sub, contents: cbtn, at: () => at, go: go, refresh: () => { columns(); if (at < 0) show(0); soon(); },
      off() { dead = true; clearTimeout(timer); clearTimeout(settling); window.removeEventListener('scroll', moved, { passive: true }); LET.forEach(k => window.removeEventListener(k, free, { capture: true })); if (ro) ro.disconnect(); },
    };
  }
  BL.syllabus.readingFrame = readingFrame;

  // ---------- what stands beside a lesson ----------
  // Words that say nothing about where a link belongs. SMALL: never counted. PLAIN: words of nearly every lab and lesson; they count
  // only inside a phrase ("depth dose"). HALF: the same, but one of them in a heading bears out a telling word that is there too.
  const wordsOf = t => new Set(t.split(' '));
  const SMALL = wordsOf('a an and are as at be by for from how in into is it its of on or that the their this to what when why with your you own open lab labs see one two three use using used compare practise read take part about over under between against each not no does do first good bad up off more than through set get six new some same all both which where can');
  const PLAIN = wordsOf('cone beam map read question lesson page view viewer worksheet list practice table data image imag dose dosimetry physic physical measure measurement measur test quality clinical system calculation calculate calculat field radiation teach time material number rate level procedure type case value linear ma');
  const HALF = wordsOf('control effect energy point task work patient protocol design method detector chamber ct mr pet machine kv qa plan factor phantom');
  const stem = w => w.replace(/ies$/, 'y').replace(/([^s])s$/, '$1').replace(/(ing|ed)$/, '');
  // the words of a text as stems, short words and small words left out
  function stems(t) { return Array.from(new Set(stripTags(str(t)).toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 1 && !SMALL.has(w)).map(stem))); }
  const wordy = t => stems(t).filter(w => !PLAIN.has(w) && !/^\d+$/.test(w));
  // two words side by side, one of them at least not plain: "depth dose", "half value", "magnetic field"
  function pairs(t) {
    const q = stripTags(str(t)).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).map(w => (w.length > 1 && !SMALL.has(w) ? stem(w) : '')), out = [];
    for (let i = 1; i < q.length; i++) if (q[i - 1] && q[i] && !(PLAIN.has(q[i - 1]) && PLAIN.has(q[i]))) out.push(q[i - 1] + ' ' + q[i]);
    return out;
  }
  // How telling a word is: rare among the titles of the program's sections and tutorials, it says much.
  // Counted once, from titles alone (about 1200 short lines), when the first lesson opens.
  let RARE = null;
  function telling(w) {
    if (!RARE) {
      RARE = new Map(); let n = 0;
      const add = t => { n++; for (const x of stems(t)) RARE.set(x, (RARE.get(x) || 0) + 1); };
      for (const m of allModules()) for (const s of arr(m.lesson)) if (Array.isArray(s)) add(s[0]);
      for (const t of arr(BL.TUTORIALS)) if (t) add(t.title);
      RARE.n = n || 1;
    }
    return Math.log(RARE.n / (RARE.get(w) || 1));
  }
  // Which section of a lesson a lab or a tutorial goes with, from its title alone. A section qualifies only when a telling word of
  // the title is in its heading and a second one is in the heading or the text, or when a phrase of the title is in the heading.
  // Most links qualify nowhere, and then they stand beside the text only: a wrong link under a heading is worse than none.
  // Gives i: the section or -1; v: how well it fits there; all: how much of the whole lesson it goes with (for the cards).
  const FITS = 2.7;
  function placeIn(lesson) {
    const S = lesson.map(s => ({ h: new Set(wordy(s[0])), b: new Set(wordy(s[1])), p: new Set(pairs(s[0])) })), n = S.length || 1;
    const share = (k, w) => 1 - (S.filter(s => s[k].has(w)).length - 1) / n;
    return title => {
      const W = wordy(title), P = pairs(title), size = Math.sqrt(4 + W.length), v = S.map(() => 0), head = S.map(() => 0), more = S.map(() => 0);
      for (const w of W) {
        const g = telling(w), half = HALF.has(w);
        S.forEach((s, i) => {
          if (s.h.has(w)) { v[i] += (half ? 0.8 : 1.6) * g * share('h', w); if (half) more[i]++; else head[i]++; }
          else if (!half && s.b.has(w)) { v[i] += 0.4 * g * share('b', w); if (g > 2.5) more[i]++; }
        });
      }
      let best = -1, top = FITS * size;
      S.forEach((s, i) => { const said = P.some(x => s.p.has(x)); if (said) v[i] += 2; if ((head[i] && head[i] + more[i] > 1 || said) && v[i] >= top) { if (best < 0 || v[i] > top) best = i; top = v[i]; } });
      return { i: best, v: (best < 0 ? 0 : top) / size, all: v.reduce((a, x, i) => a + (head[i] ? x : 0), 0) / size };
    };
  }
  // A section with something to run or to work out: the simulators, the beam models and the uncertainty lab. The map, the library,
  // the data tables, the questions and other lessons are places to look things up.
  const isLab = sec => { const M = BL.meta ? BL.meta(sec) : null; return !!M && (M.kind === 'simulator' || sec === 'beams' || sec === 'uncert'); };
  BL.syllabus.isLab = isLab;
  const plainName = t => str(t).toLowerCase().replace(/^(open|view|see|practise)\s+/, '').replace(/^the\s+/, '').replace(/\s+lab$/, '').replace(/[^a-z0-9]+/g, ' ').trim();
  // what a lesson links to, in its own order. labs: { href, sec, title (the lab's), sub (what opens; nothing when it would only repeat
  // the title), label (the lesson's words), name (for matching) }; look: { href, label } for the places to look things up
  function linksOf(m) {
    const labs = [], look = [], split = r => { const a = /^([a-z]+)(?:-(.+))?$/.exec(r); return a ? { sec: a[1], arg: a[2] || '' } : { sec: r, arg: '' }; };
    for (const l of arr(m.links)) {
      if (!Array.isArray(l) || !l[0]) continue;
      const r = split(str(l[0])), label = str(l[1] || l[0]); if (!isLab(r.sec)) { look.push({ href: '#' + l[0], label: label }); continue; }
      const M = BL.meta(r.sec), ps = arr(BL.PRESETS && BL.PRESETS[r.sec]).find(x => x && x.id === r.arg), sub = ps ? str(ps.title) : label;
      labs.push({ href: '#' + l[0], sec: r.sec, deep: !!ps, title: M.title, sub: plainName(sub) === plainName(M.title) ? '' : sub, label: label, name: (ps ? str(ps.title) + ' ' : '') + str(l[1]) });
    }
    for (const s of arr(m.scenes)) {
      const sc = arr(BL.SCENES).find(x => x && x.id === s), M = BL.meta ? BL.meta('bench') : null, t = sc ? str(sc.title || s) : '';
      if (sc) labs.push({ href: '#bench-' + s, sec: 'bench', deep: true, title: M ? M.title : 'Bench', sub: t, label: 'Experiment: ' + t, name: t });
    }
    return { labs: labs, look: look };
  }
  // The terms of a section: the words in bold that the lesson itself defines, each with the sentence that does it. A bold word counts
  // only as the subject of its sentence: at its start (or after an article) and followed by "is a", "is the" or "means"; or by a colon
  // when it carries its abbreviation ("Tissue-air ratio (TAR): dose ..."), for a bold word and a colon alone are mostly a small heading
  // ("Storage: ..."); or named just before a colon ("the rise is the build-up region: ...").
  // One term a sentence. Nothing is written here: every word is the lesson's; a sentence over 200 characters ends at a semicolon.
  const TERM_IS = /^(?: \([^)]{1,40}\))? (?:(?:is|are) (?:an? (?!(?:task|special|different|quantification|large|short)\b)|the (?!(?:same|rest|other|main|simplest|critical|largest correction|usual|commonest)\b)|how |what |one |dose |defined |measured |given by |called |that )|means )/;
  const TERM_NAMED = /\b(?:is|are) (?:called )?(?:the|an?) $|\b(?:called|causes?) (?:the |an? )?$/i;
  const TERM_LONG = 200;
  function termsOf(html) {
    const out = [], had = new Set(), size = x => stripTags(x).length;
    for (const p of String(html).match(/<(p|li)\b[^>]*>[\s\S]*?<\/\1>/gi) || []) {
      const cuts = [0], re = /[.!?][)”"']?\s+(?=(?:<[^>]*>)*[A-Z(“"'])/g; let k; while ((k = re.exec(p))) cuts.push(k.index + k[0].length); cuts.push(p.length);
      for (let i = 0; i < cuts.length - 1; i++) {
        let s = p.slice(cuts[i], cuts[i + 1]).replace(/<\/?(?:p|li|i|em|strong|a|span|ul|ol|br)\b[^>]*>/gi, '').replace(/\s+/g, ' ').trim();
        const x = /^([^<:;]*)<b>([\s\S]*?)<\/b>/i.exec(s); if (!x) continue;
        const t = stripTags(x[2]).trim(), rest = s.slice(x[0].length).replace(/<[^>]*>/g, ''), key = t.toLowerCase();
        if (t.length < 2 || t.split(/\s+/).length > 6 || /[:.=;,]|^\d|^an? /i.test(t) || had.has(key)) continue;
        const alone = /^(?:an?|the)? ?$/i.test(x[1]), colon = /^( \([^)]{1,40}\))?: /.exec(rest);
        const noun = colon && /^(?:the|an?|dose) /.test(rest.slice(colon[0].length)) && (colon[1] || / [A-Z]{2,}$/.test(t) || (/^the /i.test(x[1]) && t.split(' ').length > 2));
        if (!(alone && (TERM_IS.test(rest) || noun)) && !(colon && TERM_NAMED.test(x[1]))) continue;
        s = s.replace(/<\/?b>/gi, '');
        if (size(s) > TERM_LONG) { let c = -1; for (let q = s.indexOf('; '); q > 0; q = s.indexOf('; ', q + 1)) if (!/&[a-z]+$/i.test(s.slice(0, q)) && size(s.slice(0, q)) < TERM_LONG) c = q; if (c < 60) continue; s = s.slice(0, c) + '.'; }
        if (!/[.)]$/.test(s) || stripTags(s).split(/\s+/).length < 6 || s.split('(').length !== s.split(')').length || /\b(module|lesson|section|above|below)\b/i.test(stripTags(s))) continue;
        had.add(key); out.push({ t: t, html: /^[a-z]{2}[a-z-]*(?=\s|$)(?!\s*[=(])/.test(x[2]) ? x[2].charAt(0).toUpperCase() + x[2].slice(1) : x[2], s: s });      // a symbol (k with its subscript, n) keeps its case
      }
    }
    return out;
  }
  BL.syllabus.termsOf = termsOf;

  // the "You stopped at" card a lesson last showed, so that Back rebuilds the page as it was left and its scroll place still fits
  const CARD = 'bl-mod-card';
  const cards0 = () => { try { return JSON.parse(window.sessionStorage.getItem(CARD) || '{}') || {}; } catch (e) { return {}; } };
  const cardWas = id => { const c = cards0(); return Object.prototype.hasOwnProperty.call(c, id) ? c[id] : undefined; };
  const cardKeep = (id, v) => { try { const c = cards0(); c[id] = v; window.sessionStorage.setItem(CARD, JSON.stringify(c)); } catch (e) { /* no session storage: the card is a convenience */ } };
  const stoppedWhen = t => { const w = dayWord(t); return !w ? '' : w === 'today' ? ', earlier today' : w === 'yesterday' ? ', yesterday' : ', on ' + w; };

  let stopEnd = null, leaveRead = null;

  BL.views.module = {
    leave() { if (leaveRead) { leaveRead(); leaveRead = null; } if (stopEnd) { stopEnd(); stopEnd = null; } },
    enter(root, arg) {
      if (leaveRead) { leaveRead(); leaveRead = null; }
      const all = allModules();
      let m = all.find(x => String(x.id) === arg);
      for (let i = 0; m && m.supersededBy && i < 4; i++) { const s = all.find(x => String(x.id) === String(m.supersededBy)); if (!s) break; m = s; }
      if (!m) { const w = h('div', { class: 'wrap stack' }); root.appendChild(w); moduleNotFound(w, arg); return; }
      BL.touchModule(m.id, 'opened');
      const st = ss(), role = chosen(), other = !!role && role !== 'romp', mr = rolesOf(m);
      let vis = visible(); if (vis.indexOf(m) < 0) vis = visible(true);          // a module opened by link from another pathway
      const group = byArea(vis, st.pathway).find(g => g.mods.indexOf(m) >= 0), mods = group ? group.mods : [m], idx = mods.indexOf(m), plan = planOf(m);
      const p = BL.moduleProgress(m), fl = flags(m);
      const lesson = arr(m.lesson).map(s => (Array.isArray(s) ? [str(s[0]), str(s[1])] : ['', str(s)]));
      const touchLab = () => BL.touchModule(m.id, 'lab');

      // the head: the area and the place in it, the title, a one-sentence lead, and what the lesson holds (the time at 200 words a minute)
      const secWords = lesson.map(x => stripTags(x[1]).split(/\s+/).filter(Boolean).length), words = secWords.reduce((a, x) => a + x, 0), readMin = words ? Math.max(1, Math.round(words / 200)) : 0;
      const lead1 = (/^[\s\S]*?[.!?](?=\s+[A-Z]|\s*$)/.exec(str(m.blurb)) || [str(m.blurb)])[0];
      const rd = BL.ui.reading({ id: 'mod', eyebrow: areaName(m.area || 'other') + ' · Lesson ' + (idx + 1) + ' of ' + mods.length, title: str(m.title) || str(m.id), lead: lead1, toc: true });
      const ttl = rd.root.querySelector('.rd-title'); if (ttl) ttl.id = 'mod-title';
      const L = linksOf(m), labs = L.labs, tuts = tutorialsFor(m), place = placeIn(lesson);
      labs.forEach((l, i) => { l.p = place(l.name); l.n = i; });
      // the cards: the labs that go with most of the lesson, a little ahead if they open at a set-up; two cards, each of another lab. The rest are in the list.
      // The bench has a scene for nearly every lesson, so another lab that fits as well goes before it;
      // the labs of the early sections go before those of the late ones; and a lab named like the lesson (Reference dosimetry) goes first.
      const own = new Set(stems(m.title)), fit = l => (stems(l.title).some(w => own.has(w)) ? 3 : 0) + (l.sec === 'bench' ? 0.5 : 1) * (l.p.all + (l.deep ? 0.5 : 0)) / (1 + 0.1 * Math.max(0, l.p.i)), cards = [];
      for (const l of labs.slice().sort((a, b) => fit(b) - fit(a) || a.n - b.n)) if (cards.length < 2 && !cards.some(c => c.sec === l.sec)) cards.push(l);
      const part = (ic, text) => h('span', null, ic.nodeType ? ic : icon(ic), h('span', { text: text }));
      const listIcon = () => { const s = icon('menu'), d = s.querySelector('path'); if (d) d.setAttribute('d', 'M9 7h11M9 12h11M9 17h11M4.6 7h.01M4.6 12h.01M4.6 17h.01'); return s; };      // the kit has no list icon: its menu icon, with points before the lines
      rd.meta.append(...[readMin ? part('clock', 'About ' + readMin + NB + (readMin === 1 ? 'minute' : 'minutes')) : null, lesson.length ? part(listIcon(), lesson.length + NB + (lesson.length === 1 ? 'section' : 'sections')) : null,
        p.total ? part('help', p.total + NB + (p.total === 1 ? 'question' : 'questions')) : null].filter(Boolean));
      rd.meta.hidden = false;
      root.appendChild(rd.root);

      // where the trainee stopped last time. Back and a reload show the card only if the page had it when it was left.
      const stored = readAtOf(m), rec = (() => { try { const R = BL.store.get('readAt', null); return isObj(R) ? R[m.id] : null; } catch (e) { return null; } })(), was = cardWas(String(m.id)), kind = BL.navKind ? BL.navKind() : 'push';
      let stop = stored && stored.i > 0 ? { i: stored.i, title: stored.title, t: isObj(rec) ? +rec.t || 0 : 0 } : null;
      if (kind !== 'push' && was !== undefined) stop = isObj(was) && was.i > 0 && was.i < lesson.length ? was : null;
      cardKeep(String(m.id), stop);

      // the text: each section an h2 with, under it, the lab and the tutorial that go with it, where one does
      rd.body.id = 'mod-lesson'; rd.body.classList.add('syl-lesson');
      const bySec = lesson.map(() => ({ labs: [], tuts: [] }));
      labs.forEach(l => { if (l.p.i >= 0) bySec[l.p.i].labs.push(l); });
      tuts.forEach((t, k) => { const q = place(str(t.title)); if (q.i >= 0) bySec[q.i].tuts.push({ t: t, v: q.v, n: k }); });
      const els = lesson.map((s, i) => {
        const B = bySec[i], see = [];
        B.labs.sort((a, b) => (b.sec === 'bench' ? 0.5 : 1) * b.p.v - (a.sec === 'bench' ? 0.5 : 1) * a.p.v || a.n - b.n).slice(0, 1).forEach(l => see.push(h('a', { class: 'syl-see', href: l.href, on: { click: touchLab } }, icon('flask'), h('span', null, h('span', { class: 'sr', text: 'Try it: ' }), l.deep ? l.title + ': ' + l.sub : l.label.replace(/^Experiment: /, '')))));
        B.tuts.sort((a, b) => b.v - a.v || a.n - b.n).slice(0, 1).forEach(x => see.push(h('a', { class: 'syl-see', href: '#tutorial-' + x.t.id }, icon('book'), h('span', { text: 'Tutorial: ' + (str(x.t.title) || x.t.id) }))));
        const el = h('section', { class: 'syl-sec', id: SKEY + i }, s[0] ? h('h2', { text: s[0] }) : null, see.length ? h('div', { class: 'syl-sees' }, see) : null, h('div', { class: 'prose', html: splitLongHtml(s[1]) }));
        try { let k = 0; for (const t of el.querySelectorAll('table')) { k++; const cap = t.querySelector('caption'), w = h('div', { class: 'scroll-x', tabindex: '0', role: 'group', 'aria-label': cap && cap.textContent.trim() ? cap.textContent.trim() : 'Table' + (k > 1 ? ' ' + k : '') + (s[0] ? ': ' + s[0] : '') }); t.parentNode.insertBefore(w, t); w.appendChild(t); } } catch (e) { /* not fatal */ }
        rd.body.appendChild(el); return el;
      });
      if (!lesson.length) rd.body.appendChild(h('p', { class: 'muted', text: 'This module has no lesson text yet.' }));
      if (arr(m.facts).length) rd.body.appendChild(BL.ui.callout('note', h('ul', { class: 'prose', id: 'mod-facts' }, arr(m.facts).map(f => h('li', { html: str(f) }))), { title: 'Worth remembering', id: 'mod-facts-callout' }));
      const endMark = h('div', { id: 'mod-end', 'aria-hidden': 'true', style: 'height:1px' }); rd.body.appendChild(endMark);

      // readAt (module id -> { id, i, title, t }): the heading being read, kept once it has been the current one for a moment, and when
      // the page is left. The first section is never written (a look at the top does not lose the place); the end of the lesson clears it.
      // While the end stands in the window nothing is stored; a reader who goes back up from there is reading again, and the place is
      // kept again.
      let ended = false, reached = 0, wasRead = false;
      const upAgain = () => { try { const b = endMark.getBoundingClientRect(); return b.width > 0 && b.top > (window.innerHeight || 0); } catch (e) { return false; } };
      const keepAt = i => { if (ended && upAgain()) { ended = false; watch(); } if (i > 0 && !ended) { reached = i; readAtSet(i); } };
      const readAtSet = i => {
        try {
          if (i > 0 && !(BL.store.get('modules', null) || {})[m.id]) BL.touchModule(m.id, 'opened');      // another window's save took it out: Home offers the place of an opened lesson only
          const R0 = BL.store.get('readAt', null), R = Object.assign({}, isObj(R0) ? R0 : {});
          if (i > 0) R[m.id] = { id: SKEY + i, i: i, title: stripTags(lesson[i][0]), t: Date.now() }; else if (R[m.id] === undefined) return; else delete R[m.id];
          BL.store.set('readAt', R);
        } catch (e) { /* the place is a convenience */ }
      };
      const terms = h('section', { class: 'rd-block', id: 'mod-terms' }); let termsBox = null;
      const termsOpen = c => { if (termsBox) termsBox.open = !!c && c !== '1'; };
      const fr = readingFrame(rd, {
        sections: lesson.map((s, i) => ({ el: els[i], title: stripTags(s[0]) || 'Section ' + (i + 1), words: secWords[i] })), spineTitle: 'In this lesson', mark: stop ? { i: stop.i, text: 'You stopped here' } : null,
        onAt: keepAt, onCols: termsOpen,
        onSection: i => { let some = false; terms.querySelectorAll('[data-sec]').forEach(d => { const on = d.getAttribute('data-sec') === String(i); d.classList.toggle('is-now', on); some = some || on; }); terms.classList.toggle('is-none', !some); },
      });
      leaveRead = () => { const i = fr.at(); fr.off(); if (i !== reached) keepAt(i); };
      if (BL.figures) BL.figures.put(m.id, els.map((el, i) => ({ el: el, title: lesson[i][0] })), { onLab: touchLab });       // the figures of the lesson (src/mods/figures.js)
      // with the blocks after the text (a narrow page), the first lab stands here too, one row with its lit window: after the Contents bar, so Contents stays one Tab from the h1
      if (cards.length) fr.main.insertBefore(h('div', { class: 'rd-try rd-try-line' }, BL.litWindow ? BL.litWindow(cards[0].sec, { size: 56 }) : icon('flask'),
        h('span', { class: 'rd-try-x' }, h('a', { class: 'rd-try-t', href: cards[0].href, text: 'Try it: ' + cards[0].title, on: { click: touchLab } }), cards[0].sub ? h('span', { class: 'rd-try-s', text: cards[0].sub }) : null)), rd.body);
      if (stop) fr.main.insertBefore(h('div', { class: 'rd-stop', id: 'mod-stopped' }, h('p', null, 'You stopped at ', h('b', { text: stop.title }), stoppedWhen(stop.t) + '.'),
        h('button', { type: 'button', class: 'btn primary', id: 'mod-stopped-go', on: { click: () => fr.go(stop.i) } }, h('span', { class: 'btn-label', text: 'Carry on from there' }), icon('next'))), rd.body);

      // beside the text, in this order: the lab to try, the terms of the section, the questions, and every other link of the lesson
      const block = (id, title) => h('section', { class: 'rd-block', id: id, 'aria-labelledby': id + '-t' }, h('h2', { id: id + '-t', text: title }));
      const act = (href, title, sub, id, onclick, ic) => h('li', null, h('a', { class: 'mod-link', href: '#' + href, id: id || null, on: onclick ? { click: onclick } : {} }, icon(ic || 'arrow-right', 16), h('span', null, h('b', { text: title }), sub ? h('span', { class: 'small', text: ' ' + sub }) : null)));
      const grp = (id, label, items) => h('details', { class: 'mod-grp', id: id }, h('summary', { text: label }), h('ul', { class: 'mod-links' }, items));
      const tryBlock = block('mod-try', 'Try it'), more = block('mod-links', 'More on this lesson');
      cards.forEach((l, i) => {
        const pic = i ? (BL.litWindow ? BL.litWindow(l.sec, { size: 56 }) : null) : h('span', { class: 'rd-plate', 'aria-hidden': 'true' }, BL.glyph ? BL.glyph(l.sec, { size: 96 }) : null);
        tryBlock.appendChild(h('div', { class: 'rd-try' + (i ? '' : ' is-lit') }, pic,
          h('span', { class: 'rd-try-x' }, h('a', { class: 'rd-try-t', href: l.href, text: l.title, on: { click: touchLab } }), l.sub ? h('span', { class: 'rd-try-s', text: l.sub }) : null, i ? null : h('span', { class: 'rd-try-go', 'aria-hidden': 'true' }, 'Open the lab', icon('next')))));
      });
      // a lesson with no lab of its own: its first tutorials take the place of the cards
      if (!cards.length) tuts.slice(0, 2).forEach(t => tryBlock.appendChild(h('div', { class: 'rd-try' }, BL.litWindow ? BL.litWindow('tutorials', { size: 56 }) : null,
        h('span', { class: 'rd-try-x' }, h('a', { class: 'rd-try-t', href: '#tutorial-' + t.id, text: str(t.title) || t.id }), h('span', { class: 'rd-try-s', text: 'Tutorial' + (t.minutes ? ', ' + t.minutes + NB + 'minutes' : '') })))));
      if (tryBlock.querySelector('.rd-try')) rd.aside.appendChild(tryBlock);
      const done = tuts.filter(t => tutorialDone(t.id, fl)).length;
      if (labs.length > cards.length) more.appendChild(grp('mod-sims', 'All ' + labs.length + ' labs and experiments', labs.map(l => act(l.href.slice(1), l.label, '', null, touchLab, 'flask'))));
      if (tuts.length) more.appendChild(grp('mod-tutorials', plural(tuts.length, 'guided tutorial') + (done ? ', ' + done + ' done' : ''), tuts.map(t => act('tutorial-' + t.id, str(t.title) || t.id, [t.minutes ? t.minutes + NB + 'minutes' : '', tutorialDone(t.id, fl) ? 'done' : ''].filter(Boolean).join(' · '), 'mod-tut-' + t.id, null, 'book'))));
      const asg = [];
      for (const a of arr(m.assign)) { const A = arr(BL.ASSIGNMENTS).find(x => x && x.id === a); if (A) asg.push(act('assignment-' + a, A.title || a, A.time, null, null, 'target')); }
      if (asg.length) more.appendChild(grp('mod-assign', plural(asg.length, 'assignment'), asg));
      if (L.look.length) more.appendChild(grp('mod-look', 'Look it up', L.look.map(l => act(l.href.slice(1), l.label))));
      const qn = topicsOf(m).map(t => { const c = qCounts(t); return { t: t, n: c.mc.length + c.sa.length + c.wp.length }; }).filter(x => x.n && /^[a-z0-9-]+$/.test(x.t));
      const topicName = t => { const z = (BL.TOPICS || []).find(x => x && x[0] === t); return z ? z[1] : t; };
      const ask = block('mod-questions', 'Check yourself');
      ask.appendChild(h('div', { class: 'rd-check' }, h('p', { text: p.total ? plural(p.total, 'question') + ' on this lesson, ' + (p.tried ? p.tried + ' answered.' : 'none answered yet.') : 'No questions are in the bank for this topic yet.' }),
          qn.map(x => h('a', { class: 'btn', href: '#questions-' + x.t, 'data-topic': x.t, text: (x.n < 10 ? 'Practise the questions' : 'Ten questions on this') + (qn.length > 1 ? ': ' + topicName(x.t) : '') }))));
      const T = [], had = new Set();
      lesson.forEach((s, i) => { let k = 0; for (const t of termsOf(s[1])) { const key = t.t.toLowerCase(); if (had.has(key)) continue; k++; had.add(key); T.push(h('div', { 'data-sec': String(i), class: k > 2 ? 'is-extra' : null }, h('dt', { html: t.html }), h('dd', { html: t.s }))); } });
      // the terms: beside the text those of the section being read, two at most; after it (a narrow page) a list of all, closed
      if (T.length) {
        terms.setAttribute('aria-label', 'Terms');
        terms.appendChild(h('h2', { id: 'mod-terms-t', text: 'Terms in this section' }));
        termsBox = h('details', { class: 'mod-grp', id: 'mod-terms-all' }, h('summary', { text: 'Terms in this lesson (' + T.length + ')' }), h('dl', { class: 'rd-terms' }, T));
        terms.appendChild(termsBox); termsOpen(rd.root.getAttribute('data-cols')); rd.aside.appendChild(terms);
      }
      rd.aside.appendChild(ask);
      if (more.querySelector('details')) rd.aside.appendChild(more);

      const dash = h('div', { class: 'pg' });
      const after = h('div', { class: 'mod-after' });
      rd.aside.parentNode.appendChild(after);        // last in the page: on a narrow one the labs and the questions come before the next lesson

      // progress, where it sits, outcomes
      const loIds = arr(m.lo).length ? arr(m.lo) : arr(plan && plan.lo), txt = loMap();
      const loItems = ids => ids.map(id => h('li', null, h('b', { text: str(id) }), h('span', { text: txt[id] ? txt[id] : '' })));
      const fold = (ids, label, id) => {
        if (!ids.length) return null;
        const ul = h('ul', { class: 'syl-lo', id: id }, loItems(ids.slice(0, 6)));
        let more = null;
        if (ids.length > 6) more = BL.ui.button({ label: 'Show all ' + ids.length, kind: 'quiet', size: 'small', onClick: () => { BL.clear(ul); loItems(ids).forEach(x => ul.appendChild(x)); more.remove(); } });
        return h('div', null, h('div', { class: 'legend', text: label }), ul, more);
      };
      const tick = (on, text) => h('div', null, h('span', { class: 'syl-tick' + (on ? ' on' : '') }, on ? icon('check', 16) : h('span', { text: '·' })), h('span', { text: text }));
      const makeProg = p => BL.ui.panel('Your progress', h('div', { class: 'stack', style: 'gap:12px' }, pgMeter('This module', p.value, pctText(p), 'mod-progress'),
        h('div', { class: 'syl-ticks', id: 'mod-ticks' }, tick(p.read, p.read ? 'Lesson read to the end' : p.opened ? 'Lesson opened, not yet read to the end' : 'Lesson not opened'), tick(!!fl.lab || (arr(m.scenes).length + arr(m.links).length === 0 && arr(m.assign).length === 0), 'Experiments opened'), tick(p.total ? p.secure >= Math.min(p.total, 20) : false, p.total ? 'Questions attempted: ' + p.tried + ' of ' + p.total + '; secure: ' + p.secure + ' of ' + p.total : 'No questions yet'),
          p.tutorials ? tick(p.tutorialsDone >= p.tutorials, 'Tutorials finished: ' + p.tutorialsDone + ' of ' + p.tutorials) : null, p.practical && p.practical.questions ? tick(p.practical.secure >= p.practical.questions, 'Practical questions secure: ' + (Math.round(p.practical.secure * 2) / 2) + ' of ' + p.practical.questions) : null), h('p', { class: 'small dim', id: 'mod-progress-rule', text: PROGRESS_RULE })), { id: 'mod-progress-panel' });
      const sits = BL.ui.panel('Where this sits', h('div', { class: 'stack', style: 'gap:10px' },
        other || (role && mr && !serves(m)) ? BL.ui.callout('note', h('p', { class: 'small', id: 'mod-roles', text: (mr ? 'This module serves ' + mr.map(roleShort).join(', ') + '.' : 'This module serves every pathway.') + (other ? (curriculaFor(role).some(k => arr(BL.CURRICULA[k].areas).length) ? ' Open the curriculum map for where your framework places it. ' : ' The dedicated ' + PATHWAYS[role].name + ' syllabus is being written, so no framework placement is given for your pathway yet. ') + (m.roleNote && m.roleNote[role] ? m.roleNote[role] : '') + ' The placements below are those of radiation oncology.' : ' It is outside your chosen pathway.') })) : null,
        h('div', null, h('div', { class: 'small', style: 'font-weight:600', text: 'ACPSEM TEAP' }), h('p', { class: 'small muted', id: 'mod-teap', text: str(m.teap) || 'Not placed in the TEAP framework by this module.' })),
        h('div', null, h('div', { class: 'small', style: 'font-weight:600', text: 'ABR and AAPM' }), h('p', { class: 'small muted', id: 'mod-abr', text: str(m.abr) || 'Not placed in the ABR or AAPM lists by this module.' })),
        h('p', { class: 'small dim' }, 'From the documents on the ', h('a', { href: '#data', text: 'Data' }), ' page. Check the current versions before relying on this.')), { id: 'mod-sits' });
      // the outcomes stay in view, as a short open list in the Next block (not folded)
      const outs = h('div', { class: 'mod-outcomes stack', id: 'mod-outcomes', style: 'gap:10px' }, h('div', { class: 'legend', text: 'Learning outcomes covered' }), fold(loIds, 'ACPSEM TEAP', 'mod-lo-teap') || h('p', { class: 'small muted', text: 'No TEAP outcome ids are listed for this module.' }),
        fold(arr(plan && plan.abr), 'ABR content guide items', 'mod-lo-abr'), fold(arr(plan && plan.aapm), 'AAPM report items', 'mod-lo-aapm'));
      let prog = makeProg(p);
      dash.appendChild(h('div', { class: 'ui-dash' }, prog, sits));
      // reading counts at the end of the lesson, not at its start; the end is watched for again after the reader has gone back up
      function watch() {
        if (stopEnd) stopEnd();
        stopEnd = watchEnd(endMark, () => {
          ended = true; reached = 0; readAtSet(0);
          if (wasRead) return; wasRead = true;
          BL.touchModule(m.id, 'read');
          try { const fresh = makeProg(BL.moduleProgress(m)); if (prog.parentNode) { prog.parentNode.insertBefore(fresh, prog); prog.parentNode.removeChild(prog); prog = fresh; } } catch (e) { /* the figures are right on the next visit */ }
        });
      }
      watch();

      // after the text: the lessons before and after, what this one covers, and what to read
      const foot = (m2, id, cls, k) => h('a', { class: cls, id: id, href: '#module-' + m2.id }, h('span', { class: 'eyebrow', text: k }), h('span', { class: 't', text: str(m2.title) || m2.id }));
      if (mods.length > 1) after.appendChild(h('nav', { class: 'rd-foot', 'aria-label': 'Lessons before and after' }, idx > 0 ? foot(mods[idx - 1], 'mod-prev', 'is-prev', 'Previous lesson') : null, idx >= 0 && idx < mods.length - 1 ? foot(mods[idx + 1], 'mod-next', 'is-next', 'Next lesson') : null));
      after.appendChild(h('section', { class: 'mod-nextblock', id: 'mod-practise', 'aria-labelledby': 'mod-nextblock-title' }, h('h2', { id: 'mod-nextblock-title', text: 'What this lesson covers' }), outs,
        h('details', { class: 'mod-read', id: 'mod-read' }, h('summary', { text: 'Reading list' }), refList(m))));
      after.appendChild(h('details', { class: 'mod-more', id: 'mod-more' }, h('summary', { text: 'Your progress and where this sits' }), dash));
      fr.refresh();
    },
  };
})();
