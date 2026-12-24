/* Beamline Lab named machines: models matched to PUBLISHED data on named commercial linacs (and the generic models grouped by machine).

   BL.machines.list()          every machine record (named ones and the generic ones)
   BL.machines.get(id)         one record, or null
   BL.machines.add(m)          register or replace a record
   BL.machines.forBeam(beam)   the record of a beam (a beam object or an id)
   BL.machines.notice          the trademark and independence statement (for the About page and for machine pickers)

   A machine record: id, vendor ('Varian' | 'Elekta' | 'Generic'), model, platform ('C-arm' | 'ring gantry' | 'MR-linac' | 'cobalt unit'), sad (cm),
   beams (ids in BL.beams), design (facts: { item, value, src: [reference keys], status, applies?, note? }; only what was read in a document),
   mlc ({ model, leaves, widthAtIso, endShape, endRadius, transmission, dlg, tongueGroove, maxSpeed, interdigitation, source, cite: { field: key } };
   a field that no document gave is null; units: widthAtIso, endRadius in cm, transmission in %, dlg in mm, maxSpeed in cm/s; a dlg is a physical value
   only where its dlgNote says so, otherwise it is a treatment-planning-system setting), doseRates (per mode), imaging (facts), refs (keys in BL.REFS),
   gaps (what was looked for and not found), notes.
   Fact status: 'read' (the text or table of a paper), 'handout' (an AAPM review-course handout, a teaching document), 'inferred' (an inference the
   notes flag), 'model' (a Monte Carlo geometry in a paper, not a manufacturer drawing), 'derived' (taken from a paper that says it used manufacturer
   information). Nothing here comes from a manufacturer manual, brochure or confidential document.

   The named beams use the same photon and electron models as the generic ones (src/mods/a_beams.js, unchanged) with their own parameters, fitted by
   tools/bm_fit_machines.mjs to the published values in TARGETS below. A row of TARGETS is the same kind of row as in a_beams.js:
     dm  [side at the surface cm, ssd, value cm, cite, read, tol cm, note, 'info']
     pdd [depth, side at the surface, ssd, value %, cite, read, tol, note, 'info']
     tpr [value, cite, read, tol, note, 'info']
     of  [side at the isocentre, depth cm or 'max', ssd, value, cite, read, tol in %, note, 'info']
     pen [side, depth, value mm, cite, read, tol mm, note, 'info']
     oar [x cm, 'max', side, value, cite, read, tol, note]    oar2 [x cm, depth cm, side, ssd, value, cite, read, tol, note, 'info']
     flat [value, cite, read, tol, note, label]  (always shown for information)
   read = true: the value was read from the document's own table or text; false: typical or seen only in an abstract.
   A row marked 'info' is shown but is not part of the pass test: a value of another machine, of doubtful definition, or in conflict with another. */
