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
    ['Photons', 'Total attenuation from the NIST tables. Compton scattering from the Klein-Nishina formula for free electrons. Pair production as the remainder above 1.022 MeV. Everything else is treated as photoelectric absorption: Rayleigh scattering is absorbed and no fluorescence is emitted, so kilovoltage results in heavy elements are rough.'],
    ['Electrons and positrons', 'Collision losses from the Bethe formula with the density effect. Collisions giving more than 30 keV are followed one by one as delta rays (Møller, Bhabha); the rest is a continuous loss at the restricted stopping power. Bremsstrahlung from the screened Bethe-Heitler cross-section. Multiple scattering as a Gaussian (Highland) with a path-length correction. No straggling below 30 keV, no annihilation in flight.'],
    ['Protons', 'Bethe stopping power without shell corrections, Gaussian range straggling, Gaussian multiple scattering, and a simple nuclear model: a fixed interaction length per element, one secondary proton followed, the rest booked as neutrons and gammas that are not transported. No neutron dose.'],
    ['Magnetic fields', 'Charged particles turn about the field between steps; in air and vacuum this is exact, in matter the step is short. Fields are uniform within a cell and point into or out of the screen.'],
    ['Spectra', 'The megavoltage beams are computed with this engine from a generic target and filter, with the electron energy chosen so that the depth dose matches a typical beam of each nominal energy. No manufacturer’s data is used anywhere.']];
  const CHECKS = [['Attenuation and energy-absorption tables', 'Identical to the NIST pages (compared by hash, 1 December 2026)'], ['Collision kerma against fluence × NIST μ<sub>en</sub>/ρ, water', 'Within 2% at 1.25, 6 and 15 MeV'],
    ['Electron R<sub>50</sub> in water against EGS4 (Rogers and Bielajew 1986)', 'Within 2% from 5 to 20 MeV'], ['Proton range in water against NIST PSTAR', 'Within 1.5% from 10 to 250 MeV'],
    ['Fano test, 0.3 to 3 MeV', 'Within 1% for a 2 mm gap and 2% for a 6 mm gap (research codes: 0.1%)'], ['Air cavity in water, cobalt-60', 'Dose ratio agrees with the Spencer-Attix stopping-power ratio, 1.130 (accepted 1.133)'],
    ['Cobalt-60 depth dose, 5 cm strip, SSD 100 cm', '59.4% at 10 cm (IAEA handbook, 10 × 10 cm²: 59%)'], ['Generic 6 MV beam', '66.3% at 10 cm, TPR<sub>20,10</sub> 0.669 (typical: 67%, 0.67)'],
    ['Steel tenth-value layers, 6 MV, broad beam', '9.9 and 9.7 cm (NCRP 151: 10 cm)'], ['Orbit radius and 90° bend in a magnetic field', 'Within 1% of r = p/(qB)'], ['Energy balance', 'Every MeV accounted for in every test']];
  const SOURCES = [['ACPSEM ROMP TEAP Curriculum Framework, version 2.0 (effective 1 July 2025) and Handbook, version 2.0', 'https://www.acpsem.org.au/Our-Professions/Certification-and-Training-Programs/ROMP'],
    ['ABR Initial Certification in Medical Physics, Part 1 Content Guide (updated 29 June 2026)', 'https://www.theabr.org/mp-part-1-exam-content-guide'],
    ['ABR Therapeutic Medical Physics Part 2 Content Guide (2 July 2026) and oral exam content', 'https://www.theabr.org/get-certified/medical-physics/'],
    ['AAPM Report 365, academic program recommendations for graduate degrees in medical physics (2022)', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC9588271/'],
    ['AAPM TG-249.B, essentials and guidelines for clinical medical physics residency training programs (2025)', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC12148754/'],
    ['NIST X-ray mass attenuation coefficients', 'https://physics.nist.gov/PhysRefData/XrayMassCoef/tab4.html'],
    ['IAEA, Radiation Oncology Physics: A Handbook for Teachers and Students (Podgorsak, 2005)', 'https://www.iaea.org/publications/7086/radiation-oncology-physics']];

  BL.addStyle('datapg', `
    .dt-ctl { display: flex; flex-wrap: wrap; gap: 12px 18px; align-items: flex-end; margin-bottom: var(--sp-3); min-width: 0; }
    .dt-ctl > * { min-width: 0; max-width: 100%; }
    .dt-ctl .ui-field { min-width: min(100%, 150px); }
    .dt-formulae { display: grid; gap: var(--sp-5) var(--sp-6); grid-template-columns: repeat(auto-fit, minmax(min(100%, 420px), 1fr)); align-items: start; }
    .dt-formulae section { min-width: 0; }
    .dt-formulae h3 { font-size: var(--t-l); margin: 0 0 var(--sp-2); padding-bottom: var(--sp-2); border-bottom: 1px solid var(--line); }
    .dt-formulae ul { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; }
    .dt-formulae li { padding: 8px 0; border-top: 1px solid var(--line); font-size: 15px; line-height: 1.6; overflow-wrap: anywhere; } .dt-formulae li:first-child { border-top: 0; padding-top: 0; }
    .dt-formulae sub, .dt-formulae sup, .dt-model sub, .dt-model sup, .dt-sec sub, .dt-sec sup, .dt-lookup sub, .dt-lookup sup { font-size: max(12px, .8em); line-height: 0; }
    .dt-model dt { font-family: var(--font-d); font-weight: 600; letter-spacing: .03em; color: var(--ink); font-size: var(--t-m); }
    .dt-model dd { margin: 2px 0 12px; color: var(--ink-2); font-size: var(--t-m); line-height: 1.55; max-width: 80ch; }
    .dt-src { list-style: none; padding: 0; margin: 0; }
    .dt-src li { padding: 8px 0; border-top: 1px solid var(--line); font-size: var(--t-m); overflow-wrap: anywhere; } .dt-src li:first-child { border-top: 0; }
    .dt-cols { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: var(--sp-6); align-items: start; }
    @media (max-width: 1040px) { .dt-cols { grid-template-columns: minmax(0, 1fr); } }
    .dt-sec { display: flex; flex-direction: column; gap: var(--sp-3); min-width: 0; }
    .dt-sec > h2 { font-size: var(--t-xl); }
    .dt-sec .small, .dt-sec .dim { font-size: var(--t-s); }
    .dt-checks .tbl td, .dt-checks .tbl th { font-size: 13px; }
  `);
  let charts = [];
  BL.views.data = {
    enter(root) {
      const st = Object.assign({ mat: 'water', E: 1.25, tab: 'photon' }, BL.store.get('data', {}));
      const wrap = h('div', { class: 'wrap pg' });
      root.appendChild(wrap);
      wrap.appendChild(BL.pg.head({ eyebrow: 'Data', title: 'The numbers behind the bench', lead: 'Coefficients and stopping powers exactly as the engine uses them, a formula sheet, what the engine models and what it leaves out, and the documents behind the syllabus.' }));

      // the look-up: controls, one chart, the read-offs as tiles
      const tabSeg = BL.ui.seg({ id: 'data-tab', label: 'Show', items: [['photon', 'Photon coefficients'], ['electron', 'Electron stopping power'], ['proton', 'Proton stopping power']], value: st.tab, onChange: t => { st.tab = t; if (t === 'proton' && st.E < 5) st.E = 150; if (t !== 'proton' && st.E > 20) st.E = 6; eIn.set(st.E, false); draw(); } });
      const sel = BL.ui.select({ id: 'data-mat', label: 'Material', items: MATS.map(k => [k, B.MATS[BL.ID[k]].name + (B.MATS[BL.ID[k]].note ? ' (' + B.MATS[BL.ID[k]].note + ')' : '')]), value: st.mat, onChange: v => { st.mat = v; draw(); } });
      const eIn = BL.ui.number({ id: 'data-e', label: 'Read off at', value: st.E, min: 0.01, max: 1000, step: 0.1, unit: 'MeV', decimals: 3, onChange: v => { if (v > 0) { st.E = v; draw(); } } });
      const box = h('div'), tiles = BL.ui.tiles([], { id: 'data-tiles', dense: true });
      wrap.appendChild(BL.ui.panel('Look-up', [h('div', { class: 'dt-ctl' }, tabSeg, sel, eIn), box, tiles], { id: 'data-lookup', class: 'dt-lookup', help: 'The curves are the tables the engine reads, not fits. Change the energy to read a value off; the vertical mark follows it.' }));
      const chart = new BL.Chart(box, { aspect: 0.42, maxH: 380, minH: 240 });
      charts = [chart];
      function draw() {
        BL.store.set('data', st);
        const m = B.MATS[BL.ID[st.mat]], E = st.E;
        BL.clear(tiles);
        const R = (id, l, v, u) => tiles.appendChild(BL.ui.tile({ id: 'data-r-' + id, label: l, value: v, unit: u || '' }));
        if (st.tab === 'photon') {
          const Es = []; for (let e = 0.01; e <= 20.001; e *= 1.08) Es.push(e);
          const tot = e => m.muRho(e), c = e => B.tab(m.pC, e) * tot(e), p = e => B.tab(m.pP, e) * tot(e);
          chart.set({ x: { label: 'photon energy, MeV', name: 'energy', unit: 'MeV', log: true, min: 0.01, max: 20 }, y: { label: 'cm²/g', unit: 'cm²/g', log: true, min: 1e-3 },
            series: [{ name: 'Total attenuation, μ/ρ', color: '--s1', width: 2.6, pts: Es.map(e => [e, tot(e)]) }, { name: 'Energy absorption, μen/ρ', color: '--s1', dash: [6, 4], pts: m.muEn ? Es.map(e => [e, m.muEn(e)]) : [] },
              { name: 'Compton', color: '--s2', pts: Es.map(e => [e, c(e)]) }, { name: 'Photoelectric and coherent', color: '--s3', pts: Es.map(e => [e, Math.max(0, tot(e) - c(e) - p(e))]) }, { name: 'Pair', color: '--s4', dash: [2, 3], pts: Es.filter(e => e > 1.1).map(e => [e, p(e)]) }],
            marks: [{ x: E, label: fmt.sig(E, 3) + ' MeV' }], legendAlways: true, label: 'Photon mass attenuation coefficients of ' + m.name });
          const Ec = Math.max(0.01, Math.min(20, E)), mu = tot(Ec) * m.rho;
          R('murho', 'μ/ρ', fmt.sig(tot(Ec), 4), 'cm²/g'); R('mu', 'μ', fmt.sig(mu, 4), 'cm⁻¹'); R('hvl', 'Half-value layer', fmt.sig(Math.LN2 / mu, 3), 'cm'); R('mfp', 'Mean free path', fmt.sig(1 / mu, 3), 'cm');
          if (m.muEn) R('muen', 'μen/ρ', fmt.sig(m.muEn(Ec), 4), 'cm²/g');
          R('compton', 'Compton share', fmt.fix(100 * B.tab(m.pC, Ec), 1), '%'); R('pair', 'Pair share', fmt.fix(100 * B.tab(m.pP, Ec), 1), '%');
        } else if (st.tab === 'electron') {
          const Es = []; for (let e = 0.02; e <= 25; e *= 1.08) Es.push(e);
          chart.set({ x: { label: 'electron kinetic energy, MeV', name: 'energy', unit: 'MeV', log: true, min: 0.02, max: 25 }, y: { label: 'MeV cm²/g', unit: 'MeV cm²/g', log: true, min: 1e-2 },
            series: [{ name: 'Total', color: '--s1', width: 2.6, pts: Es.map(e => [e, B.tab(m.sColE, e) + B.tab(m.sRad, e)]) }, { name: 'Collision', color: '--s2', pts: Es.map(e => [e, B.tab(m.sColE, e)]) }, { name: 'Collision, restricted to ' + B.DCUT * 1000 + ' keV', color: '--s2', dash: [6, 4], pts: Es.map(e => [e, B.tab(m.lColE, e)]) },
              { name: 'Radiative', color: '--s3', pts: Es.map(e => [e, B.tab(m.sRad, e)]) }], marks: [{ x: E, label: fmt.sig(E, 3) + ' MeV' }], legendAlways: true, label: 'Electron stopping powers of ' + m.name });
          const Ec = Math.max(0.02, Math.min(25, E)), sc = B.tab(m.sColE, Ec), sr = B.tab(m.sRad, Ec);
          R('col', 'Collision', fmt.sig(sc, 4), 'MeV cm²/g'); R('rad', 'Radiative', fmt.sig(sr, 3), 'MeV cm²/g'); R('ratio', 'Radiative ÷ collision', fmt.sig(sr / sc, 3)); R('restricted', 'Restricted ÷ unrestricted', fmt.fix(B.tab(m.lColE, Ec) / sc, 3));
          R('csda', 'CSDA range', fmt.sig(B.tab(m.range, Ec) * m.rho, 4), 'g/cm²'); R('csdacm', 'CSDA range in this material', fmt.sig(B.tab(m.range, Ec), 3), 'cm'); R('x0', 'Radiation length', fmt.sig(m.x0, 4), 'g/cm²');
        } else {
          const Es = []; for (let e = 2; e <= 300; e *= 1.06) Es.push(e);
          chart.set({ x: { label: 'proton kinetic energy, MeV', name: 'energy', unit: 'MeV', log: true, min: 2, max: 300 }, y: { label: 'MeV cm²/g', unit: 'MeV cm²/g', log: true },
            series: [{ name: 'Stopping power', color: '--s1', width: 2.6, pts: Es.map(e => [e, B.ptab(m.pS, e) / m.rho]) }], marks: [{ x: E, label: fmt.sig(E, 3) + ' MeV' }], label: 'Proton stopping power of ' + m.name });
          const Ec = Math.max(2, Math.min(300, E)), w = B.MATS[BL.ID.water];
          R('sp', 'Stopping power', fmt.sig(B.ptab(m.pS, Ec) / m.rho, 4), 'MeV cm²/g'); R('range', 'Range', fmt.sig(B.ptab(m.pRange, Ec) * m.rho, 4), 'g/cm²'); R('rangecm', 'Range in this material', fmt.sig(B.ptab(m.pRange, Ec), 3), 'cm');
          R('rsp', 'Stopping power relative to water', fmt.fix(B.ptab(m.pS, Ec) / B.ptab(w.pS, Ec), 3)); R('nuc', 'Nuclear interaction length', fmt.sig(m.lamNucG, 3), 'g/cm²');
        }
      }
      draw();

      // formula sheet
      wrap.appendChild(h('section', { class: 'pg-sec', id: 'data-formulae' }, h('div', { class: 'pg-sec-h' }, h('h2', { text: 'Formula sheet' })),
        h('div', { class: 'dt-formulae' }, FORMULAE.map(g => h('section', { id: 'data-f-' + g[0].toLowerCase().replace(/[^a-z]+/g, '-') }, h('h3', { text: g[0] }), h('ul', null, g[1].map(x => h('li', { html: x })))))),
        h('p', { class: 'small dim', text: 'Protocol formulae were checked against TG-51, its 2014 addendum and TRS-398 (2000 edition) on 1 December 2026; the 2024 revision of TRS-398 could not be read. Tenth-value layers as reproduced from NCRP 151 in the open literature.' })));

      // the engine
      const checks = BL.ui.table({ id: 'data-checks', columns: [{ key: 'a', label: 'Test', html: true, wide: true }, { key: 'b', label: 'Result', html: true, wide: true }], rows: CHECKS.map(c => [c[0], c[1]]) });
      const secOf = (title, id, kids) => h('section', { class: 'dt-sec', id: id }, h('h2', { id: id + '-title', text: title }), kids);
      wrap.appendChild(h('div', { class: 'dt-cols' },
        secOf('How this engine works, and what it leaves out', 'data-engine', [h('dl', { class: 'dt-model', style: 'margin:0' }, MODEL.map(r => [h('dt', { text: r[0] }), h('dd', { text: r[1] })])), BL.ui.callout('warn', 'It teaches mechanisms and orders of magnitude. It is not a treatment planning system, and nothing here is for clinical use.')]),
        h('div', { class: 'stack', style: 'gap:var(--sp-6)' },
          secOf('What it has been checked against', 'data-checked', [h('div', { class: 'dt-checks' }, checks), h('p', { class: 'small dim' }, 'The full report, with the live checks, is on the ', h('a', { href: '#about-validation', text: 'Validation' }), ' page.')]),
          secOf('Documents behind the syllabus', 'data-sources', [h('ul', { class: 'dt-src' }, SOURCES.map(s => h('li', null, s[0] + ' ', h('a', { href: s[1], target: '_blank', rel: 'noopener', text: 'open' })))),
            h('p', { class: 'small dim', text: 'The exam documents are heading-level: they name topics, not detail. The ABR guides and the ACPSEM framework do not name cavity theory, the protocols or Monte Carlo; AAPM Report 365 does. Check the current versions.' })]),
          secOf('Your saved progress', 'data-progress', [h('p', { class: 'muted', text: 'Answers, assignment entries and settings are kept in this browser only. They do not follow you to another device. To keep a copy or move it, use the progress file on the About page.' }),
            h('div', { class: 'row' }, h('a', { class: 'btn', href: '#about-progress', text: 'Progress file' }), h('button', { class: 'btn danger', type: 'button', id: 'data-reset', text: 'Erase my progress', on: { click: ev => { const b = ev.currentTarget; if (b.dataset.sure) { BL.store.reset(); BL.toast('Progress erased'); BL.go('home'); } else { b.dataset.sure = '1'; b.textContent = 'Press again to erase everything'; } } } }))]))));
    },
    leave() { for (const c of charts) c.destroy(); charts = []; },
  };
})();