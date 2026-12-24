/* Beamline Lab data page: the coefficients and stopping powers the engine uses, as charts and a look-up; a formula
 * sheet; what the engine does and does not model; and the documents the syllabus was mapped to. */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt, B = BL.B;
  const MATS = ['water', 'air', 'lung', 'bone', 'pmma', 'graphite', 'concrete', 'aluminium', 'iron', 'copper', 'tungsten', 'lead'];
  const FORMULAE = [
    ['Photons', ['I = I<sub>0</sub> e<sup>−μx</sup>; HVL = ln 2 ÷ μ; TVL = ln 10 ÷ μ = 3.32 HVL; mean free path = 1/μ', 'Compton: hν′ = hν ÷ [1 + (hν/0.511)(1 − cos θ)]; T<sub>max</sub> = hν × 2α ÷ (1 + 2α), α = hν/0.511', 'Pair production threshold 1.022 MeV; triplet 2.044 MeV', 'Per gram: photoelectric ∝ Z³/E³; Compton ∝ Z/A (electron density); pair ∝ Z']],
    ['Charged particles', ['S<sub>rad</sub>/S<sub>col</sub> ≈ ZE/800 (E in MeV)', 'Electrons in water: about 2 MeV/cm; R<sub>p</sub> ≈ E/2, R<sub>80</sub> ≈ E/3, R<sub>90</sub> ≈ E/4 (cm)', 'Ē<sub>0</sub> = 2.33 R<sub>50</sub>; Ē<sub>z</sub> = Ē<sub>0</sub>(1 − z/R<sub>p</sub>); E<sub>p,0</sub> = 0.22 + 1.98 R<sub>p</sub> + 0.0025 R<sub>p</sub>²', 'Protons in water: R ≈ 0.0022 E<sup>1.77</sup> cm', 'In a magnetic field: r [cm] = p [MeV/c] ÷ (2.998 B [T]); pc = √(T² + 2Tmc²)']],
    ['Quantities', ['K = Ψ μ<sub>tr</sub>/ρ; K<sub>col</sub> = Ψ μ<sub>en</sub>/ρ = K(1 − g)', 'Under equilibrium D = K<sub>col</sub>; beyond the depth of maximum D = β K<sub>col</sub>', 'D<sub>air</sub> = (Q/m)(W/e), W/e = 33.97 J/C', 'Bragg-Gray: D<sub>med</sub> = D<sub>gas</sub> × (S/ρ)<sub>med,gas</sub>', '1 MeV/g = 1.602 × 10<sup>−10</sup> Gy']],
    ['Reference dosimetry', ['D<sub>w</sub> = M k<sub>Q</sub> N<sub>D,w</sub>; M = M<sub>raw</sub> P<sub>TP</sub> P<sub>ion</sub> P<sub>pol</sub> P<sub>elec</sub>', 'TG-51: P<sub>TP</sub> = [(273.2 + T)/295.2][101.33/P]. TRS-398: k<sub>TP</sub> = [(273.2 + T)/293.2][101.3/P]', 'P<sub>pol</sub> = |(M<sup>+</sup> − M<sup>−</sup>)/(2M)|', 'Pulsed: P<sub>ion</sub> = (1 − V<sub>H</sub>/V<sub>L</sub>) ÷ (M<sub>H</sub>/M<sub>L</sub> − V<sub>H</sub>/V<sub>L</sub>). Continuous: the voltage ratios squared', 'TG-51 foil at 50 cm: %dd(10)<sub>x</sub> = [0.8905 + 0.00150 %dd(10)<sub>Pb</sub>] %dd(10)<sub>Pb</sub>, for 73% and above', 'TPR<sub>20,10</sub> = 1.2661 PDD<sub>20,10</sub> − 0.0595', 'Electrons: R<sub>50</sub> = 1.029 I<sub>50</sub> − 0.06 cm (2 to 10 cm); d<sub>ref</sub> = 0.6 R<sub>50</sub> − 0.1 cm; k′<sub>R50</sub>(cyl) = 0.9905 + 0.0710 e<sup>−R50/3.67</sup>']],
    ['Beams', ['Inverse square: D<sub>2</sub> = D<sub>1</sub>(d<sub>1</sub>/d<sub>2</sub>)²', 'Mayneord: F = [(f<sub>2</sub> + d<sub>m</sub>)/(f<sub>1</sub> + d<sub>m</sub>)]² [(f<sub>1</sub> + d)/(f<sub>2</sub> + d)]²', 'Equivalent square side = 4A/P = 2ab/(a + b)', 'Geometric penumbra = s (SSD + d − SCD)/SCD', 'MU = D ÷ (output × S<sub>c,p</sub> × PDD/100) at fixed SSD; MU = D ÷ (output × S<sub>c,p</sub> × TMR) at the isocentre']],
    ['Shielding and Monte Carlo', ['Primary: B = P d²/(W U T); leakage: B<sub>L</sub> = P d²/(10<sup>−3</sup> W T); n = −log<sub>10</sub>B; thickness = TVL<sub>1</sub> + (n − 1) TVL<sub>e</sub>', 'Concrete (NCRP 151), TVL<sub>1</sub>/TVL<sub>e</sub>: 37/33 cm at 6 MV, 41/37 at 10 MV, 44/41 at 15 MV, 45/43 at 18 MV', 'Uncertainty ∝ 1/√N; efficiency = 1/(s²T); path to next interaction s = −ln(ξ)/μ']],
  ];
  const MODEL = [['Geometry', 'A two-dimensional slice, uniform into the screen, on a grid of square cells. Directions are three-dimensional. A “field” is therefore a strip; a strip of width w scatters roughly like a square of side 2w.'],
    ['Point sources', 'For a point source the slice is weighted so that intensity falls as the inverse square of distance, as it would in three dimensions.'],
    ['Photons', 'Total attenuation from the NIST tables, read exactly at every absorption edge (the K edges of lead and tungsten are at 88.0 and 69.5 keV). Compton scattering from the Klein-Nishina formula for free electrons. Pair production as the remainder above 1.022 MeV. Coherent (Rayleigh) scattering is taken from the NIST XCOM element tables and sampled as a change of direction with no energy transfer. Its angles are an approximation: atomic form factors are not carried, so each element uses the Thomson distribution inside a forward cone sized to reproduce the XCOM cross-section. Everything else is treated as photoelectric absorption. Fluorescence is not followed: the K X-ray that a real atom sends out after photoabsorption stays where the photon was absorbed, so in heavy elements such as lead the local absorption is overstated near the K edge and above. The size of that effect has not been remeasured since coherent scattering was added. The kilovoltage page substitutes water tables without coherent scattering during its own runs; the free bench and the other scenes use the tables as they are.'],
    ['Electrons and positrons', 'Collision losses from the Bethe formula with the density effect (ICRU 37 form, mean excitation energy of water 75 eV): the stopping powers are calculated, not read from tables. Collisions giving more than 30 keV are followed one by one as delta rays (Møller, Bhabha); the rest is a continuous loss at the restricted stopping power. Bremsstrahlung from the screened Bethe-Heitler cross-section, but every bremsstrahlung photon, and the electron and positron of every pair, leaves on one fixed cone of half-angle m/(E + m) radians around the parent direction (m the electron rest energy, E the kinetic energy) with a random azimuth, instead of being sampled from the real angular distribution. Multiple scattering is a Gaussian (Highland) with a path-length correction and no single-scattering tail, so electron backscatter may be low: for 1 MeV electrons at normal incidence on a thick slab, 60 000 histories each, the engine gives 0.009 backscattered electrons per incident electron on graphite, 0.062 on aluminium, 0.181 on copper and 0.37 on lead (counting uncertainty 0.001 to 0.002). These have not been compared with a published table, because none has been read for this program, so the size and even the direction of any difference is not established. No straggling below 30 keV. Positrons annihilate at rest only. A particle that has turned through more than 60 radians in a magnetic field is stopped and its energy is booked as trapped, which matters for air gaps at 1.5 T.'],
    ['Protons', 'Bethe stopping power without shell corrections, Gaussian range straggling, Gaussian multiple scattering, and a simple nuclear model: a fixed interaction length per element, one secondary proton followed, the rest booked as neutrons and gammas that are not transported. No neutron dose.'],
    ['Magnetic fields', 'Charged particles turn about the field between steps; in air and vacuum this is exact, in matter the step is short. Fields are uniform within a cell and point into or out of the screen.'],
    ['Spectra', 'The megavoltage beams are computed with this engine from a generic target and filter, with the electron energy chosen so that the depth dose matches a typical beam of each nominal energy. No manufacturer’s data is used anywhere.']];
  // Each row: the test, then the residual with its uncertainty (one standard deviation) and what the check can and cannot tell.
  // Residuals were measured on 7 December 2026 with the engine as shipped. Published values that were typed from memory
  // are labelled "recalled" and are listed in research_notes/Radiotherapy physics trainer curricula/wave1_sources.md.
  const CHECKS = [
    ['Attenuation and energy-absorption tables against the NIST pages', 'Identical (compared by hash, 10 keV to 20 MeV, 1 December 2026). Transport reads them exactly, including at every absorption edge.'],
    ['Narrow line just below and just above the K edge of lead (88.0 keV) and of tungsten (69.5 keV): unscattered share against exp(−μx) with μ from the table', 'Within 0.5% on each side of both edges; counting uncertainty 0.1 to 0.2%. The jump in μ is 4.0 times for lead and 4.4 times for tungsten.'],
    ['Collision kerma against fluence × NIST μ<sub>en</sub>/ρ, water', 'Ratio of engine to table: +1.4 ± 0.1% at 1.26 MeV, +1.3 ± 0.3% at 5.95 MeV, +1.0 ± 0.3% at 14.7 MeV (five runs of 300 000 histories each, mean and standard error). All three are high; the cause has not been found. The test accepts 2.5%.'],
    ['Electron R<sub>50</sub> in water, compared with values recalled from EGS4 (Rogers and Bielajew 1986, Table III)', 'Engine deeper than the recalled values by +1.8, +1.4, +0.8 and +1.0% at 5, 10, 15 and 20 MeV (± 0.1 to 0.2%, five runs of 30 000 histories). All four are positive. The test accepts 2%, and single runs at 5 MeV have reached 2.1%.'],
    ['Proton range in water, compared with values recalled from NIST PSTAR', 'Engine shorter by 1.3% at 10 MeV, 0.2% at 50 MeV, 0.1% at 100 MeV and 0.0% at 150, 200 and 250 MeV. The range is calculated, so there is no counting uncertainty; the test accepts 1.5%.'],
    ['Fano test, 2 mm gap, 0.3 to 3 MeV', 'Dose in gas ÷ dose in wall, minus 1: −0.5% at 0.3 MeV, −0.6% at 1 MeV (0.0% with 1 mm cells), +0.6% at 3 MeV, +0.3% at 1 MeV with electrons followed to 10 keV. Each ± 0.5 to 0.6%, so each is consistent with zero; the check cannot resolve a bias below about 1%. Research codes reach 0.1%.'],
    ['Fano test, 1 MeV, 6 mm gap', '−1.9 ± 0.45% (ratio 0.981): about four standard deviations, so a real bias, with the gas reading low. The test accepts 2.5%, so it passes; this page does not call that agreement.'],
    ['Air cavity in water, cobalt-60', 'Dose ratio, water to air: 1.115 ± 0.017, against 1.130 for the engine’s own restricted stopping-power ratio: −1.3 ± 1.5%. The check cannot tell a 1.5% difference from none, so it does not confirm sub-percent agreement with the Spencer-Attix value for cobalt-60 (about 1.133, recalled and not read). The test gate is 2%.'],
    ['Cobalt-60 depth dose, 5 cm strip, SSD 100 cm, compared with a value recalled from the IAEA handbook', '59.4% at 10 cm against 59% recalled for a 10 × 10 cm² field: +0.4 percentage points. Its uncertainty has not been evaluated.'],
    ['Generic 6 MV beam, compared with typical values (not a published table)', '66.3% at 10 cm against about 67%: −0.7 percentage points; TPR<sub>20,10</sub> 0.669 against about 0.67. Uncertainty not evaluated.'],
    ['Steel tenth-value layers, 6 MV, broad beam, compared with a value recalled from NCRP 151', '9.9 and 9.7 cm against 10 cm: −1% and −3%. Uncertainty not evaluated.'],
    ['Orbit radius and 90° bend in a magnetic field, in vacuum', 'Diameters within 0.2% of r = p/(qB); a 150 MeV proton’s sag over 20 cm agrees to four figures; all electrons turned through 90° reach the collector. Not tested in matter.'],
    ['Energy balance', 'Every MeV accounted for in every test, to a part in 10<sup>9</sup>.']];
  const SOURCES = [['ACPSEM ROMP TEAP Curriculum Framework, version 2.0 (effective 1 July 2025) and Handbook, version 2.0', 'https://www.acpsem.org.au/Our-Professions/Certification-and-Training-Programs/ROMP'],
    ['ABR Initial Certification in Medical Physics, Part 1 Content Guide (updated 29 June 2026)', 'https://www.theabr.org/mp-part-1-exam-content-guide'],
    ['ABR Therapeutic Medical Physics Part 2 Content Guide (2 July 2026) and oral exam content', 'https://www.theabr.org/get-certified/medical-physics/'],
    ['AAPM Report 365, academic program recommendations for graduate degrees in medical physics (2022)', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC9588271/'],
    ['AAPM TG-249.B, essentials and guidelines for clinical medical physics residency training programs (2025)', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC12148754/'],
    ['NIST X-ray mass attenuation coefficients', 'https://physics.nist.gov/PhysRefData/XrayMassCoef/tab4.html'],
    ['IAEA, Radiation Oncology Physics: A Handbook for Teachers and Students (Podgorsak, 2005)', 'https://www.iaea.org/publications/7086/radiation-oncology-physics']];

  // The look of the reference pages (study plan, data, about, search; look book 09 and 14), on BL.ui.page: .pp is the class a page
  // gives BL.ui.panel for a paper panel (title row, hairline, content), .pp-strip holds one row of read-outs (BL.ui.tiles) with the
  // first one leading, .pp-two two panels side by side, .pp-col one of two columns of panels, .pp-fit a panel as wide as its text,
  // .pp-notes quiet notes at the foot, .pp-prose text at reading width, .pp-zero a read-out whose value is nothing yet, .pp-word one
  // whose value is a word. The rules that name parts of the kit (header, body, .ui-tile...) all stand in this block; they go when the
  // kit has a paper panel and a strip of its own.
  BL.addStyle('pages', `
    .panel.pp { background: var(--surface); border: 0; border-radius: var(--r); box-shadow: var(--e0); }
    .panel.pp > header { flex-wrap: wrap; gap: var(--sp-2) var(--sp-3); min-height: var(--sp-7); padding: var(--sp-2) var(--sp-4); border-bottom: 1px solid var(--line); }
    .panel.pp > header > :first-child { flex: 1 1 auto; }
    .panel.pp > .body { padding: var(--sp-4); }
    .panel.pp.flush > .body { padding: 0; gap: 0; }
    .panel.pp.flush > .body > :is(p, .callout, .row, .ui-tiles) { margin: var(--sp-3) var(--sp-4); }
    .panel.pp > header h3 { margin: 0; }
    .pp-flow { display: flex; flex-direction: column; gap: var(--sp-4); min-width: 0; }
    .pp-strip { min-width: 0; overflow: hidden; background: var(--surface); border-radius: var(--r); box-shadow: var(--e0); }
    .pp-strip > .ui-tiles { grid-template-columns: repeat(auto-fit, minmax(min(100%, calc(136px * var(--ts))), 1fr)); margin-bottom: -1px; border-top: 0; }
    .pp-strip .ui-tile-label { color: var(--ink-2); font-size: var(--t-xs); }
    .pp-strip .ui-tile-num { font-size: var(--t-xl); }
    .pp-strip .ui-tile:first-child .ui-tile-num { font-size: var(--t-num); }
    .pp-strip .ui-tile:first-child:nth-last-child(odd) { grid-column: 1 / -1; }
    @media (min-width: 768px) { .pp-strip .ui-tile:first-child:nth-last-child(n) { grid-column: span 2; } }
    .pp-word .ui-tile-num { font-family: var(--font-b); }
    .pp-zero .ui-tile-num, .pp-zero .ui-tile-unit { color: var(--ink-3); }
    .pp-two { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 400px), 1fr)); gap: var(--sp-4); align-items: start; min-width: 0; }
    .pp-col { display: flex; flex-direction: column; gap: var(--sp-4); min-width: 0; }
    .pp-fit { width: fit-content; max-width: 100%; }
    .pp-notes { display: flex; flex-direction: column; gap: var(--sp-3); }
    .pp-notes > .callout { max-width: 80ch; }
    .pp-prose { max-width: 72ch; }
  `);
  BL.addStyle('datapg', `
    .dt-ctl { display: flex; flex-wrap: wrap; gap: var(--sp-3) var(--sp-4); align-items: flex-end; min-width: 0; }
    .dt-ctl > * { min-width: 0; max-width: 100%; }
    .dt-ctl .ui-field { min-width: min(100%, 10em); }
    .dt-look { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); gap: var(--sp-4); align-items: start; }
    .dt-look > .panel, .dt-cols > * { min-width: 0; }
    #data-values .scroll-x > .tbl { border: 0; border-radius: 0; }
    #data-values .scroll-x { border-radius: 0 0 var(--r) var(--r); }
    #data-values td, #data-values tbody th { font-family: var(--font-m); font-weight: var(--w-num); font-variant-numeric: tabular-nums; }
    #data-values tr.at > * { background: var(--here); }
    .dt-formulae { display: grid; gap: var(--sp-5) var(--sp-6); grid-template-columns: repeat(auto-fit, minmax(min(100%, 420px), 1fr)); align-items: start; }
    .dt-formulae section { min-width: 0; }
    .dt-formulae h3 { font-size: var(--t-m); margin: 0; padding-bottom: var(--sp-2); border-bottom: 1px solid var(--line); }
    .dt-formulae ul, .dt-src { list-style: none; padding: 0; margin: 0; }
    .dt-formulae li { padding: var(--sp-2) 0; border-top: 1px solid var(--line); font-size: var(--t-m); line-height: var(--lh-read); overflow-wrap: anywhere; }
    .dt-formulae li:first-child, .dt-src li:first-child { border-top: 0; }
    .dt-page sub, .dt-page sup { font-size: max(var(--t-xs), .8em); line-height: 0; }
    .dt-model { margin: 0; }
    .dt-model dt { font-weight: var(--w-head); color: var(--ink); font-size: var(--t-m); }
    .dt-model dd { margin: var(--sp-0) 0 var(--sp-3); color: var(--ink-2); font-size: var(--t-m); line-height: var(--lh); max-width: 72ch; }
    .dt-src li { padding: var(--sp-2) 0; border-top: 1px solid var(--line); font-size: var(--t-m); overflow-wrap: anywhere; }
    .dt-src a { display: inline-block; min-height: var(--sp-5); }
    .dt-cols { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: var(--sp-4); align-items: start; }
    .dt-side { display: flex; flex-direction: column; gap: var(--sp-4); min-width: 0; }
    .dt-checks .scroll-x > .tbl { border: 0; }
    @media (max-width: 1099.98px) { .dt-look, .dt-cols { grid-template-columns: minmax(0, 1fr); } }
  `);

  // The three look-ups. For each: the range of energies, what is read off at an energy (id, label, value, unit; the first leads), the
  // columns of the table beside the chart (ids of the read-offs) and its energies. Every value comes from the engine's own tables.
  const html = t => h('span', { html: t }), clampE = (e, a) => Math.max(a[0], Math.min(a[1], e));
  // n significant figures with the zeros at the end kept (7.30, 0.1370), so a column shows one precision; fmt.sig where a power of ten is needed
  const figs = (x, n) => { const s = Number(x).toPrecision(n); return !x || !isFinite(x) || s.indexOf('e') >= 0 ? fmt.sig(x, n) : s; };
  // a material's name inside a sentence: water, but PMMA
  const inText = m => (/^[A-Z][a-z]/.test(m.name) ? m.name.charAt(0).toLowerCase() + m.name.slice(1) : m.name);
  const LOOK = {
    photon: { name: 'Photon coefficients', range: [0.01, 20], title: m => 'Photon coefficients of ' + inText(m), cols: ['murho', 'muen', 'mfp', 'hvl'], at: [0.01, 0.02, 0.03, 0.05, 0.08, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20],
      read(m, e) {
        const mr = m.muRho(e), mu = mr * m.rho;
        return [['murho', html('μ/ρ'), figs(mr, 4), 'cm²/g'], ['mu', html('μ'), figs(mu, 4), 'cm⁻¹'], ['hvl', 'Half-value layer', figs(Math.LN2 / mu, 3), 'cm'], ['mfp', 'Mean free path', figs(1 / mu, 3), 'cm'],
          m.muEn ? ['muen', html('μ<sub>en</sub>/ρ'), figs(m.muEn(e), 4), 'cm²/g'] : null,
          ['compton', 'Compton share', fmt.fix(100 * m.pCx(e), 1), '%'], ['pair', 'Pair share', fmt.fix(100 * m.pPx(e), 1), '%']].filter(Boolean);
      } },
    electron: { name: 'Electron stopping power', range: [0.02, 25], title: m => 'Electron stopping power of ' + inText(m), cols: ['col', 'rad', 'csda', 'csdacm'], at: [0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 6, 10, 15, 20, 25],
      read(m, e) {
        const sc = B.tab(m.sColE, e), sr = B.tab(m.sRad, e), r = B.tab(m.range, e);
        return [['col', 'Collision', figs(sc, 4), 'MeV cm²/g'], ['rad', 'Radiative', figs(sr, 3), 'MeV cm²/g'], ['ratio', 'Radiative ÷ collision', figs(sr / sc, 3), ''], ['restricted', 'Restricted ÷ unrestricted', fmt.fix(B.tab(m.lColE, e) / sc, 3), ''],
          ['csda', 'CSDA range', figs(r * m.rho, 4), 'g/cm²'], ['csdacm', 'CSDA range in this material', figs(r, 3), 'cm'], ['x0', 'Radiation length', figs(m.x0, 4), 'g/cm²']];
      } },
    proton: { name: 'Proton stopping power', range: [2, 300], title: m => 'Proton stopping power of ' + inText(m), cols: ['sp', 'range', 'rangecm', 'rsp'], at: [2, 5, 10, 20, 50, 70, 100, 150, 200, 250, 300],
      read(m, e) {
        const w = B.MATS[BL.ID.water], sp = B.ptab(m.pS, e), r = B.ptab(m.pRange, e);
        return [['sp', 'Stopping power', figs(sp / m.rho, 4), 'MeV cm²/g'], ['range', 'Range', figs(r * m.rho, 4), 'g/cm²'], ['rangecm', 'Range in this material', figs(r, 3), 'cm'],
          ['rsp', 'Stopping power relative to water', fmt.fix(sp / B.ptab(w.pS, e), 3), ''], ['nuc', 'Nuclear interaction length', figs(m.lamNucG, 3), 'g/cm²']];
      } },
  };
  function chartOf(tab, m, E) {
    const Es = [], fill = (a, b, k) => { for (let e = a; e <= b; e *= k) Es.push(e); }, marks = [{ x: E, label: fmt.sig(E, 3) + ' MeV' }];
    if (tab === 'photon') {
      fill(0.01, 20.001, 1.08);
      const tot = e => m.muRho(e), c = e => m.pCx(e) * tot(e), p = e => m.pPx(e) * tot(e);          // exact, so the jumps at absorption edges show
      return { x: { label: 'photon energy, MeV', name: 'energy', unit: 'MeV', log: true, min: 0.01, max: 20 }, y: { label: 'cm²/g', unit: 'cm²/g', log: true, min: 1e-3 },
        series: [{ name: 'Total attenuation, μ/ρ', color: '--s1', width: 2.6, pts: Es.map(e => [e, tot(e)]) }, { name: 'Energy absorption, μen/ρ', color: '--s1', dash: [6, 4], pts: m.muEn ? Es.map(e => [e, m.muEn(e)]) : [] },
          { name: 'Compton', color: '--s2', pts: Es.map(e => [e, c(e)]) }, { name: 'Photoelectric and coherent', color: '--s3', pts: Es.map(e => [e, Math.max(0, tot(e) - c(e) - p(e))]) }, { name: 'Pair', color: '--s4', dash: [2, 3], pts: Es.filter(e => e > 1.1).map(e => [e, p(e)]) }],
        marks: marks, legendAlways: true, label: 'Photon mass attenuation coefficients of ' + inText(m) };
    }
    if (tab === 'electron') {
      fill(0.02, 25, 1.08);
      return { x: { label: 'electron kinetic energy, MeV', name: 'energy', unit: 'MeV', log: true, min: 0.02, max: 25 }, y: { label: 'MeV cm²/g', unit: 'MeV cm²/g', log: true, min: 1e-2 },
        series: [{ name: 'Total', color: '--s1', width: 2.6, pts: Es.map(e => [e, B.tab(m.sColE, e) + B.tab(m.sRad, e)]) }, { name: 'Collision', color: '--s2', pts: Es.map(e => [e, B.tab(m.sColE, e)]) }, { name: 'Collision, restricted to ' + B.DCUT * 1000 + ' keV', color: '--s2', dash: [6, 4], pts: Es.map(e => [e, B.tab(m.lColE, e)]) },
          { name: 'Radiative', color: '--s3', pts: Es.map(e => [e, B.tab(m.sRad, e)]) }], marks: marks, legendAlways: true, label: 'Electron stopping powers of ' + inText(m) };
    }
    fill(2, 300, 1.06);
    return { x: { label: 'proton kinetic energy, MeV', name: 'energy', unit: 'MeV', log: true, min: 2, max: 300 }, y: { label: 'MeV cm²/g', unit: 'MeV cm²/g', log: true },
      series: [{ name: 'Stopping power', color: '--s1', width: 2.6, pts: Es.map(e => [e, B.ptab(m.pS, e) / m.rho]) }], marks: marks, label: 'Proton stopping power of ' + inText(m) };
  }

  let charts = [];
  // route: data (the look-up last used), data-photon, data-electron, data-proton
  BL.views.data = {
    enter(root, arg) {
      const ui = BL.ui, st = Object.assign({ mat: 'water', E: 1.25, tab: 'photon' }, BL.store.get('data', {})), known = !arg || !!LOOK[arg];
      // another look-up may need another energy; the same one opened again keeps the energy that was chosen
      const fit = t => { if (t === 'proton' && st.E < 5) st.E = 150; if (t !== 'proton' && st.E > LOOK[t].range[1]) st.E = 6; };
      if (arg && known) { if (arg !== st.tab) fit(arg); st.tab = arg; }
      if (!LOOK[st.tab]) st.tab = 'photon';
      const page = ui.page({ id: 'data-page', section: 'data', title: 'Data',
        purpose: 'Coefficients and stopping powers as the engine uses them, with the formula sheet and the sources.',
        tabs: { id: 'data-tab', label: 'Look up', items: Object.keys(LOOK).map(k => [k, LOOK[k].name]), value: st.tab, hash: v => 'data-' + v, onChange: t => { st.tab = t; fit(t); eIn.set(st.E, false); draw(); } } });
      page.root.classList.add('dt-page');
      root.appendChild(page.root);
      if (!known) BL.unknownArg('data', arg, 'part');
      // the look-up is the tab's panel; what follows it is the same whatever the tab, so it stands after the panel, not in it
      const wrap = h('div', { class: 'pp-flow' }), rest = h('div', { class: 'pp-flow' }), panel = (title, kids, o) => ui.panel(title, kids, Object.assign({}, o, { class: 'pp' + (o.class ? ' ' + o.class : '') }));

      page.panel.appendChild(wrap); page.body.appendChild(rest);

      // the look-up: the material and the energy, the read-offs, the chart with the table beside it
      const sel = ui.select({ id: 'data-mat', label: 'Material', items: MATS.map(k => [k, B.MATS[BL.ID[k]].name + (B.MATS[BL.ID[k]].note ? ' (' + B.MATS[BL.ID[k]].note + ')' : '')]), value: st.mat, onChange: v => { st.mat = v; draw(); } });
      const eIn = ui.number({ id: 'data-e', label: 'Read off at', value: st.E, min: 0.01, max: 1000, step: 0.1, unit: 'MeV', decimals: 3, onChange: v => { if (v > 0) { st.E = v; draw(); } } });
      const box = h('div', { id: 'data-chart' }), tiles = ui.tiles([], { id: 'data-tiles' }), valuesBox = h('div');
      wrap.appendChild(h('div', { class: 'dt-ctl' }, sel, eIn));
      wrap.appendChild(h('div', { class: 'pp-strip' }, tiles));
      const values = panel('Values', valuesBox, { id: 'data-values', flush: true }), look = panel('Chart', box, { id: 'data-lookup', help: 'The curves are the tables the engine reads, not fits. Change the energy to read a value off; the vertical mark follows it.' });
      wrap.appendChild(h('div', { class: 'dt-look' }, look, values));
      const chart = new BL.Chart(box, { aspect: 0.62, maxH: 460, minH: 260 });
      charts = [chart];
      function draw() {
        BL.store.set('data', st);
        const m = B.MATS[BL.ID[st.mat]], L = LOOK[st.tab], Ec = clampE(st.E, L.range), read = L.read(m, Ec);
        BL.clear(tiles);
        read.forEach((r, i) => tiles.appendChild(ui.tile({ id: 'data-r-' + r[0], label: r[1], value: r[2], unit: r[3], sub: i ? '' : 'at ' + fmt.sig(Ec, 3) + ' MeV' + (Ec !== st.E ? ', the end of the tables' : '') })));
        chart.set(chartOf(st.tab, m, Ec));                       // the mark stands where the values are read, at the end of the table for an energy beyond it
        const cols = L.cols.map(id => read.find(r => r[0] === id)).filter(Boolean);
        BL.clear(valuesBox);
        valuesBox.appendChild(ui.table({ id: 'data-values-table', caption: L.title(m), stack: false, frozen: true, columns: [{ key: 'e', label: 'Energy', unit: 'MeV', num: true, rowHeader: true }].concat(cols.map(c => ({ key: c[0], label: typeof c[1] === 'string' ? c[1] : c[1].textContent, labelHtml: typeof c[1] === 'string' ? null : '<span class="sym">' + c[1].innerHTML + '</span>', unit: c[3], num: true }))),
          rows: (L.at.includes(Ec) ? L.at : L.at.concat(Ec).sort((a, b) => a - b)).map(e => { const v = L.read(m, e), row = { key: String(e), e: String(e), cls: Math.abs(e - Ec) < 1e-9 ? 'at' : null }; for (const c of cols) row[c[0]] = (v.find(x => x[0] === c[0]) || [])[2]; return row; }) }));
        const t = document.getElementById('data-lookup-title'), t2 = document.getElementById('data-values-title');
        if (t) t.textContent = L.title(m); if (t2) t2.textContent = 'The same values as a table';
      }
      draw();

      // formula sheet
      rest.appendChild(panel('Formula sheet', [h('div', { class: 'dt-formulae' }, FORMULAE.map(g => h('section', { id: 'data-f-' + g[0].toLowerCase().replace(/[^a-z]+/g, '-') }, h('h3', { text: g[0] }), h('ul', null, g[1].map(x => h('li', { html: x })))))),
        h('p', { class: 'small dim pp-prose', text: 'Protocol formulae were checked against TG-51, its 2014 addendum and TRS-398 (2000 edition) on 1 December 2026; the 2024 revision of TRS-398 could not be read. Tenth-value layers as reproduced from NCRP 151 in the open literature.' })], { id: 'data-formulae' }));

      // the engine
      const checks = ui.table({ id: 'data-checks', caption: 'What the engine has been compared with', columns: [{ key: 'a', label: 'Test', html: true, wide: true }, { key: 'b', label: 'Residual, its uncertainty and what the check can tell', html: true, wide: true }], rows: CHECKS.map(c => [c[0], c[1]]) });
      const erase = ui.button({ id: 'data-reset', label: 'Erase my progress', kind: 'danger', onClick: (ev, b) => {
        if (b.dataset.sure) { BL.store.reset(); if (BL.about && BL.about.shellAgain) BL.about.shellAgain(); BL.toast('Progress erased'); BL.go('home'); return; }
        b.dataset.sure = '1'; b.setLabel('Press again to erase everything'); ui.announce('Press again to erase everything');
      } });
      rest.appendChild(h('div', { class: 'dt-cols' },
        panel('How this engine works, and what it leaves out', [h('dl', { class: 'dt-model' }, MODEL.map(r => [h('dt', { text: r[0] }), h('dd', { text: r[1] })])), ui.callout('warn', 'It teaches mechanisms and orders of magnitude. It is not a treatment planning system, and nothing here is for clinical use.')], { id: 'data-engine' }),
        h('div', { class: 'dt-side' },
          panel('What it has been compared with', [checks, h('p', { class: 'small dim' }, 'The full report, with the live checks, is in the ', h('a', { href: '#about-validation', text: 'Validation report' }), ' on About and validation.')], { id: 'data-checked', flush: true, class: 'dt-checks' }),
          panel('Documents behind the syllabus', [h('ul', { class: 'dt-src' }, SOURCES.map(s => h('li', null, s[0] + ' ', h('a', { href: s[1], target: '_blank', rel: 'noopener', 'aria-label': 'Open: ' + s[0], text: 'open' })))),
            h('p', { class: 'small dim pp-prose', text: 'The exam documents are heading-level: they name topics, not detail. The ABR guides and the ACPSEM framework do not name cavity theory, the protocols or Monte Carlo; AAPM Report 365 does. Check the current versions.' })], { id: 'data-sources' }),
          panel('Your saved progress', [h('p', { class: 'muted pp-prose', text: 'Answers, assignment entries and settings are kept in this browser only. They do not follow you to another device. To keep a copy or move it, use the progress file on the About page.' }),
            h('div', { class: 'row' }, h('a', { class: 'btn', href: '#about-progress', text: 'Progress file' }), erase)], { id: 'data-progress' }))));
    },
    leave() { for (const c of charts) c.destroy(); charts = []; },
  };
})();
