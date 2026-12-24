/* Beamline Lab reading list: the texts, protocols and reports that lessons and tutorials point to.
   kind: 'text' | 'protocol' | 'report' | 'paper' | 'curriculum'.  free: true when the publisher gives it away. */
(function () {
  'use strict';
  const BL = window.BL;
  BL.addRefs({
    // ---- textbooks
    podgorsak: { kind: 'text', free: true, cite: 'Podgorsak E B (ed.) (2005). Radiation Oncology Physics: A Handbook for Teachers and Students. IAEA, Vienna.', checked: true },
    khan: { kind: 'text', cite: 'Khan F M, Gibbons J P. Khan\'s The Physics of Radiation Therapy. Wolters Kluwer.', checked: true },
    attix: { kind: 'text', cite: 'Attix F H (1986). Introduction to Radiological Physics and Radiation Dosimetry. Wiley.', checked: true },
    andreo: { kind: 'text', cite: 'Andreo P, Burns D T, Nahum A E, Seuntjens J, Attix F H (2017). Fundamentals of Ionizing Radiation Dosimetry. Wiley-VCH.', checked: true },
    johns: { kind: 'text', cite: 'Johns H E, Cunningham J R (1983). The Physics of Radiology, 4th edition. Charles C Thomas.', checked: false },
    metcalfe: { kind: 'text', cite: 'Metcalfe P, Kron T, Hoban P (2007). The Physics of Radiotherapy X-Rays and Electrons. Medical Physics Publishing.', checked: true },
    mayles: { kind: 'text', cite: 'Mayles P, Nahum A, Rosenwald J-C (eds). Handbook of Radiotherapy Physics: Theory and Practice. CRC Press.', checked: true },
    podgorsakphys: { kind: 'text', cite: 'Podgorsak E B. Radiation Physics for Medical Physicists. Springer.', checked: true },
    vandyk: { kind: 'text', cite: 'Van Dyk J (ed.). The Modern Technology of Radiation Oncology (several volumes). Medical Physics Publishing.', checked: true },
    mcdermott: { kind: 'text', cite: 'McDermott P N, Orton C G. The Physics and Technology of Radiation Therapy. Medical Physics Publishing.', checked: false },
    hendee: { kind: 'text', cite: 'Hendee W R, Ibbott G S, Hendee E G. Radiation Therapy Physics. Wiley.', checked: true },
    dieterich: { kind: 'text', cite: 'Dieterich S, Ford E, Pavord D, Zeng J. Practical Radiation Oncology Physics. Elsevier.', checked: true },
    karzmark: { kind: 'text', cite: 'Karzmark C J, Nunan C S, Tanabe E (1993). Medical Electron Accelerators. McGraw-Hill.', checked: true },
    greene: { kind: 'text', cite: 'Greene D, Williams P C (1997). Linear Accelerators for Radiation Therapy, 2nd edition. Institute of Physics Publishing.', checked: true },
    knoll: { kind: 'text', cite: 'Knoll G F. Radiation Detection and Measurement. Wiley.', checked: true },
    turner: { kind: 'text', cite: 'Turner J E. Atoms, Radiation, and Radiation Protection. Wiley-VCH.', checked: true },
    hall: { kind: 'text', cite: 'Hall E J, Giaccia A J. Radiobiology for the Radiologist. Wolters Kluwer.', checked: true },
    joiner: { kind: 'text', cite: 'Joiner M C, van der Kogel A J (eds). Basic Clinical Radiobiology. CRC Press.', checked: true },
    bushberg: { kind: 'text', cite: 'Bushberg J T, Seibert J A, Leidholdt E M, Boone J M. The Essential Physics of Medical Imaging. Wolters Kluwer.', checked: true },
    iaeadiag: { kind: 'text', free: true, cite: 'Dance D R, Christofides S, Maidment A D A, McLean I D, Ng K H (eds) (2014). Diagnostic Radiology Physics: A Handbook for Teachers and Students. IAEA, Vienna.', checked: true },
    iaeanm: { kind: 'text', free: true, cite: 'Bailey D L, Humm J L, Todd-Pokropek A, van Aswegen A (eds) (2014). Nuclear Medicine Physics: A Handbook for Teachers and Students. IAEA, Vienna.', checked: false },
    mcrobbie: { kind: 'text', cite: 'McRobbie D W, Moore E A, Graves M J, Prince M R (2017). MRI from Picture to Proton, 3rd edition. Cambridge University Press.', checked: true },
    cherry: { kind: 'text', cite: 'Cherry S R, Sorenson J A, Phelps M E. Physics in Nuclear Medicine. Elsevier.', checked: true },
    baltas: { kind: 'text', cite: 'Baltas D, Sakelliou L, Zamboglou N (2007). The Physics of Modern Brachytherapy for Oncology. Taylor and Francis.', checked: false },
    venselaar: { kind: 'text', cite: 'Venselaar J L M, Baltas D, Meigooni A S, Hoskin P J (eds) (2013). Comprehensive Brachytherapy: Physical and Clinical Aspects. CRC Press.', checked: false },
    paganetti: { kind: 'text', cite: 'Paganetti H (ed.). Proton Therapy Physics. CRC Press.', checked: true },
    seco: { kind: 'text', cite: 'Seco J, Verhaegen F (eds). Monte Carlo Techniques in Radiation Therapy. CRC Press.', checked: true },
    // ---- reference dosimetry
    trs398: { kind: 'protocol', free: true, cite: 'IAEA (2000). Absorbed Dose Determination in External Beam Radiotherapy. Technical Reports Series No. 398. IAEA, Vienna. (Revised edition 2024.)', checked: true },
    tg51: { kind: 'protocol', cite: 'Almond P R et al. (1999). AAPM\'s TG-51 protocol for clinical reference dosimetry of high-energy photon and electron beams. Medical Physics 26, 1847–1870.', checked: true },
    tg51add: { kind: 'protocol', cite: 'McEwen M et al. (2014). Addendum to the AAPM\'s TG-51 protocol for clinical reference dosimetry of high-energy photon beams. Medical Physics 41, 041501.', checked: true },
    trs483: { kind: 'protocol', free: true, cite: 'IAEA (2017). Dosimetry of Small Static Fields Used in External Beam Radiotherapy: An International Code of Practice for Reference and Relative Dose Determination. Technical Reports Series No. 483. IAEA, Vienna.', checked: true },
    tg61: { kind: 'protocol', cite: 'Ma C-M et al. (2001). AAPM protocol for 40–300 kV x-ray beam dosimetry in radiotherapy and radiobiology. Medical Physics 28, 868–893.', checked: true },
    tg43: { kind: 'protocol', cite: 'Rivard M J et al. (2004). Update of AAPM Task Group No. 43 Report: a revised AAPM protocol for brachytherapy dose calculations. Medical Physics 31, 633–674.', checked: true },
    // ---- quality, commissioning, safety
    tg142: { kind: 'report', cite: 'Klein E E et al. (2009). Task Group 142 report: quality assurance of medical accelerators. Medical Physics 36, 4197–4212.', checked: true },
    tg106: { kind: 'report', cite: 'Das I J et al. (2008). Accelerator beam data commissioning equipment and procedures: report of the TG-106 of the Therapy Physics Committee of the AAPM. Medical Physics 35, 4186–4215.', checked: true },
    tg53: { kind: 'report', cite: 'Fraass B et al. (1998). American Association of Physicists in Medicine Radiation Therapy Committee Task Group 53: quality assurance for clinical radiotherapy treatment planning. Medical Physics 25, 1773–1829.', checked: true },
    mppg5a: { kind: 'report', cite: 'Smilowitz J B et al. (2015). AAPM Medical Physics Practice Guideline 5.a.: commissioning and QA of treatment planning dose calculations, megavoltage photon and electron beams. Journal of Applied Clinical Medical Physics 16(5), 14–34.', checked: true },
    // Open-access full text: PMC9512346.
    mppg5b: { kind: 'report', free: true, cite: 'Geurts M W, Jacqmin D J, Jones L E, Kry S F, Mihailidis D N, Ohrt J D, Ritter T, Smilowitz J B, Wingreen N E (2022). AAPM Medical Physics Practice Guideline 5.b: commissioning and QA of treatment planning dose calculations, megavoltage photon and electron beams. Journal of Applied Clinical Medical Physics 23(9), e13641. doi:10.1002/acm2.13641.', checked: true },
    tg100: { kind: 'report', cite: 'Huq M S et al. (2016). The report of Task Group 100 of the AAPM: application of risk analysis methods to radiation therapy quality management. Medical Physics 43, 4209–4262.', checked: true },
    tg218: { kind: 'report', cite: 'Miften M et al. (2018). Tolerance limits and methodologies for IMRT measurement-based verification QA: recommendations of AAPM Task Group No. 218. Medical Physics 45, e53–e83.', checked: true },
    tg101: { kind: 'report', cite: 'Benedict S H et al. (2010). Stereotactic body radiation therapy: the report of AAPM Task Group 101. Medical Physics 37, 4078–4101.', checked: true },
    tg76: { kind: 'report', cite: 'Keall P J et al. (2006). The management of respiratory motion in radiation oncology: report of AAPM Task Group 76. Medical Physics 33, 3874–3900.', checked: true },
    tg66: { kind: 'report', cite: 'Mutic S et al. (2003). Quality assurance for computed-tomography simulators and the computed-tomography-simulation process: report of the AAPM Radiation Therapy Committee Task Group No. 66. Medical Physics 30, 2762–2792.', checked: true },
    tg105: { kind: 'report', cite: 'Chetty I J et al. (2007). Report of the AAPM Task Group No. 105: issues associated with clinical implementation of Monte Carlo-based photon and electron external beam treatment planning. Medical Physics 34, 4818–4853.', checked: true },
    tg71: { kind: 'report', cite: 'Gibbons J P et al. (2014). Monitor unit calculations for external photon and electron beams: report of the AAPM Therapy Physics Committee Task Group No. 71. Medical Physics 41, 031501.', checked: true },
    trs430: { kind: 'report', free: true, cite: 'IAEA (2004). Commissioning and Quality Assurance of Computerized Planning Systems for Radiation Treatment of Cancer. Technical Reports Series No. 430. IAEA, Vienna.', checked: true },
    // ---- protection and shielding
    ncrp151: { kind: 'report', cite: 'NCRP (2005). Structural Shielding Design and Evaluation for Megavoltage X- and Gamma-Ray Radiotherapy Facilities. NCRP Report No. 151.', checked: true },
    srs47: { kind: 'report', free: true, cite: 'IAEA (2006). Radiation Protection in the Design of Radiotherapy Facilities. Safety Reports Series No. 47. IAEA, Vienna. (Read here: Tables 4, 5, 11, 19, 20 and 22.)', checked: true },
    icrp103: { kind: 'report', cite: 'ICRP (2007). The 2007 Recommendations of the International Commission on Radiological Protection. ICRP Publication 103. Annals of the ICRP 37(2–4).', checked: true },
    // ---- prescribing and reporting
    icru83: { kind: 'report', cite: 'ICRU (2010). Prescribing, Recording, and Reporting Photon-Beam Intensity-Modulated Radiation Therapy (IMRT). ICRU Report 83. Journal of the ICRU 10(1).', checked: true },
    icru91: { kind: 'report', cite: 'ICRU (2017). Prescribing, Recording, and Reporting of Stereotactic Treatments with Small Photon Beams. ICRU Report 91. Journal of the ICRU 14(2).', checked: true },
    // ---- curricula
    teap: { kind: 'curriculum', free: true, cite: 'ACPSEM. Radiation Oncology Medical Physics Training, Education and Assessment Program: Curriculum Framework, Version 2.0 (effective 1 July 2025).', checked: false },
    aapm365: { kind: 'curriculum', free: true, cite: 'AAPM (2022). Academic Program Recommendations for Graduate Degrees in Medical Physics. AAPM Report No. 365.', checked: false },

    // ---- added: prescribing and reporting, brachytherapy, IGRT, Australian codes (not yet checked against a catalogue page)
    icru50: { kind: 'report', cite: 'ICRU (1993). Prescribing, Recording and Reporting Photon Beam Therapy. ICRU Report 50.', checked: true },
    icru62: { kind: 'report', cite: 'ICRU (1999). Prescribing, Recording and Reporting Photon Beam Therapy (Supplement to ICRU Report 50). ICRU Report 62.', checked: true },
    icru78: { kind: 'report', cite: 'ICRU (2007). Prescribing, Recording, and Reporting Proton-Beam Therapy. ICRU Report 78. Journal of the ICRU 7(2).', checked: true },
    icru89: { kind: 'report', cite: 'ICRU (2016). Prescribing, Recording, and Reporting Brachytherapy for Cancer of the Cervix. ICRU Report 89. Journal of the ICRU 13(1-2).', checked: true },
    tg179: { kind: 'report', cite: 'Bissonnette J-P et al. (2012). Quality assurance for image-guided radiation therapy utilizing CT-based technologies: a report of the AAPM TG-179. Medical Physics 39, 1946-1963.', checked: true },
    unscear2024: { kind: 'report', free: true, cite: 'United Nations Scientific Committee on the Effects of Atomic Radiation (2024). Report on its seventy-first session. General Assembly Official Records, Seventy-ninth Session, Supplement No. 46 (A/79/46). United Nations, New York.', checked: true },
    arpansac5: { kind: 'protocol', cite: 'ARPANSA (2019). Code for Radiation Protection in Medical Exposure. Radiation Protection Series C-5. Australian Radiation Protection and Nuclear Safety Agency.', checked: true },
    arpansa14: { kind: 'protocol', cite: 'ARPANSA (2008). Code of Practice for Radiation Protection in the Medical Applications of Ionizing Radiation. Radiation Protection Series No. 14. Australian Radiation Protection and Nuclear Safety Agency. (Superseded in 2019 by RPS C-5 together with RPS C-1.)', checked: false },
  });
  // What was read. Entries read in full from a copy of the document on 1 December 2026 (see notes/reference_checks.md) carry
  // checked: true. Everything else is marked unchecked until its authors, title, year and publisher have been compared with
  // a catalogue page: the Library shows "Citation not checked". The IAEA, Wiley and AAPM sites refused automated requests.
  const READ = { podgorsak: 'IAEA STI/PUB/1196, 2005, read as a PDF copy', trs398: 'printed 2000 edition (STI/DOC/010/398), read as a PDF copy', tg51: 'Med. Phys. 26(9), 1847-1870, read as a PDF copy', tg51add: 'Med. Phys. 41(4), 041501, read as a PDF copy' };
  for (const k of Object.keys(BL.REFS)) if (!(k in READ) && BL.REFS[k].checked === undefined) BL.REFS[k].checked = false;
  for (const k of Object.keys(READ)) BL.REFS[k].checked = true;
  // The chapters of the IAEA handbook, 2005 edition, as listed in DEV.md section 6.
  BL.REFS.podgorsak.edition = 'IAEA, 2005';
  BL.REFS.podgorsak.chapters = ['1 Basic radiation physics', '2 Dosimetric principles, quantities and units', '3 Radiation dosimeters', '4 Radiation monitoring instruments', '5 Treatment machines for external beam radiotherapy', '6 External photon beams: physical aspects', '7 Clinical treatment planning in external photon beam radiotherapy', '8 Electron beams: physical and clinical aspects', '9 Calibration of photon and electron beams', '10 Acceptance tests and commissioning measurements', '11 Computerized treatment planning systems for external photon beam radiotherapy', '12 Quality assurance of external beam radiotherapy', '13 Brachytherapy: physical and clinical aspects', '14 Basic radiobiology', '15 Special procedures and techniques in radiotherapy', '16 Radiation protection and safety in radiotherapy'];
})();