(function () {
  'use strict';
  const BL = window.BL;
  const clone = o => JSON.parse(JSON.stringify(o)), isn = x => typeof x === 'number' && isFinite(x);

  // ---- the registry --------------------------------------------------------------------------------------------------
  const REG = [];
  const machines = {
    list() { return REG.slice(); },
    get(id) { return REG.find(m => m.id === id) || null; },
    add(m) {
      const r = Object.assign({ vendor: 'Generic', platform: 'C-arm', beams: [], design: [], mlc: null, doseRates: {}, imaging: [], refs: [], gaps: [], notes: '' }, m);
      const at = REG.findIndex(x => x.id === r.id); if (at >= 0) REG[at] = r; else REG.push(r); return r;
    },
    forBeam(b) { const id = typeof b === 'string' ? b : b && b.id; return REG.find(m => m.beams.indexOf(id) >= 0) || null; },
  };
  BL.machines = machines;
  machines.notice = 'Names such as Varian, TrueBeam, Halcyon, Clinac, Elekta, Versa HD, Agility and Unity are trademarks of their owners. They are used here only to identify the machines whose published data the models are matched to. This program is not affiliated with or endorsed by Varian, Elekta or any other manufacturer, and the numbers are not the manufacturers’ data: each named beam is a teaching model matched to values printed in peer-reviewed papers (cited), and every number that was not read from a paper is marked typical. No manufacturer manual, brochure, logo or software was used.';

  // ---- references (full citations; all details checked against the paper or a Crossref record) ---------------------------------------
  if (BL.addRefs) BL.addRefs({
    meshram2016: { kind: 'paper', free: true, cite: 'Meshram M N, Pramanik S, Ranjith C, Gopal S K, Dobhal R (2016). Dosimetric properties of equivalent-quality flattening filter-free (FFF) and flattened photon beams of Versa HD linear accelerator. J Appl Clin Med Phys 17(3):358-370. doi:10.1120/jacmp.v17i3.6173.', checked: true },
    saenz2016: { kind: 'paper', free: true, cite: 'Saenz D L, Narayanasamy G, Cruz W, Papanikolaou N, Stathakis S (2016). Pinnacle3 modeling and end-to-end dosimetric testing of a Versa HD linear accelerator with the Agility head and flattening filter-free modes. J Appl Clin Med Phys 17(1):192-206. doi:10.1120/jacmp.v17i1.5808.', checked: true },
    pathak2021: { kind: 'paper', free: true, cite: 'Pathak P K, Vashisht S, Baby S, Jithin P, Jain Y, Mahawar R, Sharan V G (2021). Commissioning and quality assurance of Halcyon 2.0 linear accelerator. Rep Pract Oncol Radiother 26(3):433-444. doi:10.5603/RPOR.a2021.0065.', checked: true },
    gao2019: { kind: 'paper', free: true, cite: 'Gao S, Netherton T, Chetvertkov M A, Li Y, Court L E, Simon W E, Shi J, Balter P A (2019). Acceptance and verification of the Halcyon-Eclipse linear accelerator-treatment planning system without 3D water scanning system. J Appl Clin Med Phys 20(10):111-117. doi:10.1002/acm2.12719.', checked: true },
    lim2019: { kind: 'paper', free: true, cite: 'Lim T Y, Dragojevic I, Hoffman D, Flores-Martinez E, Kim G-Y (2019). Characterization of the Halcyon multileaf collimator system. J Appl Clin Med Phys 20(4):106-114. doi:10.1002/acm2.12568.', checked: true },
    kim2019: { kind: 'paper', free: true, cite: 'Kim M M, Bollinger D, Kennedy C, Zou W, Scheuermann R, Teo B-K K, Metz J M, Dong L, Li T (2019). Dosimetric characterization of the dual layer MLC system for an O-ring linear accelerator. Technol Cancer Res Treat 18:1533033819883641. doi:10.1177/1533033819883641.', checked: true },
    saini2021: { kind: 'paper', free: true, cite: 'Saini A, Tichacek C, Johansson W, Redler G, Zhang G, Moros E G, Qayyum M, Feygelman V (2021). Unlocking a closed system: dosimetric commissioning of a ring gantry linear accelerator in a multivendor environment. J Appl Clin Med Phys 22(2):21-34. doi:10.1002/acm2.13116.', checked: true },
    yao2015: { kind: 'paper', free: true, cite: 'Yao W, Farr J B (2015). Determining the optimal dosimetric leaf gap setting for rounded leaf-end multileaf collimator systems by simple test fields. J Appl Clin Med Phys 16(4):65-77. doi:10.1120/jacmp.v16i4.5321.', checked: true },
    hernandez2022: { kind: 'paper', free: true, cite: 'Hernandez V, Angerud A, Bogaert E, Hussein M, Lemire M, Garcia-Miguel J, Saez J (2022). Challenges in modeling the Agility multileaf collimator in treatment planning systems and current needs for improvement. Med Phys 49(12):7404-7416. doi:10.1002/mp.16016.', checked: true },
    bedford2013: { kind: 'paper', free: true, cite: 'Bedford J L, Thomas M D R, Smyth G (2013). Beam modeling and VMAT performance with the Agility 160-leaf multileaf collimator. J Appl Clin Med Phys 14(2):172-185. doi:10.1120/jacmp.v14i2.4136.', checked: true },
    thompson2014: { kind: 'paper', cite: 'Thompson C M, Weston S J, Cosgrove V C, Thwaites D I (2014). A dosimetric characterization of a novel linear accelerator collimator. Med Phys 41(3):031713. doi:10.1118/1.4866228.', checked: true },
    li2018: { kind: 'paper', free: true, cite: 'Li T, Scheuermann R, Lin A, Teo B-K K, Zou W, Swisher-McClure S, Alonso-Basanta M, Lukens J N, Fotouhi Ghiam A, Kennedy C, Kim M M, Mihailidis D, Metz J M, Dong L (2018). Impact of multi-leaf collimator parameters on head and neck plan quality and delivery: a comparison between Halcyon and TrueBeam treatment delivery systems. Cureus 10(11):e3648. doi:10.7759/cureus.3648.', checked: true },
    rodriguez2015: { kind: 'paper', free: true, cite: 'Rodriguez M, Sempau J, Fogliata A, Cozzi L, Sauerwein W, Brualla L (2015). A geometrical model for the Monte Carlo simulation of the TrueBeam linac. Phys Med Biol 60(11):N219-N229. doi:10.1088/0031-9155/60/11/N219.', checked: true },
    tayalati2013: { kind: 'preprint', free: true, cite: 'Tayalati Y, Didi S, Zerfaoui M, Moussa A (2013). Monte Carlo simulation of 6MV Elekta Synergy Platform linac photon beam using Gate/Geant4. arXiv:1309.0758.', checked: true },
    garty2022: { kind: 'paper', free: true, cite: 'Garty G, Obaid R, Deoli N, Royba E, Tan Y, Harken A D, Brenner D J (2022). Ultra-high dose rate FLASH irradiator at the radiological research accelerator facility. Sci Rep 12:22149. doi:10.1038/s41598-022-19211-7.', checked: true },
    tan2025: { kind: 'paper', free: true, cite: 'Tan Y, Deoli N T, Harken A D, Brenner D J, Garty G (2025). Beam intensity and stability control on a modified clinical linear accelerator for FLASH irradiation. Phys Med Biol 70(16):165020. doi:10.1088/1361-6560/adf8ac.', checked: true },
    ma2025: { kind: 'handout', free: true, cite: 'Ma C-M C (2025). Radiation Generators. AAPM Continuing Education Therapy Physics Review Course handout, AAPM Annual Meeting 2025. A teaching handout, not a research paper.', checked: false },
    tsuneda2023: { kind: 'paper', free: true, cite: 'Tsuneda M, Abe K, Fujita Y, Ikeda Y, Furuyama Y, Uno T (2023). Elekta Unity MR-linac commissioning: mechanical and dosimetry tests. J Radiat Res 64(1):73-84. doi:10.1093/jrr/rrac072.', checked: true },
    kalantzis2012: { kind: 'paper', free: true, cite: 'Kalantzis G, Qian J, Han B, Luxton G (2012). Fidelity of dose delivery at high dose rate of volumetric modulated arc therapy in a TrueBeam linac with flattening filter free beams. J Med Phys 37(4):193-199. doi:10.4103/0971-6203.103604.', checked: true },
    paliwal2016: { kind: 'paper', free: true, cite: 'Paliwal B, Yan Y, Yadav P, Bassetti M, Du K, Saenz D, Harari P (2016). Dosimetric differences in flattened and flattening filter-free beam treatment plans. J Med Phys 41(2):92-99. doi:10.4103/0971-6203.181636.', checked: true },
    foster2014: { kind: 'paper', free: true, cite: 'Foster R D, Speiser M P, Solberg T D (2014). Commissioning and verification of the collapsed cone convolution superposition algorithm for SBRT delivery using flattening filter-free beams. J Appl Clin Med Phys 15(2):39-49. doi:10.1120/jacmp.v15i2.4631.', checked: true },
  });

  // ---- the published values every named photon beam is matched to --------------------------------------------------------------------
  // Varian Edge table of Wen 2015 (Table 3 of that paper): rows 6X FFF and 10X FFF, fields 1 x 1 ... 40 x 40 cm, SSD 100 cm; as read in the notes.
  const WEN_FS = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 30, 35, 40];
  const WEN = {
    f6: { dm: [1.10, 1.30, 1.34, 1.40, 1.35, 1.24, 1.30, 1.35, 1.36, 1.35, 1.18, 1.27, 1.21, 1.20], p5: [75.8, 78.5, 79.9, 81.2, 81.8, 82.4, 83.3, 84.2, 84.4, 85.2, 85.3, 85.8, 85.9, 86.2], p10: [51.7, 54.1, 56.2, 57.8, 58.9, 59.9, 61.5, 63.0, 63.8, 65.0, 65.8, 66.8, 67.2, 67.3], p20: [25.5, 26.8, 28.7, 29.7, 30.7, 31.4, 32.9, 34.4, 35.1, 36.6, 37.8, 39.2, 39.5, 39.6], p30: [13.2, 14.1, 15.3, 15.9, 16.4, 17.0, 17.9, 18.9, 19.7, 20.5, 21.6, 22.9, 23.0, 23.2] },
    f10: { dm: [1.80, 2.07, 2.20, 2.20, 2.06, 2.14, 2.14, 2.36, 2.06, 1.97, 2.19, 1.93, 1.95, 2.11], p5: [83.5, 87.0, 88.0, 88.5, 89.1, 89.5, 89.8, 90.2, 90.1, 90.3, 90.5, 90.3, 90.3, 90.3], p10: [61.2, 64.3, 66.3, 67.2, 68.2, 68.7, 69.5, 70.6, 71.0, 71.4, 72.0, 72.2, 72.5, 72.5], p20: [34.4, 36.2, 38.0, 39.0, 39.6, 40.2, 41.5, 42.6, 43.3, 43.8, 44.8, 45.3, 45.6, 45.8], p30: [20.0, 21.4, 22.8, 23.3, 23.8, 24.2, 25.2, 25.9, 26.6, 26.8, 27.9, 28.6, 28.8, 29.1] },
  };
  // depth doses of the Edge table: all four depths for the 10 x 10 field, and a spread of fields at 10, 20 and 30 cm
  function wenRows(set, fields5) {
    const out = [], at = fs => WEN_FS.indexOf(fs), nt = 'Varian Edge';
    for (const [k, z] of [['p5', 5], ['p10', 10], ['p20', 20], ['p30', 30]]) out.push([z, 10, 100, set[k][at(10)], 'wen2015', true, z === 5 ? 0.8 : 1.0, nt]);
    for (const fs of [1, 3, 5, 20, 40]) for (const [k, z] of [['p10', 10], ['p20', 20], ['p30', 30]]) out.push([z, fs, 100, set[k][at(fs)], 'wen2015', true, z === 30 ? 1.2 : 1.0, nt]);
    for (const fs of fields5) out.push([5, fs, 100, set.p5[at(fs)], 'wen2015', true, 0.8, nt]);
    return out;
  }
  const TARGETS = {
    tb6x: {
      dm: [[10, 100, 1.41, 'beyer2013', true, 0.1, 'mean of three TrueBeams, CC13 chamber'], [4, 100, 1.37, 'beyer2013', true, 0.12], [40, 100, 1.32, 'beyer2013', true, 0.2]],
      pdd: [[10, 10, 100, 66.1, 'beyer2013', true, 0.7, 'mean of three TrueBeams'], [10, 4, 100, 61.4, 'beyer2013', true, 0.7], [10, 40, 100, 71.8, 'beyer2013', true, 1.0],
        [10, 10, 100, 66.4, 'kerns2016', true, 0.9, 'median of many Varian machines of the base class (Clinac 21EX type), not TrueBeam', 'info'],
        [5, 10, 100, 86, 'podgorsak', true, 1.2, 'IAEA handbook Table 6.4, a typical value for 6 MV, not a TrueBeam measurement', 'info'],
        [0.1, 10, 100, 53, 'xiao2015', true, 4, 'dose at 1 mm; quoted from other papers; field and detector not stated']],
      tpr: [[0.666, 'beyer2013', true, 0.004, 'mean of three TrueBeams'], [0.667, 'hrbacek2011', false, 0.006, 'early TrueBeam, abstract only', 'info']],
      of: [[3, 5, 95, 0.877, 'beyer2013', true, 1.2], [4, 5, 95, 0.904, 'beyer2013', true, 1.2], [6, 5, 95, 0.946, 'beyer2013', true, 1.0], [8, 5, 95, 0.977, 'beyer2013', true, 1.0], [15, 5, 95, 1.039, 'beyer2013', true, 1.0], [20, 5, 95, 1.067, 'beyer2013', true, 1.0], [30, 5, 95, 1.102, 'beyer2013', true, 1.0], [40, 5, 95, 1.115, 'beyer2013', true, 1.0]],
      pen: [[10, 1.5, 5.6, 'beyer2013', true, 0.3, 'mean of three TrueBeams'], [10, 10, 7.07, 'beyer2013', true, 0.3], [40, 1.5, 5.9, 'beyer2013', true, 0.3], [40, 10, 10.0, 'beyer2013', true, 0.3]],
    },
    tb6fff: {
      dm: [[10, 100, 1.35, 'wen2015', true, 0.15, 'Varian Edge, 10 x 10; the same table gives 1.10 to 1.40 cm for other fields (scan noise)'], [10, 100, 1.5, 'xiao2015', true, 0.15, 'manufacturer-supplied value printed in the AAPM report']],
      pdd: wenRows(WEN.f6, [3, 10, 20, 40]).concat([[10, 10, 100, 64.2, 'xiao2015', true, 1.2, 'manufacturer value printed in the AAPM report; out of family with the measured 63.0', 'info'], [0.1, 10, 100, 61, 'xiao2015', true, 4, 'dose at 1 mm; quoted from other papers; field and detector not stated']]),
      tpr: [[0.630, 'hrbacek2011', false, 0.004, '0.631 (abstract of an early TrueBeam) and 0.628 (Feng 2016, mapping of columns uncertain)']],
      of: [[1, 5, 95, 0.765, 'wen2015', true, 2.5, 'Varian Edge; end value of a table, small-field detector'], [40, 5, 95, 1.087, 'wen2015', true, 1.0, 'Varian Edge'],
        [2, 10, 100, 0.801, 'feng2016', false, 3.0, 'depth not stated in the extract; taken as 10 cm', 'info'], [4, 10, 100, 0.875, 'feng2016', false, 2.0, 'depth not stated in the extract; taken as 10 cm', 'info'], [6, 10, 100, 0.929, 'feng2016', false, 1.5, 'depth not stated in the extract; taken as 10 cm', 'info'], [20, 10, 100, 1.080, 'feng2016', false, 1.5, 'depth not stated in the extract; taken as 10 cm', 'info'], [40, 10, 100, 1.122, 'feng2016', false, 2.0, 'depth not stated in the extract; taken as 10 cm', 'info']],
      pen: [[10, 10, 3.6, 'feng2016', true, 0.4, 'measured, 80%-20%'], [20, 10, 5.1, 'feng2016', true, 0.4], [40, 10, 8.3, 'feng2016', true, 0.6], [2, 10, 2.6, 'feng2016', true, 0.4], [4, 10, 2.9, 'feng2016', true, 0.4],
        [10, 10, 6.6, 'foster2014', true, 1.0, 'two TrueBeams; the paper\'s definition of the penumbra is not shown in the extract, so not compared', 'info'], [40, 10, 10.0, 'foster2014', true, 1.0, 'as above', 'info']],
      oar: [[10, 'max', 40, 0.77, 'xiao2015', true, 0.03, 'manufacturer value, the only one found for this beam']],
    },
    tb10x: {
      dm: [[10, 100, 2.3, 'podgorsak', false, 0.3, 'typical: between the IAEA handbook nominal value (2.5 cm) and the Versa HD value (2.1 cm); no TrueBeam 10 MV value was found'], [10, 100, 2.5, 'podgorsak', true, 0.3, 'IAEA handbook nominal value', 'info'], [10, 100, 2.1, 'narayanasamy2016', true, 0.3, 'a different machine (Elekta Versa HD)', 'info']],
      pdd: [[5, 10, 100, 91.8, 'kerns2016', true, 0.8, 'median, TB-flat class; field size not printed in the extract'], [10, 10, 100, 73.7, 'kerns2016', true, 0.7, 'median, TB-flat class; field size not printed in the extract'], [20, 10, 100, 46.3, 'kerns2016', true, 0.7, 'median, TB-flat class; field size not printed in the extract'],
        [5, 10, 100, 92, 'podgorsak', true, 1.0, 'Table 6.4, typical, given to whole numbers', 'info'], [10, 10, 100, 74, 'podgorsak', true, 1.0, 'Table 6.4, typical, given to whole numbers', 'info']],
      tpr: [[0.738, 'hrbacek2011', false, 0.006, 'early TrueBeam, abstract only']],
      of: [[6, 'max', 100, 0.956, 'kerns2016', true, 1.0], [15, 'max', 100, 1.032, 'kerns2016', true, 1.0], [20, 'max', 100, 1.053, 'kerns2016', true, 1.0], [30, 'max', 100, 1.077, 'kerns2016', true, 1.2]],
      oar: [[5, 'max', 40, 1.029, 'kerns2016', true, 0.02], [10, 'max', 40, 1.047, 'kerns2016', true, 0.02], [15, 'max', 40, 1.056, 'kerns2016', true, 0.02]],
    },
    tb10fff: {
      dm: [[10, 100, 2.21, 'beyer2013', true, 0.15, 'mean of three TrueBeams'], [40, 100, 1.99, 'beyer2013', true, 0.25], [10, 100, 2.36, 'wen2015', true, 0.3, 'Varian Edge; the same table gives 1.80 to 2.36 cm for other fields (scan noise)'], [10, 100, 2.3, 'xiao2015', true, 0.2, 'manufacturer-supplied value printed in the AAPM report']],
      pdd: wenRows(WEN.f10, [3, 10, 20, 40]).concat([[10, 10, 100, 70.9, 'beyer2013', true, 0.7, 'mean of three TrueBeams'], [10, 4, 100, 67.6, 'beyer2013', true, 0.7], [10, 40, 100, 73.2, 'beyer2013', true, 0.9],
        [5, 10, 100, 90.8, 'kerns2016', true, 0.8, 'median, TB-FFF class; field size not printed in the extract'], [10, 10, 100, 71.2, 'kerns2016', true, 0.8], [20, 10, 100, 43.0, 'kerns2016', true, 0.8],
        [10, 10, 100, 71.7, 'xiao2015', true, 1.2, 'manufacturer value printed in the AAPM report', 'info']]),
      tpr: [[0.705, 'beyer2013', true, 0.004, 'mean of three TrueBeams']],
      of: [[3, 5, 95, 0.920, 'beyer2013', true, 1.0], [4, 5, 95, 0.947, 'beyer2013', true, 1.0], [6, 5, 95, 0.974, 'beyer2013', true, 1.0], [8, 5, 95, 0.989, 'beyer2013', true, 1.0], [15, 5, 95, 1.018, 'beyer2013', true, 1.0], [20, 5, 95, 1.030, 'beyer2013', true, 1.0], [30, 5, 95, 1.043, 'beyer2013', true, 1.0], [40, 5, 95, 1.047, 'beyer2013', true, 1.0],
        [6, 'max', 100, 0.980, 'kerns2016', true, 1.0], [15, 'max', 100, 1.015, 'kerns2016', true, 1.0], [20, 'max', 100, 1.026, 'kerns2016', true, 1.0], [30, 'max', 100, 1.034, 'kerns2016', true, 1.2],
        [1, 5, 95, 0.731, 'wen2015', true, 3.0, 'Varian Edge; end value of a table, small-field detector'], [2, 10, 100, 0.845, 'feng2016', false, 3.0, 'depth not stated in the extract; taken as 10 cm', 'info'], [4, 10, 100, 0.921, 'feng2016', false, 2.0, 'depth not stated in the extract; taken as 10 cm', 'info'], [20, 10, 100, 1.049, 'feng2016', false, 1.5, 'depth not stated in the extract; taken as 10 cm', 'info']],
      pen: [[10, 10, 4.5, 'feng2016', true, 0.4, 'measured, 80%-20%'], [20, 10, 5.4, 'feng2016', true, 0.4], [40, 10, 6.6, 'feng2016', true, 0.6], [2, 10, 3.6, 'feng2016', true, 0.4], [4, 10, 3.9, 'feng2016', true, 0.4],
        [10, 10, 6.8, 'foster2014', true, 1.0, 'two TrueBeams; the paper\'s definition of the penumbra is not shown in the extract, so not compared', 'info'], [40, 10, 9.1, 'foster2014', true, 1.0, 'as above', 'info']],
      oar: [[5, 'max', 40, 0.823, 'kerns2016', true, 0.02], [10, 'max', 40, 0.632, 'kerns2016', true, 0.02], [15, 'max', 40, 0.497, 'kerns2016', true, 0.02], [10, 'max', 40, 0.60, 'xiao2015', true, 0.03, 'manufacturer-supplied; lower than the IROC-Houston median of 0.632 that the model follows (out of family, not fitted)', 'info']],
    },
    tb15x: {
      dm: [[10, 100, 2.78, 'beyer2013', true, 0.2, 'mean of three TrueBeams'], [4, 100, 2.83, 'beyer2013', true, 0.25], [40, 100, 2.02, 'beyer2013', true, 0.4]],
      pdd: [[10, 10, 100, 76.7, 'beyer2013', true, 0.7, 'mean of three TrueBeams'], [10, 4, 100, 74.9, 'beyer2013', true, 0.7], [10, 40, 100, 76.9, 'beyer2013', true, 0.9], [20, 10, 100, 49.8, 'beyer2013', false, 0.8, 'from TPR20,10 = 0.763 with the TRS-398 relation', 'info']],
      tpr: [[0.763, 'beyer2013', true, 0.004, 'mean of three TrueBeams']],
      of: [[3, 5, 95, 0.874, 'beyer2013', true, 1.2], [4, 5, 95, 0.914, 'beyer2013', true, 1.2], [6, 5, 95, 0.955, 'beyer2013', true, 1.0], [8, 5, 95, 0.981, 'beyer2013', true, 1.0], [15, 5, 95, 1.030, 'beyer2013', true, 1.0], [20, 5, 95, 1.049, 'beyer2013', true, 1.0], [30, 5, 95, 1.075, 'beyer2013', true, 1.0], [40, 5, 95, 1.083, 'beyer2013', true, 1.0]],
      pen: [[10, 2.8, 6.77, 'beyer2013', true, 0.3, 'mean of three TrueBeams'], [10, 10, 7.7, 'beyer2013', true, 0.3], [40, 2.8, 7.07, 'beyer2013', true, 0.3], [40, 10, 8.97, 'beyer2013', true, 0.3]],
    },
    hal6fff: {
      dm: [[10, 100, 1.3, 'pathak2021', true, 0.12, '10 x 10, Halcyon 2.0'], [10, 100, 1.26, 'gao2019', true, 0.12, '3D water scanner; the same paper gives 1.25 with an ion chamber array scanner and 1.20 in the planning system']],
      pdd: [[10, 10, 100, 62.8, 'pathak2021', true, 0.7, 'Table 5 average, SSD 100 cm'], [10, 5, 100, 58.73, 'pathak2021', true, 0.7, 'Table 5 average, SSD 100 cm']],
      tpr: [[0.6247, 'pathak2021', true, 0.004, 'Halcyon 2.0 average; individual machines 0.6232 to 0.6267']],
      pen: [[10, 10, 4.3, 'pathak2021', true, 0.7, 'mean of the four printed sides (in-line and cross-line); the paper\'s definition of the width is not stated in the notes, compared as 80%-20%'], [28, 10, 5.4, 'pathak2021', true, 0.8, 'mean of the four printed sides; definition as above']],
      of: [[28, 10, 90, 1.111, 'gao2019', true, 3.0, 'upper end of the printed range 0.801 to 1.111 (ion chamber array scanner), taken here as the 28 x 28 field; SSD 90 cm, 10 cm depth', 'info']],
    },
    vhd6x: {
      dm: [[10, 100, 1.5, 'narayanasamy2016', true, 0.15, '10 x 10, SSD 100 cm'], [10, 90, 1.5, 'meshram2016', true, 0.15, '15 mm; SSD 90 cm']],
      pdd: [[5, 10, 100, 87, 'narayanasamy2016', true, 0.6], [10, 10, 100, 67.8, 'narayanasamy2016', true, 0.6], [20, 10, 100, 39.5, 'narayanasamy2016', true, 0.6], [0.05, 10, 90, 27.2, 'meshram2016', true, 6, 'dose at 0.5 mm depth, the paper\'s surface-dose indicator; field size not stated in the notes, compared at 10 x 10 cm'],
        [10, 10, 90, 67.92, 'meshram2016', true, 1.0, '%dd(10)x as printed; the notes do not say at which SSD it was measured', 'info']],
      of: [[5, 10, 100, 0.906, 'saenz2016', true, 1.5, 'Scp'], [20, 10, 100, 1.096, 'saenz2016', true, 1.5, 'Scp'], [1, 10, 100, 0.69, 'narayanasamy2016', true, 4, 'lower end of the printed range 0.69 to 1.16, taken as the 1 x 1 field', 'info'], [40, 10, 100, 1.16, 'narayanasamy2016', true, 4, 'upper end of the printed range, taken as the 40 x 40 field', 'info']],
      pen: [[10, 10, 5.5, 'narayanasamy2016', true, 1.5, 'in-plane, average of the machine; definition not stated; Meshram 2016 gives larger values', 'info'], [10, 10, 7.6, 'narayanasamy2016', true, 1.5, 'cross-plane; definition not stated', 'info'], [10, 10, 8.4, 'meshram2016', true, 1.5, 'SSD 90 cm; definition not stated', 'info'], [10, 1.5, 6.65, 'meshram2016', true, 1.5, 'at dmax, SSD 90 cm; definition not stated', 'info'], [2, 10, 4.6, 'meshram2016', true, 1.5, 'definition not stated', 'info'], [20, 10, 9.5, 'meshram2016', true, 1.5, 'definition not stated', 'info']],
      flat: [[101.9, 'narayanasamy2016', true, 1, 'in-plane', 'in-plane'], [102.0, 'narayanasamy2016', true, 1, 'cross-plane', 'cross-plane']],
    },
    vhd6fff: {
      dm: [[10, 100, 1.8, 'narayanasamy2016', true, 0.2, '10 x 10, SSD 100 cm; the two papers differ by 1 mm'], [10, 90, 1.7, 'meshram2016', true, 0.2, '17 mm; SSD 90 cm'], [10, 100, 1.7, 'xiao2015', true, 0.2, 'manufacturer-supplied value printed in the AAPM report']],
      pdd: [[5, 10, 100, 87.4, 'narayanasamy2016', true, 0.6], [10, 10, 100, 67.6, 'narayanasamy2016', true, 0.6], [20, 10, 100, 39.3, 'narayanasamy2016', true, 0.6], [10, 10, 100, 67.5, 'xiao2015', true, 0.8, 'manufacturer value printed in the AAPM report'], [0.05, 10, 90, 27.5, 'meshram2016', true, 6, 'dose at 0.5 mm depth; field size not stated in the notes, compared at 10 x 10 cm'],
        [10, 10, 90, 68.43, 'meshram2016', true, 1.0, '%dd(10)x as printed; the notes do not say at which SSD it was measured', 'info']],
      of: [[5, 10, 100, 0.927, 'saenz2016', true, 1.5, 'Scp'], [20, 10, 100, 1.062, 'saenz2016', true, 1.5, 'Scp'], [1, 10, 100, 0.70, 'narayanasamy2016', true, 4, 'lower end of the printed range 0.7 to 1.09, taken as the 1 x 1 field', 'info'], [40, 10, 100, 1.09, 'narayanasamy2016', true, 4, 'upper end of the printed range, taken as the 40 x 40 field', 'info']],
      pen: [[10, 10, 5.1, 'narayanasamy2016', true, 1.5, 'in-plane; definition not stated', 'info'], [10, 10, 7.2, 'narayanasamy2016', true, 1.5, 'cross-plane; definition not stated', 'info'], [10, 10, 7.9, 'meshram2016', true, 1.5, 'SSD 90 cm; definition not stated', 'info'], [10, 1.8, 6.4, 'meshram2016', true, 1.5, 'at dmax, SSD 90 cm; definition not stated', 'info']],
      oar2: [[10, 10, 40, 90, 0.70, 'xiao2015', true, 0.03, 'manufacturer-supplied; the 40 x 40 field is defined at 90 cm SSD and 10 cm depth (table footnote)']],
      flat: [[105.7, 'narayanasamy2016', true, 1, 'in-plane', 'in-plane'], [106.5, 'narayanasamy2016', true, 1, 'cross-plane', 'cross-plane']],
    },
    vhd10x: {
      dm: [[10, 100, 2.1, 'narayanasamy2016', true, 0.15, '10 x 10, SSD 100 cm'], [10, 90, 2.2, 'meshram2016', true, 0.15, '22 mm; SSD 90 cm']],
      pdd: [[5, 10, 100, 90.8, 'narayanasamy2016', true, 0.6], [10, 10, 100, 72.8, 'narayanasamy2016', true, 0.6], [20, 10, 100, 45.7, 'narayanasamy2016', true, 0.6], [0.05, 10, 90, 22.0, 'meshram2016', true, 6, 'dose at 0.5 mm depth; field size not stated in the notes, compared at 10 x 10 cm'],
        [10, 10, 90, 72.95, 'meshram2016', true, 1.0, '%dd(10)x as printed; the notes do not say at which SSD it was measured', 'info']],
      of: [[5, 10, 100, 0.923, 'saenz2016', true, 1.5, 'Scp'], [20, 10, 100, 1.076, 'saenz2016', true, 1.5, 'Scp'], [1, 10, 100, 0.65, 'narayanasamy2016', true, 4, 'lower end of the printed range 0.65 to 1.12, taken as the 1 x 1 field', 'info'], [40, 10, 100, 1.12, 'narayanasamy2016', true, 4, 'upper end of the printed range, taken as the 40 x 40 field', 'info']],
      pen: [[10, 10, 5.6, 'narayanasamy2016', true, 1.5, 'in-plane; definition not stated', 'info'], [10, 10, 8.1, 'narayanasamy2016', true, 1.5, 'cross-plane; definition not stated', 'info'], [10, 10, 8.5, 'meshram2016', true, 1.5, 'SSD 90 cm; definition not stated', 'info'], [10, 2.2, 7.2, 'meshram2016', true, 1.5, 'at dmax, SSD 90 cm; definition not stated', 'info']],
      flat: [[101.6, 'narayanasamy2016', true, 1, 'in-plane', 'in-plane'], [102.2, 'narayanasamy2016', true, 1, 'cross-plane', 'cross-plane']],
    },
    vhd10fff: {
      dm: [[10, 100, 2.4, 'narayanasamy2016', true, 0.15, '10 x 10, SSD 100 cm'], [10, 90, 2.4, 'meshram2016', true, 0.15, '24 mm; SSD 90 cm'], [10, 100, 2.4, 'xiao2015', true, 0.2, 'manufacturer-supplied value printed in the AAPM report']],
      pdd: [[5, 10, 100, 91.9, 'narayanasamy2016', true, 0.6], [10, 10, 100, 72.9, 'narayanasamy2016', true, 0.6], [20, 10, 100, 45.0, 'narayanasamy2016', true, 0.6], [10, 10, 100, 73.0, 'xiao2015', true, 0.8, 'manufacturer value printed in the AAPM report'], [0.05, 10, 90, 23.9, 'meshram2016', true, 6, 'dose at 0.5 mm depth; field size not stated in the notes, compared at 10 x 10 cm'],
        [10, 10, 90, 73.24, 'meshram2016', true, 1.0, '%dd(10)x as printed; the notes do not say at which SSD it was measured', 'info']],
      of: [[5, 10, 100, 0.945, 'saenz2016', true, 1.5, 'Scp'], [20, 10, 100, 1.041, 'saenz2016', true, 1.5, 'Scp'], [1, 10, 100, 0.70, 'narayanasamy2016', true, 4, 'lower end of the printed range 0.7 to 1.06, taken as the 1 x 1 field', 'info'], [40, 10, 100, 1.06, 'narayanasamy2016', true, 4, 'upper end of the printed range, taken as the 40 x 40 field', 'info']],
      pen: [[10, 10, 5.8, 'narayanasamy2016', true, 1.5, 'in-plane; definition not stated', 'info'], [10, 10, 7.3, 'narayanasamy2016', true, 1.5, 'cross-plane; definition not stated', 'info'], [10, 10, 7.7, 'meshram2016', true, 1.5, 'SSD 90 cm; definition not stated', 'info'], [10, 2.4, 6.4, 'meshram2016', true, 1.5, 'at dmax, SSD 90 cm; definition not stated', 'info']],
      oar2: [[10, 10, 40, 90, 0.59, 'xiao2015', true, 0.03, 'manufacturer-supplied; the 40 x 40 field is defined at 90 cm SSD and 10 cm depth (table footnote)']],
      flat: [[106.7, 'narayanasamy2016', true, 1, 'in-plane', 'in-plane'], [106.8, 'narayanasamy2016', true, 1, 'cross-plane', 'cross-plane']],
    },
    vhd18x: {
      dm: [[10, 100, 3.0, 'narayanasamy2016', true, 0.2, '10 x 10, SSD 100 cm']],
      pdd: [[5, 10, 100, 95.4, 'narayanasamy2016', true, 0.6], [10, 10, 100, 78.3, 'narayanasamy2016', true, 0.6], [20, 10, 100, 51.7, 'narayanasamy2016', true, 0.6]],
      of: [[5, 10, 100, 0.935, 'saenz2016', true, 1.5, 'Scp'], [20, 10, 100, 1.062, 'saenz2016', true, 1.5, 'Scp'], [1, 10, 100, 0.6, 'narayanasamy2016', true, 4, 'lower end of the printed range 0.6 to 1.09, taken as the 1 x 1 field', 'info'], [40, 10, 100, 1.09, 'narayanasamy2016', true, 4, 'upper end of the printed range, taken as the 40 x 40 field', 'info']],
      pen: [[10, 10, 6.7, 'narayanasamy2016', true, 1.5, 'in-plane; definition not stated', 'info'], [10, 10, 8.0, 'narayanasamy2016', true, 1.5, 'cross-plane; definition not stated', 'info']],
      flat: [[102.0, 'narayanasamy2016', true, 1, 'in-plane', 'in-plane'], [102.2, 'narayanasamy2016', true, 1, 'cross-plane', 'cross-plane']],
    },
    uni7fff: {
      dm: [[9.3, 133.5, 1.3, 'woodings2021', true, 0.1, 'also 1.30 in the RadCalc model entry of Graves et al. 2019']],
      pdd: [[10, 9.30, 133.5, 70.1, 'woodings2021', true, 1.0, '10 x 10 cm at the isocentre, SSD 133.5 cm; the paper gives 70.1 cGy per 100 MU at the isocentre against 100 at dmax'], [0.2, 9.3, 133.5, 57, 'woodings2018', false, 6, 'abstract only'], [0, 9.3, 133.5, 36, 'woodings2018', false, 6, 'entrance surface dose, abstract only']],
      tpr: [[0.705, 'powers2022', true, 0.004, '0.703 at 0 T, 0.704 (Snyder), 0.705 (n = 4 at 1.5 T)']],
    },
  };
  // Tolerances: as in a_beams.js, the narrow (3 cm and under) and the wide (40 cm) fields are given 2.5% for output factors and 2 percentage points for depth doses
  for (const id of Object.keys(TARGETS)) {
    for (const r of TARGETS[id].of || []) if (r[0] <= 4 || r[0] >= 40) r[6] = Math.max(r[6], 2.5);
    for (const r of TARGETS[id].pdd || []) if (r[1] <= 3 || r[1] >= 40) r[6] = Math.max(r[6], 2.0);
  }

  // ---- the photon models: parameters ----------------------------------------------------------------------------------------------
  // Each named beam starts from the generic model of the same energy and kind (BASE) and is refitted by tools/bm_fit_machines.mjs to the values above.
  const BASE = { tb6x: 'x6', tb6fff: 'x6fff', tb10x: 'x10', tb10fff: 'x10fff', tb15x: 'x15', hal6fff: 'x6fff', vhd6x: 'x6', vhd6fff: 'x6fff', vhd10x: 'x10', vhd10fff: 'x10fff', vhd18x: 'x18', uni7fff: 'x7mrl' };
  const NAMES = { tb6x: 'TrueBeam 6 MV', tb6fff: 'TrueBeam 6 MV FFF', tb10x: 'TrueBeam 10 MV', tb10fff: 'TrueBeam 10 MV FFF', tb15x: 'TrueBeam 15 MV', hal6fff: 'Halcyon 6 MV FFF',
    vhd6x: 'Versa HD 6 MV', vhd6fff: 'Versa HD 6 MV FFF', vhd10x: 'Versa HD 10 MV', vhd10fff: 'Versa HD 10 MV FFF', vhd18x: 'Versa HD 18 MV', uni7fff: 'Unity 7 MV FFF at 1.5 T' };
  const MACH = { tb6x: 'truebeam', tb6fff: 'truebeam', tb10x: 'truebeam', tb10fff: 'truebeam', tb15x: 'truebeam', hal6fff: 'halcyon', vhd6x: 'versahd', vhd6fff: 'versahd', vhd10x: 'versahd', vhd10fff: 'versahd', vhd18x: 'versahd', uni7fff: 'unity' };
  // BEGIN MACHINE PARAMS (rewritten by tools/bm_fit_machines.mjs --write)
  const PARAMS = {
    tb6x: {id:'tb6x', name:'TrueBeam 6 MV', mv:6, ssd0:100, spectrum:'mv6', a:0.0367, w:0.81, mu:0.046254, nu:-0.000035208, ka:0.95292, lam1:0.43743, c10:0.35657, kc:0.16571, lamC:0.6, k1:0.054514, k2:0, so:0.25928, kz:0.19332, pen:{a:33.313, b:1.6672, c:0, kd0:0.36508, kd1:0.18261}, horn:{H:0.02, r0:6, p:2, Ld:25}, out:{tr:0.006, s:0.012}},
    tb6fff: {id:'tb6fff', name:'TrueBeam 6 MV FFF', mv:6, fff:{c:20, p:1.5, q:1, kr:0.90307, kf:0.012}, ssd0:100, spectrum:'fff6', a:0.0413, w:0.779, mu:0.055752, nu:-0.00015, ka:0.95289, lam1:0.47174, c10:0.45432, kc:0.29653, lamC:0.6, k1:0.020523, k2:0, so:0.2285, kz:0.02695, pen:{a:5.9473, b:0.43115, c:0.02854, kd0:1.2, kd1:0}, out:{tr:0.006, s:0.012}},
    tb10x: {id:'tb10x', name:'TrueBeam 10 MV', mv:10, ssd0:100, spectrum:'mv10', a:0.039, w:1.296, mu:0.03812, nu:-0.000083374, ka:0.93993, lam1:0.68069, c10:0.25982, kc:0.50295, lamC:0.7, k1:0.060186, k2:0, so:0.96631, kz:0.036669, pen:{a:36, b:1.7, c:0, kd0:0.2, kd1:0.14}, horn:{H:0.063304, r0:7.51, p:1.1467, Ld:25}, out:{tr:0.006, s:0.012}},
    tb10fff: {id:'tb10fff', name:'TrueBeam 10 MV FFF', mv:10, fff:{c:9.9385, p:1.5428, q:0.67115, kr:1, kf:0.012}, ssd0:100, spectrum:'fff10', a:0.0346, w:0.947, mu:0.041221, nu:-0.00008938, ka:0.71877, lam1:0.648, c10:0.095201, kc:1.2, lamC:0.7, k1:0.019707, k2:0, so:0.27357, kz:0.020709, pen:{a:11.128, b:0.97746, c:-0.0041319, kd0:1.2, kd1:0}, out:{tr:0.006, s:0.012}},
    tb15x: {id:'tb15x', name:'TrueBeam 15 MV', mv:15, ssd0:100, spectrum:'mv15', a:0.0356, w:1.348, mu:0.033729, nu:-0.000080595, ka:0.79983, lam1:0.87732, c10:0.21464, kc:0.97396, lamC:0.8, k1:0.054577, k2:0, so:0.64968, kz:3.2197e-10, pen:{a:52.233, b:0.7057, c:0, kd0:1.0811, kd1:0.078791}, horn:{H:0.07, r0:8, p:2, Ld:25}, out:{tr:0.006, s:0.012}},
    hal6fff: {id:'hal6fff', name:'Halcyon 6 MV FFF', mv:6, fff:{c:20, p:1.5, q:1, kr:0.90186, kf:0.012}, ssd0:100, spectrum:'fff6', a:0.0413, w:0.779, mu:0.056965, nu:-0.00015, ka:1.0529, lam1:0.4531, c10:0.45863, kc:0.3747, lamC:0.6, k1:0.021884, k2:0, so:0.21649, kz:0.037968, pen:{a:13.217, b:1.3268e-12, c:0.02854, kd0:1.2, kd1:0}, out:{tr:0.006, s:0.012}},
    vhd6x: {id:'vhd6x', name:'Versa HD 6 MV', mv:6, ssd0:100, spectrum:'mv6', a:0.0367, w:0.81, mu:0.043757, nu:-0.000023652, ka:0.98471, lam1:0.37758, c10:0.14949, kc:0.18873, lamC:0.6, k1:0.048673, k2:0, so:0.27275, kz:0.17474, pen:{a:33.313, b:1.6672, c:0, kd0:0.35124, kd1:0.18399}, horn:{H:0.02, r0:6, p:2, Ld:25}, out:{tr:0.006, s:0.012}},
    vhd6fff: {id:'vhd6fff', name:'Versa HD 6 MV FFF', mv:6, fff:{c:20, p:1.5, q:1, kr:1.2375, kf:0.012}, ssd0:100, spectrum:'fff6', a:0.0413, w:0.779, mu:0.04705, nu:-0.00011024, ka:0.94506, lam1:0.42376, c10:0.16335, kc:0.3747, lamC:0.6, k1:0.00076446, k2:0, so:0.21649, kz:0.037968, pen:{a:5.9473, b:0.43115, c:0.02854, kd0:1.2, kd1:0}, out:{tr:0.006, s:0.012}},
    vhd10x: {id:'vhd10x', name:'Versa HD 10 MV', mv:10, ssd0:100, spectrum:'mv10', a:0.039, w:1.296, mu:0.04007, nu:-0.00015, ka:0.93593, lam1:0.61192, c10:0.13006, kc:0.46705, lamC:0.7, k1:0.053399, k2:0, so:0.7, kz:0.01, pen:{a:36, b:1.7, c:0, kd0:0.2, kd1:0.14}, horn:{H:0.063305, r0:7.5067, p:1.1467, Ld:25}, out:{tr:0.006, s:0.012}},
    vhd10fff: {id:'vhd10fff', name:'Versa HD 10 MV FFF', mv:10, fff:{c:9.9374, p:1.5428, q:0.67114, kr:1.222, kf:0.012}, ssd0:100, spectrum:'fff10', a:0.0346, w:0.947, mu:0.036652, nu:-0.000021022, ka:0.75907, lam1:0.68364, c10:0.15175, kc:1.2, lamC:0.7, k1:0.011426, k2:0, so:0.26622, kz:0.026001, pen:{a:11.128, b:0.97744, c:-0.0041314, kd0:1.2, kd1:0}, out:{tr:0.006, s:0.012}},
    vhd18x: {id:'vhd18x', name:'Versa HD 18 MV', mv:18, ssd0:100, spectrum:'mv18', a:0.0378, w:1.64, mu:0.035267, nu:-0.00015, ka:0.94867, lam1:0.9635, c10:0.14562, kc:0.68446, lamC:0.9, k1:0.04901, k2:0, so:0.27273, kz:0.034906, pen:{a:42, b:1.4, c:0, kd0:1, kd1:0.08}, horn:{H:0.07, r0:8, p:2, Ld:25}, out:{tr:0.006, s:0.012}},
    uni7fff: {id:'uni7fff', name:'Unity 7 MV FFF at 1.5 T', mv:7, fff:{c:17, p:1.5, q:1, kr:1.2, kf:0.012}, sad:143.5, ssd0:133.5, B:1.5, spectrum:null, a:0.04, w:0.85, mu:0.04464, nu:-0.00015, ka:1, pb:1.2339, lam1:0.4051, c10:0.36158, kc:0.4, lamC:0.4, k1:0.01, k2:0, so:0.3, kz:0.02, pen:{a:21, b:0.9, c:0.02, kd0:1.2, kd1:0}, out:{tr:0.006, s:0.012}, shift:{d0:1.5, s0:0.1, k:0.0052}, asym:0.5},
  };
  // END MACHINE PARAMS
  machines.PARAMS = PARAMS; machines.BASE = BASE; machines.NAMES = NAMES; machines.targets = TARGETS;
  function paramsOf(id) {
    const q = clone(PARAMS[id] || BL.beams.PHOTON[BASE[id]]); q.id = id; q.name = NAMES[id]; delete q.machine; return q;
  }

  // ---- check rows ----------------------------------------------------------------------------------------------------------------------
  const noteOf = (r, i) => (typeof r[i] === 'string' && r[i] !== 'info' ? r[i] : '');
  const fmtDepth = z => Math.round(z * 10) + ' mm';
  function photonRows(id) {
    const T = TARGETS[id] || {}, rows = [], isI = r => r[r.length - 1] === 'info';
    const f2 = (s, ssd) => s + ' × ' + s + ' cm at the surface, SSD ' + ssd + ' cm';
    const push = (r, o) => { if (isI(r)) o.info = true; if (o.cite === 'wen2015' && !/Edge/.test(o.note || '')) o.note = (o.note ? o.note + '; ' : '') + 'Varian Edge'; rows.push(o); };
    for (const r of T.dm || []) push(r, { what: 'Depth of maximum dose', conditions: f2(r[0], r[1]), published: r[2], model: s => s.dmax(r[0]), unit: 'cm', cite: r[3], read: r[4], tol: r[5], note: noteOf(r, 6) });
    for (const r of T.pdd || []) push(r, { what: r[0] < 1 ? 'Dose at ' + fmtDepth(r[0]) + ' depth, % of maximum' : 'Percentage depth dose at ' + r[0] + ' cm', conditions: f2(r[1], r[2]), published: r[3], model: s => s.pdd(r[0], r[1], r[2]), unit: '%', cite: r[4], read: r[5], tol: r[6], note: noteOf(r, 7) });
    for (const r of T.tpr || []) push(r, { what: 'TPR20,10', conditions: '10 × 10 cm field at the point of measurement; the model’s own TPR curve', published: r[0], model: s => s.tpr(20, 10), unit: '', cite: r[1], read: r[2], tol: r[3], note: noteOf(r, 4) });
    for (const r of T.of || []) push(r, { what: r[1] === 'max' ? 'Output factor at the depth of maximum' : 'Output factor at ' + r[1] + ' cm depth', conditions: r[0] + ' × ' + r[0] + ' cm at the isocentre distance' + (r[1] === 'max' ? '' : ', SSD ' + r[2] + ' cm') + ', relative to 10 × 10 cm', published: r[3],
      model: s => (r[1] === 'max' ? s.scp(r[0]) : s.dose(0, 0, r[1], { fx: r[0], ssd: r[2] }) / s.dose(0, 0, r[1], { fx: 10, ssd: r[2] })), unit: '', cite: r[4], read: r[5], tol: +(r[3] * r[6] / 100).toFixed(4), note: noteOf(r, 7) });
    for (const r of T.pen || []) push(r, { what: 'Penumbra, 80% to 20%', conditions: r[0] + ' × ' + r[0] + ' cm field at ' + r[1] + ' cm depth', published: r[2], model: s => s.penumbra(r[1], r[0]), unit: 'mm', cite: r[3], read: r[4], tol: r[5], note: noteOf(r, 6) });
    for (const r of T.oar || []) push(r, { what: 'Dose ' + r[0] + ' cm off the axis, relative to the axis', conditions: r[2] + ' × ' + r[2] + ' cm field, at the depth of maximum', published: r[3], model: s => s.oar(r[0], s.dmax(r[2]), r[2], 100), unit: '', cite: r[4], read: r[5], tol: r[6], note: noteOf(r, 7) });
    for (const r of T.oar2 || []) push(r, { what: 'Dose ' + r[0] + ' cm off the axis, relative to the axis', conditions: r[2] + ' × ' + r[2] + ' cm field at the isocentre distance, ' + r[1] + ' cm depth, SSD ' + r[3] + ' cm', published: r[4], model: s => s.oar(r[0], r[1], r[2], r[3]), unit: '', cite: r[5], read: r[6], tol: r[7], note: noteOf(r, 8) });
    // flatness as printed in the paper (the definition is not given in the notes): shown with the model's max/min over the central 80% of a 10 x 10 cm field
    for (const r of T.flat || []) rows.push({ what: 'Flatness as printed, ' + r[5], conditions: '10 × 10 cm, 10 cm depth; definition not stated, compared with the maximum over the minimum of the central 80% of the profile, in %', published: r[0], unit: '%', cite: r[1], read: r[2], tol: r[3], info: true, note: r[4] && r[4] !== r[5] ? r[4] : '',
      model: s => { let mx = 0, mn = 9; for (let x = -4; x <= 4.001; x += 0.2) { const v = s.oar(x, 10, 10, 100); if (v > mx) mx = v; if (v < mn) mn = v; } return 100 * mx / mn; } });
    return rows;
  }
  function unityRows() {
    const R = (what, conditions, published, model, unit, cite, read, tol, note, info) => ({ what, conditions, published, model, unit, cite, read, tol, note: note || '', info: !!info });
    return [
      R('Crossline shift of the profile, 1 × 1 cm field', '15 mm depth', 1.0, s => 10 * s.shift(1.5), 'mm', 'roberts2021', true, 0.3, 'in the model the shift depends on depth only; the field-size dependence is not separated'),
      R('Crossline shift of the profile, 10 × 10 cm field', '150 mm depth', 1.7, s => 10 * s.shift(15), 'mm', 'roberts2021', true, 0.3),
      R('Crossline shift, mean over fields 1 × 1 to 57 × 22 cm', 'depth not stated in the abstract', 2.4, s => 10 * s.shift(10), 'mm', 'woodings2018', false, 0.3, 'abstract only; this figure and the two above were not reconciled', true),
      R('Difference between the two penumbra widths', '10 × 10 cm field', 1.0, s => s.asymmetryMm, 'mm', 'roberts2021', true, 0.2, 'which side is wider is not stated in the notes; the model puts the wider side at +x'),
      R('TPR10,5', '10 × 10 cm field', 0.858, s => 1 / s.tpr(5, 10), '', 'powers2022', true, 0.008),
      R('Penumbra, 20% to 80%, small fields', '10 cm depth; field size not stated, compared at 3 × 3 cm', 5.0, s => s.penumbra(10, 3), 'mm', 'woodings2018', false, 0.8, 'abstract only'),
    ];
  }
  const REFS_OF = {
    tb6x: ['beyer2013', 'kerns2016', 'xiao2015', 'podgorsak', 'hrbacek2011'],
    tb6fff: ['wen2015', 'xiao2015', 'hrbacek2011', 'feng2016', 'foster2014'],
    tb10x: ['kerns2016', 'podgorsak', 'hrbacek2011', 'narayanasamy2016'],
    tb10fff: ['beyer2013', 'wen2015', 'kerns2016', 'feng2016', 'foster2014', 'xiao2015'],
    tb15x: ['beyer2013'],
    hal6fff: ['pathak2021', 'gao2019'],
    vhd6x: ['narayanasamy2016', 'meshram2016', 'saenz2016'],
    vhd6fff: ['narayanasamy2016', 'meshram2016', 'saenz2016', 'xiao2015'],
    vhd10x: ['narayanasamy2016', 'meshram2016', 'saenz2016'],
    vhd10fff: ['narayanasamy2016', 'meshram2016', 'saenz2016', 'xiao2015'],
    vhd18x: ['narayanasamy2016', 'saenz2016'],
    uni7fff: ['powers2022', 'woodings2021', 'woodings2018', 'snyder2020', 'roberts2021'],
  };
  const MATCHED = {
    tb6x: 'Depth of maximum, depth doses at 10 cm and their change with field size (4 to 40 cm), TPR20,10, output factors at 5 cm depth and penumbra are fitted to published TrueBeam values (Beyer 2013, mean of three machines); the dose at 1 mm depth is quoted by an AAPM report from other papers; the depth doses at 5 and 20 cm, the horn and the out-of-field dose are typical (no TrueBeam table was read).',
    tb6fff: 'Depth doses at 5, 10, 20 and 30 cm and their change with field size and the off-axis ratio are fitted to published values for the 6 MV FFF beam measured on a Varian Edge (Wen 2015) and one manufacturer value printed by an AAPM report; penumbra and output factors follow Feng 2016 and Wen 2015. No TrueBeam table of 5 and 20 cm depth doses was found, so the Edge is the reference. The fall of the profile with depth and the out-of-field dose are typical.',
    tb10x: 'Depth doses, output factors and the horn at the depth of maximum are fitted to the IROC-Houston medians for flattened 10 MV TrueBeam-class machines (Kerns 2016); the depth of maximum is the IAEA handbook nominal value, no TrueBeam value was found; the penumbra, the change of depth dose with field size and the out-of-field dose are typical.',
    tb10fff: 'Depth doses (also at 30 cm), their change with field size, output factors, penumbra and the off-axis ratios at the depth of maximum are fitted to published 10 MV FFF measurements on TrueBeams (Beyer 2013, Kerns 2016, Feng 2016) and on a Varian Edge (Wen 2015); the fall of the profile with depth, the out-of-field dose and the small-field output (the sources disagree by about 3%) are typical.',
    tb15x: 'Depth of maximum, depth dose at 10 cm, TPR20,10, their change with field size, the output factors at 5 cm depth and the penumbra are fitted to Beyer 2013 (mean of three TrueBeams); the horn, the depth dose at 5 and 20 cm and the out-of-field dose are typical.',
    hal6fff: 'Depth of maximum, depth doses at 10 cm (10 x 10 and 5 x 5 cm), TPR20,10 and the penumbra at 10 cm depth are fitted to Halcyon 2.0 commissioning values (Pathak 2021, Gao 2019). No Halcyon table of depth doses at 5 and 20 cm, of output factors or of profiles was found: the profile shape, the output factors and the depth dependence of the penumbra are typical and follow the 6 MV FFF TrueBeam-family model.',
    vhd6x: 'Depth of maximum, depth doses at 5, 10 and 20 cm (Narayanasamy 2016), the dose at 0.5 mm (Meshram 2016) and the output factors at 10 cm depth for 5 and 20 cm fields (Saenz 2016) are fitted to Versa HD commissioning values. The penumbra is typical: the two papers give different widths with undefined definitions, and they are shown for information; the horn is typical, the printed flatness is shown for information.',
    vhd6fff: 'Depth of maximum, depth doses at 5, 10 and 20 cm (Narayanasamy 2016, with the manufacturer value of an AAPM report), the dose at 0.5 mm (Meshram 2016), output factors at 10 cm depth (Saenz 2016) and the off-axis ratio 10 cm from the axis (manufacturer value, AAPM report) are fitted. The penumbra is typical (two papers disagree and give no definition) and the fall of the profile with depth is typical. Elekta’s dose rate for this mode is given as 1400 and as 2000 MU/min by two sources: both are listed.',
    vhd10x: 'Depth of maximum, depth doses at 5, 10 and 20 cm (Narayanasamy 2016), the dose at 0.5 mm (Meshram 2016) and the output factors at 10 cm depth (Saenz 2016) are fitted to Versa HD commissioning values. The penumbra and the horn are typical (the papers’ penumbra widths and flatness have no stated definition and are shown for information).',
    vhd10fff: 'Depth of maximum, depth doses at 5, 10 and 20 cm (Narayanasamy 2016, with the manufacturer value of an AAPM report), the dose at 0.5 mm (Meshram 2016), output factors at 10 cm depth (Saenz 2016) and the off-axis ratio 10 cm from the axis (manufacturer value, AAPM report) are fitted. The penumbra and the fall of the profile with depth are typical.',
    vhd18x: 'Depth of maximum and depth doses at 5, 10 and 20 cm (Narayanasamy 2016) and output factors at 10 cm depth (Saenz 2016) are fitted to Versa HD commissioning values; no TPR20,10, penumbra or profile table was read, so the penumbra, the horn and the out-of-field dose are typical.',
    uni7fff: 'TPR20,10 (0.705), depth of maximum (1.3 cm), the 10 cm dose (70.1%), the entrance dose, and the crossline shift and penumbra difference in the 1.5 T field are matched to published MR-linac papers (Woodings 2018 and 2021, Snyder 2020, Powers 2022, Roberts 2021); the depth doses at 5 and 20 cm, output factors, penumbra and profile shape were not readable as tables and are typical.',
  };
  const EDGE = { tb6fff: 'Varian Edge (Wen 2015)', tb10fff: 'TrueBeams (Beyer 2013, Kerns 2016, Feng 2016) and a Varian Edge (Wen 2015)' };
  function finishPhoton(id) {
    const p = paramsOf(id), m = BL.beams.makePhoton(p), mach = MACH[id];
    m.machine = mach; m.machineId = mach; m.vendor = mach === 'versahd' ? 'Elekta' : mach === 'unity' ? 'Elekta' : 'Varian';
    m.matched = MATCHED[id]; m.refs = REFS_OF[id].slice(); m.asymmetryMm = p.asym ? 2 * p.asym : 0;
    if (EDGE[id]) m.dataFrom = EDGE[id];
    m.quality.dd10x = m.pdd(10, 10 * p.ssd0 / (p.sad || 100), p.ssd0);
    m.check = id === 'uni7fff' ? photonRows(id).concat(unityRows()) : photonRows(id);
    return BL.beams.add(m);
  }

  // ---- electrons -------------------------------------------------------------------------------------------------------------------------
  // Versa HD, 10 x 10 cm applicator, SSD 100 cm (Narayanasamy 2016, Table 4): depths in cm, D90 D80 D50 are dose depths, R50 is the ionisation depth the paper uses for E0.
  const VHD_E = {
    vhd6e: { mev: 6, dmax: 1.2, r90: 1.7, r80: 1.9, r50: 2.4, rp: 3.0, ds: 79.8, dx: 0.9, R50: 2.3, E0: 5.4, pen: [11.2, 10.9] },
    vhd9e: { mev: 9, dmax: 1.8, r90: 2.6, r80: 2.9, r50: 3.4, rp: 4.3, ds: 83.5, dx: 1.3, R50: 3.4, E0: 8.0, pen: [10.4, 10.0] },
    vhd12e: { mev: 12, dmax: 2.4, r90: 3.5, r80: 3.8, r50: 4.6, rp: 5.6, ds: 87.0, dx: 2.2, R50: 4.5, E0: 10.6, pen: [10.1, 9.9] },
    vhd15e: { mev: 15, dmax: 2.6, r90: 4.4, r80: 4.9, r50: 5.8, rp: 7.1, ds: 91.0, dx: 3.7, R50: 5.8, E0: 13.4, pen: [10.4, 10.1] },
  };
  // Clinac 21EX, 10 x 10 cm cone, SSD 100 cm, mean of four machines (Hu 2008, Table 1; depths in cm). R100, Rp, surface dose and bremsstrahlung are not tabulated there:
  // r100 is typical, ds and dx are interpolated between the two values the text gives (about 75% and about 90% surface dose at 6 and 20 MeV; 5 to 6% bremsstrahlung at 20 MeV)
  // and the Versa HD bremsstrahlung values, and rp is set typically 0.2 cm beyond the published R10 (not given in the paper).
  const C21_E = {
    c21e6: { mev: 6, r100: 1.2, r90: 1.84, r80: 2.03, r50: 2.40, r10: 2.93, rp: 3.13, a15: [1.84, 2.02, 2.40, 2.93], ds: 75, tail: 0.9 },
    c21e9: { mev: 9, r100: 1.8, r90: 2.84, r80: 3.10, r50: 3.63, r10: 4.37, rp: 4.57, a15: [2.85, 3.10, 3.63, 4.37], ds: 79.5, tail: 1.3 },
    c21e12: { mev: 12, r100: 2.4, r90: 3.97, r80: 4.33, r50: 5.05, r10: 6.06, rp: 6.26, a15: [3.97, 4.34, 5.06, 6.06], ds: 83.8, tail: 2.2 },
    c21e16: { mev: 16, r100: 2.8, r90: 5.12, r80: 5.66, r50: 6.67, r10: 8.06, rp: 8.26, a15: [5.15, 5.68, 6.68, 8.07], ds: 87.9, tail: 3.7 },
    c21e20: { mev: 20, r100: 2.6, r90: 5.90, r80: 6.85, r50: 8.37, r10: 10.35, rp: 10.55, a15: [6.01, 6.93, 8.41, 10.40], ds: 90, tail: 5.5 },
  };
  const E_VENDOR = { vhd: ['versahd', 'Elekta'], c21: ['clinac21ex', 'Varian'] };
  function eRows(kind, id, e, m) {
    const rows = [], cond = '10 × 10 cm applicator, SSD 100 cm';
    const R = (what, conditions, published, model, unit, tol, cite, read, note, info) => rows.push({ what, conditions, published, model, unit, tol, cite, read, note: note || '', info: !!info });
    const dAt = lvl => s => BL.beams.depthAt(s, lvl);
    if (kind === 'vhd') {
      const c = 'narayanasamy2016', n = 'Versa HD, Table 4 of the paper';
      R('Depth of the maximum, R100', cond, e.dmax, s => s.dmax(10), 'cm', 0.25, c, true, n);
      R('D90, depth of the 90% dose', cond, e.r90, dAt(90), 'cm', 0.1, c, true, n); R('D80, depth of the 80% dose', cond, e.r80, dAt(80), 'cm', 0.1, c, true, n); R('D50, depth of the 50% dose', cond, e.r50, dAt(50), 'cm', 0.1, c, true, n);
      R('Practical range Rp (tangent at the steepest fall meets the bremsstrahlung level)', cond, e.rp, s => BL.beams.rpTangent(s), 'cm', 0.15, c, true, n);
      R('Dose at the surface', cond, e.ds, s => s.pdd(0, 10, 100), '%', 1.5, c, true, n);
      R('Dose at Rp + 2 cm (bremsstrahlung)', cond, e.dx, s => s.pdd(s.quality.Rp + 2, 10, 100), '%', 0.5, c, true, n);
      R('Mean energy at the surface E0', cond, e.E0, s => s.quality.E0, 'MeV', 0.25, c, true, 'the paper’s E0 is 2.33 times its ionisation R50 (' + e.R50 + ' cm); the model uses its D50, so the two differ by up to 0.2 MeV');
      R('Penumbra at half of R90, in-plane', '20 × 20 cm applicator; the definition of the width is not stated in the notes', e.pen[0], s => s.penumbra(0.5 * e.r90), 'mm', 2.5, c, true, 'the model’s penumbra is the same for every applicator and both directions');
      R('Penumbra at half of R90, cross-plane', '20 × 20 cm applicator; as above', e.pen[1], s => s.penumbra(0.5 * e.r90), 'mm', 2.5, c, true, 'as above');
    } else {
      const c = 'hu2008', n = 'Clinac 21EX, mean of four machines';
      R('R90, depth of the 90% dose', cond, e.r90, dAt(90), 'cm', 0.1, c, true, n); R('R80, depth of the 80% dose', cond, e.r80, dAt(80), 'cm', 0.1, c, true, n); R('R50, depth of the 50% dose', cond, e.r50, dAt(50), 'cm', 0.1, c, true, n);
      R('R10, depth of the 10% dose', cond, e.r10, dAt(10), 'cm', 0.1, c, true, n);
      const dA15 = lvl => s => BL.beams.depthAt(s, lvl, 15), n15 = 'Clinac 21EX, mean of four machines, 15 × 15 cm cone';
      const i15 = e.mev === 20, m15 = n15 + (i15 ? '; the model’s typical estimate of lateral loss makes R90 and R50 of a larger field deeper than measured at this energy' : '');
      R('R90, depth of the 90% dose', '15 × 15 cm cone, SSD 100 cm', e.a15[0], dA15(90), 'cm', 0.15, c, true, m15, i15); R('R80, depth of the 80% dose', '15 × 15 cm cone, SSD 100 cm', e.a15[1], dA15(80), 'cm', 0.15, c, true, m15, i15);
      R('R50, depth of the 50% dose', '15 × 15 cm cone, SSD 100 cm', e.a15[2], dA15(50), 'cm', 0.15, c, true, m15, i15); R('R10, depth of the 10% dose', '15 × 15 cm cone, SSD 100 cm', e.a15[3], dA15(10), 'cm', 0.15, c, true, m15, i15);
      if (e.mev === 20) {
        const o6 = [5.45, 6.41, 8.12], o25 = [6.10, 6.99, 8.47], nn = 'Clinac 21EX, mean of four machines; the model changes with the cone only through its typical estimate of the lateral loss of small fields, which overstates it for the 6 cm cone';
        [[90, 0], [80, 1], [50, 2]].forEach(([l, i]) => { R('R' + l + ', depth of the ' + l + '% dose', '6 × 6 cm cone, SSD 100 cm', o6[i], s => BL.beams.depthAt(s, l, 6), 'cm', 0.3, c, true, nn, true); R('R' + l + ', depth of the ' + l + '% dose', '25 × 25 cm cone, SSD 100 cm', o25[i], s => BL.beams.depthAt(s, l, 25), 'cm', 0.3, c, true, nn, true); });
      }
      if (e.mev === 6) R('Dose at the surface', cond, 75, s => s.pdd(0, 10, 100), '%', 3, c, true, 'the text says about 75% at 6 MeV (a figure value)');
      if (e.mev === 20) { R('Dose at the surface', cond, 90, s => s.pdd(0, 10, 100), '%', 3, c, true, 'the text says about 90% at 20 MeV (a figure value)'); R('Dose at Rp + 2 cm (bremsstrahlung)', cond, 5.5, s => s.pdd(s.quality.Rp + 2, 10, 100), '%', 1.0, c, true, 'the text says 5 to 6% at 20 MeV'); }
    }
    return rows;
  }
  function finishElectron(id, kind, e) {
    const vhd = kind === 'vhd', V = E_VENDOR[kind];
    const p = { id, name: (vhd ? 'Versa HD ' : 'Clinac 21EX ') + e.mev + ' MeV electrons', mev: e.mev, r100: vhd ? e.dmax : e.r100, r90: e.r90, r80: e.r80, r50: e.r50, rp: e.rp, ds: e.ds, tail: vhd ? e.dx : e.tail };
    const m = BL.beams.makeElectron(p);
    m.machine = V[0]; m.machineId = V[0]; m.vendor = V[1]; m.refs = vhd ? ['narayanasamy2016', 'podgorsak'] : ['hu2008', 'xiao2015', 'podgorsak'];
    m.matched = vhd ? 'R100, R90, R80, R50, Rp, surface dose and bremsstrahlung level are matched to the Versa HD table of a commissioning paper (Narayanasamy 2016) for the 10 × 10 cm applicator; the penumbra follows its 20 × 20 cm applicator values within about 1 mm, and the lateral loss of small fields and the shape between the tabulated points are typical.'
      : 'R90, R80, R50 and R10 are matched to the mean of four Clinac 21EX machines (Hu 2008) for the 10 × 10 cm cone (and checked for the 15 × 15 cm cone); the practical range is not given there and is set typically 0.2 cm beyond the published R10' + (e.mev === 6 ? ', and the surface dose to the value the text gives (about 75%)' : e.mev === 20 ? ', the surface dose and the bremsstrahlung level to the values the text gives (about 90% and 5 to 6%)' : '') + '; the depth of maximum, the' + (e.mev === 6 || e.mev === 20 ? ' remaining' : '') + ' surface dose and bremsstrahlung level are typical (interpolated, not measured values for this energy), and the lateral loss of small fields and the penumbra are typical.';
    m.check = eRows(kind, id, e, m);
    return BL.beams.add(m);
  }
  machines.electronData = { vhd: VHD_E, c21: C21_E };

  // ---- the machine records ----------------------------------------------------------------------------------------------------------------
  const F = (item, value, src, status, extra) => Object.assign({ item, value, src: [].concat(src), status }, extra || {});
  const DR = (max, unit, src, extra) => Object.assign({ max, unit, src: [].concat(src) }, extra || {});
  const MA = 'Ma 2025 is a teaching handout; its statement is made about the manufacturer’s linacs in general, not about this model.';
  function registerMachines() {
    machines.add({
      id: 'truebeam', vendor: 'Varian', model: 'TrueBeam', platform: 'C-arm', sad: 100, sadNote: 'the measurements in the papers read were taken at 100 cm; no paper read states it as a specification',
      beams: ['tb6x', 'tb6fff', 'tb10x', 'tb10fff', 'tb15x'],
      design: [
        F('Head geometry', 'The manufacturer does not release the head geometry; it distributes phase-space files of the FFF beams scored just upstream of the jaws.', 'rodriguez2015', 'read'),
        F('Relation to the Clinac 2100', 'Information from the manufacturer reveals large similarities between the TrueBeam and the Clinac 2100 downstream of the jaws.', 'rodriguez2015', 'read'),
        F('FFF production', 'The FFF beams have no flattening filter; a Monte Carlo model of the 6 MV FFF beam put a thin bronze (70% copper, 30% zinc) filter, and of the 10 MV FFF beam a tantalum one, in its place, and states that simply removing the filter of a Clinac 2100 is not enough.', 'rodriguez2015', 'model', { note: 'an inferred model, not a manufacturer drawing' }),
        F('Energies with and without a flattening filter', 'Flattened 6, 10 and 15 MV and FFF 6 and 10 MV are the beams modelled here.', ['beyer2013', 'rodriguez2015'], 'read'),
        F('RF source', 'Klystron (stated for Varian linacs in general; also read for the retired Clinac 2100C).', ['ma2025', 'garty2022'], 'handout', { applies: 'vendor level', note: MA }),
        F('Bending system', '270 degree bending magnet (stated for Varian linacs in general; also read for a Clinac head).', ['ma2025', 'garty2022'], 'handout', { applies: 'vendor level', note: MA }),
        F('Electron gun', 'Triode gun (stated for Varian linacs in general).', 'ma2025', 'handout', { applies: 'vendor level', note: MA }),
        F('Treatment head', 'Target, primary collimator, flattening filter (or none in an FFF mode), two dual transmission monitor chambers, jaws and MLC; each photon beam has its own target and flattening-filter combination.', 'ma2025', 'handout', { applies: 'any linac' }),
        F('Monitor chamber', 'Two separately sealed ionisation chambers with independent circuits, between the flattening filter or scattering foil and the jaws.', 'ma2025', 'handout', { applies: 'any linac' }),
        F('MLC position', 'The multileaf collimator is a tertiary collimator below the lower jaws.', 'ma2025', 'handout', { applies: 'vendor level' }),
      ],
      mlc: {
        model: 'Millennium 120', leaves: 120, widthAtIso: 0.5, endShape: 'rounded', endRadius: 8, transmission: 1.36, dlg: null, tongueGroove: 'interlocking tongue and groove', maxSpeed: 2.5, interdigitation: null,
        pairs: '40 pairs of 0.5 cm and 20 pairs of 1 cm at the isocentre (central 20 cm and outer 20 cm); largest field 40 × 40 cm', thickness: 6.5, thicknessUnit: 'cm', sourceToLeafDistance: 51.0,
        transmissionNote: 'nominal 1.36% (Lim 2019); about 1.5% in the text of Li 2018',
        dlgNote: 'no physical dosimetric leaf gap of a Millennium 120 on a TrueBeam was read; the test-field settings of a treatment planning system on other machines are not given here',
        cite: { model: 'li2018', leaves: 'yao2015', widthAtIso: 'li2018', endShape: 'hernandez2022', endRadius: 'hernandez2022', transmission: 'lim2019', tongueGroove: 'hernandez2022', maxSpeed: 'li2018', pairs: 'yao2015', thickness: 'hernandez2022', sourceToLeafDistance: 'hernandez2022' },
        source: ['li2018', 'yao2015', 'hernandez2022', 'lim2019'],
        alternative: { model: 'HD120', leaves: 120, widthAtIso: 0.25, endShape: 'rounded', endRadius: 16, transmission: 1.3, dlg: 0.6, tongueGroove: 'interlocking tongue and groove', maxSpeed: null, interdigitation: null, pairs: '32 pairs of 0.25 cm (central) and 28 pairs of 0.5 cm (outer); largest field 22 × 40 cm', thickness: 6.75, thicknessUnit: 'cm',
          dlgNote: 'optimal setting of a planning system found from test fields at 6 MV on a TrueBeam STx (0.3 mm by extrapolation), a TPS setting and not a physical constant', source: ['yao2015', 'hernandez2022'], cite: { model: 'yao2015', leaves: 'yao2015', widthAtIso: 'yao2015', endShape: 'yao2015', endRadius: 'hernandez2022', transmission: 'yao2015', dlg: 'yao2015', tongueGroove: 'yao2015', pairs: 'yao2015', thickness: 'hernandez2022' } },
      },
      doseRates: {
        '6 MV FFF': DR(1400, 'MU/min', ['kalantzis2012', 'paliwal2016'], { range: '600 to 1400 MU/min in practice', manufacturerCgyPerMin: 1400, manufacturerSrc: 'xiao2015', dosePerPulseCgy: 0.08 }),
        '10 MV FFF': DR(2400, 'MU/min', ['kalantzis2012', 'paliwal2016'], { range: '600 to 2400 MU/min in practice', manufacturerCgyPerMin: 2400, manufacturerSrc: 'xiao2015', dosePerPulseCgy: 0.13 }),
      },
      imaging: [],
      refs: ['rodriguez2015', 'beyer2013', 'kerns2016', 'wen2015', 'feng2016', 'xiao2015', 'ma2025', 'garty2022', 'li2018', 'yao2015', 'hernandez2022', 'lim2019', 'kalantzis2012', 'paliwal2016', 'hrbacek2011', 'foster2014'],
      gaps: ['waveguide type', 'RF frequency', 'target and flattening-filter drawings', 'pulse repetition frequency', 'imaging systems', 'dose rates of the flattened beams'],
      notes: 'The flattened beams are matched to TrueBeam measurements (Beyer 2013, Kerns 2016); the FFF beams to Edge measurements (Wen 2015) and TrueBeam values (Beyer, Kerns, Feng); the architecture facts are few because the manufacturer does not publish the head, and the profiles and out-of-field dose are typical.',
    });
    machines.add({
      id: 'halcyon', vendor: 'Varian', model: 'Halcyon', platform: 'ring gantry', sad: 100, sadNote: 'isocentre 100 cm from the source (Saini 2021)',
      beams: ['hal6fff'],
      design: [
        F('Beam', 'A single 6 MV flattening-filter-free photon beam.', ['gao2019', 'saini2021', 'pathak2021'], 'read'),
        F('Bending system', 'Ring-mounted gantry with no bending magnet and a beam stopper opposite the source.', 'pathak2021', 'read'),
        F('Gantry', 'Closed ring in a carbon-fibre bore; rotation 12 degrees per second (4 rpm).', ['pathak2021', 'saini2021'], 'read'),
        F('Collimation', 'No jaws: the MLC is the only beam-shaping component; the primary and secondary collimators are fixed. Largest field 28 × 28 cm at the isocentre.', ['lim2019', 'gao2019'], 'read'),
        F('FFF production', 'Unflattened beam (an FFF beam is produced without a flattening filter; unflattened beams are also used on other machines).', 'ma2025', 'handout', { applies: 'general statement', note: MA }),
        F('Head leakage', 'In the patient plane maximum 0.01% and average 0.004%; elsewhere maximum 0.11% and average 0.02%.', 'pathak2021', 'read'),
        F('Calibration', '1.00 cGy per MU at dmax and 100 cm SSD.', ['gao2019', 'pathak2021'], 'read'),
      ],
      mlc: {
        model: 'dual-layer MLC', leaves: 114, widthAtIso: 1.0, endShape: 'rounded, truncated pie shape focused on the target', endRadius: 23.4, transmission: 0.01, dlg: 0.96, tongueGroove: 'stepped; measured under-dosing at a tongue and groove 10.7% on average', maxSpeed: 5.0, interdigitation: null,
        layers: 'distal layer 28 leaves per bank (56), proximal layer 29 per bank (58); the layers are staggered by 0.5 cm, giving 0.5 cm effective resolution', height: 7.7, heightUnit: 'cm', material: '95% tungsten with a step edge', overtravel: 14, overtravelUnit: 'cm',
        transmissionNote: 'both layers together: 0.01% nominal (Lim 2019), average 0.01% and maximum 0.03% measured (Pathak 2021); one layer alone 0.47% nominal',
        dlgNote: 'combined 0.964 mm from CC13 measurements in the abstract of Kim 2019; the same paper gives 1.05 to 1.11 mm with a detector array (table layout ambiguous) and 1 mm as the single planning-system value',
        cite: { model: 'lim2019', leaves: 'lim2019', widthAtIso: 'lim2019', endShape: 'lim2019', endRadius: 'lim2019', transmission: 'lim2019', dlg: 'kim2019', tongueGroove: 'kim2019', maxSpeed: 'lim2019', layers: 'lim2019', height: 'saini2021', material: 'lim2019', overtravel: 'lim2019' },
        source: ['lim2019', 'saini2021', 'kim2019', 'pathak2021'],
      },
      doseRates: { '6 MV FFF': DR(800, 'MU/min', ['pathak2021', 'saini2021'], { note: 'at 100 cm SSD; nominal 800 cGy/min at dmax of 1.3 cm' }) },
      imaging: [
        F('MV imager', 'Megavoltage imager 154 cm from the source.', ['pathak2021', 'lim2019'], 'read'),
        F('Cone-beam CT', 'MV cone-beam CT and kV cone-beam CT; the CBCT length is limited to 28 cm with a 50 cm field of view; the first version had MV imaging only and version 2.0 added kV.', ['pathak2021', 'gao2019'], 'read'),
      ],
      refs: ['pathak2021', 'gao2019', 'lim2019', 'kim2019', 'saini2021', 'ma2025'],
      gaps: ['waveguide type', 'RF source and frequency', 'electron gun', 'target and monitor chamber', 'pulse repetition frequency', 'depth doses at 5 and 20 cm', 'output factor table', 'off-axis profiles'],
      notes: 'Matched to Halcyon 2.0 commissioning values at 10 cm depth, TPR20,10, dmax and penumbra; the output factors, the profile shape and the depth doses at 5 and 20 cm were not published as numbers in the papers read and are typical.',
    });
    machines.add({
      id: 'clinac21ex', vendor: 'Varian', model: 'Clinac 21EX', platform: 'C-arm', sad: 100, sadNote: 'the electron measurements in Hu 2008 are at SSD 100 cm; the isocentre distance is not stated in the papers read',
      beams: ['c21e6', 'c21e9', 'c21e12', 'c21e16', 'c21e20'],
      design: [
        F('RF source', 'Klystron (read for the retired Clinac 2100C, a related model).', ['garty2022', 'tan2025'], 'read', { applies: 'Clinac 2100C' }),
        F('Accelerating structure', 'Standing-wave design (read for the retired Clinac 2100C).', 'tan2025', 'read', { applies: 'Clinac 2100C' }),
        F('Bending system', '270 degree bending magnet in the Clinac head.', ['garty2022', 'ma2025'], 'read', { applies: 'Clinac 2100C' }),
        F('Electron gun', 'Triode gun (stated for Varian linacs in general).', 'ma2025', 'handout', { applies: 'vendor level', note: MA }),
        F('Monitor chamber', 'Two separately sealed ionisation chambers with independent circuits.', 'ma2025', 'handout', { applies: 'any linac' }),
        F('Electron energies measured', 'Nominal 6, 9, 12, 16 and 20 MeV, on four machines.', 'hu2008', 'read'),
      ],
      mlc: {
        model: 'Millennium 120', leaves: 120, widthAtIso: 0.5, endShape: 'rounded', endRadius: 8, transmission: 1.4, dlg: null, tongueGroove: 'interlocking tongue and groove', maxSpeed: 2.5, interdigitation: null,
        pairs: '40 pairs of 0.5 cm and 20 pairs of 1 cm at the isocentre; largest field 40 × 40 cm',
        transmissionNote: '1.4% at 6 MV from a test-field study on a Clinac 21EX',
        dlgNote: 'a test-field study found 2.5 mm (2.3 mm on two other Clinac machines; 1.8 mm by extrapolation) as the optimal setting of a planning system at 6 MV, a TPS setting and not a physical constant',
        cite: { model: 'yao2015', leaves: 'yao2015', widthAtIso: 'yao2015', endShape: 'yao2015', endRadius: 'hernandez2022', transmission: 'yao2015', tongueGroove: 'hernandez2022', maxSpeed: 'li2018', pairs: 'yao2015' },
        source: ['yao2015', 'hernandez2022', 'li2018'],
      },
      doseRates: {}, imaging: [],
      refs: ['hu2008', 'garty2022', 'tan2025', 'ma2025', 'yao2015', 'hernandez2022', 'li2018', 'xiao2015', 'narayanasamy2016', 'podgorsak'],
      gaps: ['waveguide length and RF frequency', 'imaging systems', 'clinical dose rate', 'electron depth of maximum, practical range, surface dose and bremsstrahlung at each energy (only partly in text and figures)'],
      notes: 'The electron beams are matched to the mean depth doses of four Clinac 21EX machines (Hu 2008) at R90, R80, R50 and R10; the depth of maximum and the surface and bremsstrahlung levels of most energies are typical, and the machine facts partly come from a retired Clinac 2100C.',
    });
    machines.add({
      id: 'versahd', vendor: 'Elekta', model: 'Versa HD', platform: 'C-arm', sad: 100, sadNote: 'measurements in the papers read are at 100 cm; not read as a specification',
      beams: ['vhd6x', 'vhd6fff', 'vhd10x', 'vhd10fff', 'vhd18x', 'vhd6e', 'vhd9e', 'vhd12e', 'vhd15e'],
      design: [
        F('RF source', 'Magnetron (stated for Elekta linacs in general).', 'ma2025', 'handout', { applies: 'vendor level', note: MA }),
        F('Electron gun', 'Diode gun (stated for Elekta linacs in general).', 'ma2025', 'handout', { applies: 'vendor level', note: MA }),
        F('Bending system', '112.5 degree slalom bending magnet (stated for the current Elekta machines).', 'ma2025', 'handout', { applies: 'vendor level', note: MA }),
        F('Accelerating structure', 'Travelling-wave waveguide, inferred from the handout’s statement about the slalom magnet and the current Elekta machines.', 'ma2025', 'inferred', { applies: 'vendor level' }),
        F('Target', 'In a Monte Carlo model of the 6 MV Elekta Synergy built from vendor information: a thin tungsten and rhenium disc about 0.9 mm thick, with the remaining primary electrons absorbed in a graphite absorber inside the target.', 'tayalati2013', 'derived', { applies: 'Elekta Synergy 6 MV, not the Versa HD' }),
        F('Primary collimator and flattening filter', 'Same model: primary collimator of tungsten alloy about 10.1 cm high just below the target, and a stainless-steel flattening filter.', 'tayalati2013', 'derived', { applies: 'Elekta Synergy 6 MV, not the Versa HD' }),
        F('Monitor chamber', 'Transmission chambers for dose control, with a thin Mylar mirror below the dose monitor (same model).', 'tayalati2013', 'derived', { applies: 'Elekta Synergy 6 MV, not the Versa HD' }),
        F('FFF production', 'The FFF beams use an independent energy set from the flattened beams and the flattening filter is removed.', 'saenz2016', 'read'),
        F('Collimation', 'Agility head: the MLC replaces the jaws in one direction and a diaphragm sets the other; there are no backup jaws or diaphragms. Largest field 40 × 40 cm.', ['narayanasamy2016', 'bedford2013', 'saenz2016'], 'read'),
        F('Photon and electron energies', 'Photons 6, 6 FFF, 10, 10 FFF and 18 MV; electrons 4, 6, 8, 9, 12 and 15 MeV, of which 6, 9, 12 and 15 MeV were commissioned.', 'narayanasamy2016', 'read'),
        F('Leaf position tracking', 'An optical tracking system.', 'narayanasamy2016', 'read'),
        F('Mean electron energy on the target, FFF modes', 'About 7 MeV (6 MV FFF) and 10.5 MeV (10 MV FFF); the table cells should be checked against the paper.', 'xiao2015', 'read', { note: 'manufacturer-supplied value printed in an AAPM report; extraction of the cells flagged for checking' }),
      ],
      mlc: {
        model: 'Agility', leaves: 160, widthAtIso: 0.5, endShape: 'eccentric curvature', endRadius: 17, transmission: 0.5, dlg: null, tongueGroove: 'no physical tongue and groove; the tilted leaves give an effective one, with an interleaf gap under 0.1 mm', maxSpeed: 3.5, interdigitation: true,
        pairs: '80 pairs; largest field 40 × 40 cm', thickness: 9, thicknessUnit: 'cm', material: 'tungsten', sourceToLeafDistance: 34.93, travel: 'over 350 mm', positionReproducibility: '0.05 mm (2 sigma)',
        transmissionByEnergy: { '6 MV': 0.5, '10 MV': 0.6, '18 MV': 0.6 },
        transmissionNote: 'average 0.5%, 0.6% and 0.6% at 6, 10 and 18 MV (Narayanasamy 2016); maximum leaf transmission 0.44% (6 MV) and 0.52% (10 MV), and 0.22% and 0.27% with the dynamic leaf guide (Thompson 2014)',
        speedNote: 'the leaves move at 3.5 cm/s (Bedford 2013); the carriage and leaf guide at 3.0 cm/s, and up to 6.5 cm/s together (Narayanasamy 2016)',
        dlgNote: 'no measured dosimetric leaf gap was found; the “dynamic leaf gap” of 2 cm in Bedford 2013 is a plan constraint',
        cite: { model: 'narayanasamy2016', leaves: 'narayanasamy2016', widthAtIso: 'narayanasamy2016', endShape: 'hernandez2022', endRadius: 'hernandez2022', transmission: 'narayanasamy2016', tongueGroove: 'narayanasamy2016', maxSpeed: 'bedford2013', interdigitation: 'narayanasamy2016', pairs: 'saenz2016', thickness: 'saenz2016', material: 'saenz2016', sourceToLeafDistance: 'hernandez2022', travel: 'thompson2014', positionReproducibility: 'thompson2014' },
        source: ['narayanasamy2016', 'bedford2013', 'thompson2014', 'hernandez2022', 'saenz2016'],
      },
      doseRates: {
        '6 MV': DR(600, 'MU/min', 'meshram2016'),
        '6 MV FFF': DR(2000, 'MU/min', 'meshram2016', { conflict: true, alternatives: [{ max: 1400, unit: 'MU/min', src: 'narayanasamy2016', note: 'up to 1400 MU/min for 6 MV FFF' }, { max: 1400, unit: 'cGy/min', src: 'xiao2015', note: 'manufacturer value printed in an AAPM report, with 0.06 or 0.09 or 0.14 cGy per pulse for the two FFF modes' }], note: 'the sources disagree (possibly an option of the machine); both values are listed' }),
        '10 MV': DR(500, 'MU/min', 'meshram2016'),
        '10 MV FFF': DR(2400, 'MU/min', 'meshram2016', { alternatives: [{ max: 2400, unit: 'MU/min', src: 'narayanasamy2016' }, { max: 2200, unit: 'cGy/min', src: 'xiao2015', note: 'manufacturer value printed in an AAPM report' }] }),
      },
      imaging: [],
      refs: ['narayanasamy2016', 'meshram2016', 'saenz2016', 'bedford2013', 'thompson2014', 'hernandez2022', 'tayalati2013', 'ma2025', 'xiao2015'],
      gaps: ['waveguide length and RF frequency', 'pulse repetition frequency', 'imaging systems', 'measured dosimetric leaf gap', '18 MV dose rate', 'the off-axis table of Meshram 2016 (its definition was not checked)'],
      notes: 'Photon depth doses, output factors and the surface dose of all five beams, and the electron depth doses of four energies, are matched to the Versa HD commissioning papers; penumbra and flatness are shown against the papers but are typical because the papers give no definition, and the target, filter and chamber facts come from a model of a different (Synergy) machine.',
    });
    machines.add({
      id: 'unity', vendor: 'Elekta', model: 'Unity', platform: 'MR-linac', sad: 143.5, sadNote: 'Snyder 2020, Woodings 2021, Roberts 2021, Powers 2022',
      beams: ['uni7fff'],
      design: [
        F('Accelerating structure', 'Standing-wave waveguide mounted on a solid ring gantry around the MRI, vertically mounted.', ['woodings2021', 'roberts2021'], 'read'),
        F('Bending system', 'No bending or steering magnets are present.', 'roberts2021', 'read'),
        F('RF source', 'Magnetron (the beam quality was measured before and after a magnetron change).', 'powers2022', 'read'),
        F('Flattening filter', 'None: a 7 MV flattening-filter-free beam.', ['woodings2021', 'roberts2021'], 'read'),
        F('Pulse rate', 'Pulse repetition frequency 275 Hz at 425 MU/min, with a gun duty cycle of 71% (the share of RF pulses that have a gun pulse).', 'woodings2021', 'read'),
        F('Monitor chambers', 'Sealed internal monitor ionisation chambers (dose channels 1 and 2, with a backup display) and a second independent multi-channel chamber for beam checks.', ['woodings2021', 'roberts2021'], 'read'),
        F('Cryostat', 'Slip-ring gantry around a cylindrical cryostat; the beam passes through a thin annulus of low attenuation.', ['roberts2021', 'tsuneda2023'], 'read'),
        F('Couch', 'Moves in the longitudinal direction only.', 'tsuneda2023', 'read'),
        F('Field sizes', 'Smallest field 0.5 × 0.5 cm and largest 57.4 × 22.0 cm at the isocentre.', 'tsuneda2023', 'read'),
        F('Collimation', '160 leaves moving in the in-plane direction, nominal pitch 0.7175 cm, with diaphragms in the cross-plane direction.', ['roberts2021', 'woodings2021'], 'read'),
      ],
      mlc: {
        model: 'Unity MLC', leaves: 160, widthAtIso: 0.7175, endShape: null, endRadius: null, transmission: null, dlg: null, tongueGroove: null, maxSpeed: null, interdigitation: null,
        pitchNote: 'nominal leaf pitch 0.7175 cm; the width of about 0.72 cm at the isocentre is given in Powers 2022',
        cite: { model: 'roberts2021', leaves: 'roberts2021', widthAtIso: 'woodings2021' }, source: ['roberts2021', 'woodings2021', 'powers2022'],
      },
      doseRates: { '7 MV FFF': DR(425, 'MU/min', ['woodings2021', 'snyder2020', 'powers2022'], { pulseRepetitionHz: 275 }) },
      imaging: [
        F('MV imager', 'A scintillator-and-amorphous-silicon panel, pixel 0.04 cm, 1024 × 1024 pixels, field of view 21.0 × 8.5 cm (Roberts 2021) or 22 × 9.5 cm (Tsuneda 2023); the distance from the source is 265.3 cm (Roberts 2021) or 265.7 cm (Snyder 2020).', ['roberts2021', 'tsuneda2023', 'snyder2020'], 'read', { conflict: true, note: 'the sources differ in the field of view and by 0.4 cm in distance' }),
        F('MR imaging', 'A 1.5 T MR scanner provides the imaging; no kV imaging is described.', ['tsuneda2023', 'woodings2021'], 'read'),
      ],
      refs: ['woodings2021', 'woodings2018', 'roberts2021', 'powers2022', 'snyder2020', 'tsuneda2023'],
      gaps: ['target and electron gun', 'waveguide length and RF frequency', 'MLC leaf speed, end shape and transmission', 'depth doses at 5 and 20 cm', 'output factors', 'penumbra table', 'profile-shift table'],
      notes: 'Matched to the published TPR20,10, depth of maximum, 10 cm dose, entrance dose, crossline shift and penumbra difference in the 1.5 T field; the rest of the depth-dose curve, output factors and profile shape are typical.',
    });
    machines.add({ id: 'gen_carm', vendor: 'Generic', model: 'Generic C-arm linac', platform: 'C-arm', sad: 100, beams: ['x6', 'x6fff', 'x10', 'x10fff', 'x15', 'x18', 'e6', 'e9', 'e12', 'e16', 'e20'], refs: ['podgorsak'],
      notes: 'Not any one manufacturer’s machine: models matched to published values from several machines (see each beam’s own page), with typical values where nothing was read.' });
    machines.add({ id: 'gen_mrl', vendor: 'Generic', model: 'Generic 1.5 T MR-linac', platform: 'MR-linac', sad: 143.5, beams: ['x7mrl'], refs: ['powers2022', 'woodings2021'],
      notes: 'The same 7 MV FFF beam as the Unity entry, kept for the lessons that name no manufacturer.' });
    machines.add({ id: 'gen_co60', vendor: 'Generic', model: 'Generic cobalt unit', platform: 'cobalt unit', sad: 100, beams: ['co60'], refs: ['podgorsak', 'okamoto2019'],
      notes: 'A generic cobalt-60 teletherapy beam; the change of depth dose with field size comes from this program’s Monte Carlo engine.' });
  }

  // ---- register ---------------------------------------------------------------------------------------------------------------------------------
  machines.photonRows = photonRows;
  registerMachines();
  if (BL.beams && BL.beams.makePhoton && BL.beams.makeElectron) {
    for (const id of Object.keys(BASE)) finishPhoton(id);
    for (const id of Object.keys(VHD_E)) finishElectron(id, 'vhd', VHD_E[id]);
    for (const id of Object.keys(C21_E)) finishElectron(id, 'c21', C21_E[id]);
    // the generic beams get the vendor and machine id of their record (their own `machine` text is unchanged)
    for (const m of REG) if (m.vendor === 'Generic') for (const b of m.beams) { const x = BL.beams.get(b); if (x) { x.vendor = 'Generic'; x.machineId = m.id; } }
  }
})();
