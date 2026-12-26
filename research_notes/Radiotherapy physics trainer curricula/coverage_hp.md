# Coverage matrix: health physics and radiation safety (IAEA TCS-18, ABHP, ANZ regulators)

Read 1 December 2026 from the documents; nothing from memory. Ids, titles and headings are as printed (typos kept, e.g. "principals"); other text is condensed. Item ids in A to C are written `SRC:id` so the check in E can find them. NOT VERIFIED marks anything not read directly.

Sources read (local copies are in a temp folder, not kept):
- IAEA1: IAEA Training Course Series No. 18 (Rev. 1), Postgraduate Educational Course in Radiation Protection and the Safety of Radiation Sources, Standard Syllabus, 2019 (96 pages), PDF `TCS-18-Rev.1_web.pdf`. www-pub.iaea.org returned HTTP 402 to WebFetch but the same URL downloaded with curl; read in full as text. The 2002 edition is superseded and was not read.
- IAEA2: IAEA Training Course Series No. 85, Syllabus for the Training of Radiation Protection Officers, Industrial Radiography (`TCS_85web.pdf`). Contents and topic list read; topic bodies not itemised. Year not read: NOT VERIFIED.
- H1: ABHP Prospectus, October 2025 (14 pages; pages 1-8 read; no topic outline in it). H2: ABHP Examination Prep Guide web page (aahp-abhp.org/certification/examination-prep-guide/), Sections 4 and 5 read in full (page date not printed).
- N1: NSW EPA Radiation Guideline 5, Recommendations for Radiation Safety Officers and Radiation Safety Committees (February 2022, updated November 2023). N2: ARPANSA RPS C-1 (Rev. 1), Code for Radiation Protection in Planned Exposure Situations (2020; file 20220404-rps_c-1_rev_1.pdf). N3: Radiological Council of WA, fact sheet "Responsibilities of the Radiation Safety Officer", Revision 2.2, 1 March 2019. N4: ARPAB Candidate's Kit, Version 9, February 2009 (Accreditation in Ionising Radiation Safety within Australia and New Zealand; sponsors ACPSEM, ARPS, AIOH). Superseded by Version 4.2, June 2025 (Certification in Ionising Radiation Safety within Australia and New Zealand). N5: RHSAC letter to ARPANSA CEO on a National Competency Framework, 8 December 2025. N6: National Directory for Radiation Protection, 2nd edition (opened; clause 43 and headings only, not itemised).

## A. IAEA standard syllabus, TCS-18 Rev. 1 [IAEA1]

12 Parts, 600 suggested hours (70, 60, 30, 40, 60, 15, 100, 60, 40, 15, 30, 80), 65 modules (Part XII has none). Each Part has Content, Learning Objectives (LO), Practical exercise, Bibliography; practical exercise lists are not itemised here. LO ids are as printed (`LO.<part>.<n>.<nn>`); the printed LO numbering does not always equal the module number (e.g. Part VIII), so LOs are cited by Part range. By regex 329 distinct LO ids; per-prefix counts in brackets.

**Part I Review of fundamentals** (70 h). LO.I.2.01-12 [12], LO.I.3.01-06 [6], LO.I.4.01-05 [5].
- IAEA:I.1 Introduction (LO N.A): overview of course; introduction to radiation protection and safety of sources.
- IAEA:I.2 Basic physics and mathematics used in radiation protection: Basic atomic and nuclear physics; Radioactivity (decay, activity, half-life, decay chains and equilibrium); Nuclear reactions; Basic mathematics; Statistics (Poisson, Gaussian, chi square, counting, least squares).
- IAEA:I.3 Interaction of radiation with matter: Charged particle radiation (heavy particles, beta); Uncharged radiation (X and gamma: photoelectric, Compton, pair, attenuation, build-up; neutrons).
- IAEA:I.4 Sources of Radiation: Natural radiation (terrestrial, NORM, cosmic); Human made radioactive sources (sealed, unsealed, generators, fallout, reactors, fuel cycle); Radiation generators (accelerators, X ray, neutron production); applications in medicine, industry, food, agriculture, consumer products.

**Part II Quantities and measurements** (60 h). LO.II.1.01-04 [4], LO.II.2.01-05 [5], LO.II.3.01-04 [4].
- IAEA:II.1 Quantities and units
- IAEA:II.2 Radiometric and dosimetric calculations and measurements: Radiometric quantities and interaction coefficients; Dosimetric quantities; Radiation protection and operational quantities; Radiometric and dosimetric calculations; Calculation of dose from neutron sources.
- IAEA:II.3 Principles of radiation detection and measurement: Detectors (general properties, modes of operation, energy and response).

**Part III Biological effects of ionizing radiation** (30 h). LO.III.1.01-07 [7], LO.III.2.01-09 [9], LO.III.3.01-03 [3], LO.III.4.01-03 [3], LO.III.5.01-02 [2], LO.III.6.01-03 [3], LO.III.7.01-03 [3].
- IAEA:III.1 Effects of radiation at the molecular and the cellular level (review of cell biology; effects on cells)
- IAEA:III.2 Deterministic Effects (effects of high doses; case histories of accidental exposures)
- IAEA:III.3 Stochastic somatic effects (tumorigenesis, dose-response)
- IAEA:III.4 Stochastic hereditary effects
- IAEA:III.5 Effects on the embryo and foetus
- IAEA:III.6 Epidemiological studies and issues
- IAEA:III.7 The concept of radiation detriment

**Part IV The international system of radiation protection and the regulatory framework** (40 h). LO.IV.1.01 [1], .2 [3], .3 [3], .4 [1], .5 [7], .6 [4], .7 [2], .8 [1], .9 [2], .10 [2] (ids LO.IV.<m>.nn with m the module).
- IAEA:IV.1 International organizations (IAEA, ILO, WHO, PAHO, UNEP; relevant organizations and their role)
- IAEA:IV.2 Framework of radiation protection
- IAEA:IV.3 ICRP's recommendations
- IAEA:IV.4 IAEA's Safety Fundamentals
- IAEA:IV.5 Governmental, legal and regulatory framework for safety (legal framework; regulatory body responsibilities; exclusion and exemption; types of exposure situation)
- IAEA:IV.6 IAEA Basic Safety Standards (LO table prints "Introduction to IAEA's Basic Safety Standards")
- IAEA:IV.7 Assessment of effectiveness of the regulatory programmes
- IAEA:IV.8 Safety assessment (title wraps across two lines in the contents table)
- IAEA:IV.9 Safety and security of radioactive sources (Code of Conduct; RAIS)
- IAEA:IV.10 Safety culture and building competence in radiation safety

**Part V Assessment of external and internal exposures (other than medical)** (60 h). LO.V.1.01-08 [8], LO.V.2.01-05 [5], LO.V.3.01 [1].
- IAEA:V.1 Assessment of occupational exposure due to external sources of radiation (design of monitoring programmes; personal dosimetry; whole body, extremities, skin; routine, special, accidental; dose reconstruction; workplace monitoring; interpretation)
- IAEA:V.2 Assessment of occupational exposure due to intakes of radionuclides (modes of intake; biokinetic models; monitoring programme; performance requirements; committed effective dose; organ contribution; calibration; QMS; intercomparison)
- IAEA:V.3 Assessment of the public exposure

**Part VI Planned exposure situations - generic requirements** (15 h). LO.VI.1.01-11 [11], LO.VI.2.01-29 [29], LO.VI.3.01-09 [9]; medical LOs under VI.4 [10 printed with prefix VI]. Module 4 has LO ids in the .3 and .4 range as printed.
- IAEA:VI.1 Generic requirements for planned exposure situations (graded approach; exemption and clearance; notification and authorization; justification; optimization; dose limits; responsibilities)
- IAEA:VI.2 Requirements for occupational exposure in planned exposure situations (radiation protection programme; exposure assessment and health surveillance; records; safety and security of sources; facility design; personal protection; classification of areas; local rules; quality assurance; information, instruction and training; conditions of service; special arrangements for workers)
- IAEA:VI.3 Requirements for public exposure in planned exposure situations (dose and risk constraints; radioactive waste and discharges; monitoring and reporting; consumer products)
- IAEA:VI.4. Requirements for medical exposure (justification; optimization; pregnant or breast-feeding women; release of patients after radionuclide therapy; unintended and accidental medical exposure; reviews and records)

**Part VII Planned exposure situations in non-medical applications** (100 h). LO.VII.1.01-04 [4], .2 [4], .3 [2], .4 [1], .5 [5], .6 [3], .7 [5], .8 [3], .9 [5], .10 [3] as printed by prefix.
- IAEA:VII.1 Safety in industrial radiography
- IAEA:VII.2 Safety in industrial irradiators and accelerators
- IAEA:VII.3 Safety in the use of nuclear gauges and well logging sources
- IAEA:VII.4 Safety in the use of tracers
- IAEA:VII.5 Safety in radioisotope production plants
- IAEA:VII.6 Safety in nuclear installations
- IAEA:VII.7 Safety in mining and processing of raw materials
- IAEA:VII.8 Safe transport of radioactive material
- IAEA:VII.9 Safety in radioactive waste management (incl. management of NORM and TENORM waste; clean-up of contaminated areas)
- IAEA:VII.10 Consumer products

**Part VIII Planned exposure situations in medical applications** (60 h). LO.VIII.1.01-07 [7], LO.VIII.2.01-28 [28], LO.VIII.3.01-13 [13], LO.VIII.4.01-13 [13] by printed prefix (module VIII.3 spans LO.VIII.2.23 onward).
- IAEA:VIII.1 General considerations (roles of radiological medical practitioner, medical physicist, technologist; training; unintended and accidental exposures; records)
- IAEA:VIII.2 Diagnostic radiology and image guided interventional procedures (justification, optimization, equipment design, operations, calibration, patient dosimetry, DRLs, QA, pregnant patients, examples of accidents)
- IAEA:VIII.3 Nuclear medicine: diagnosis and therapy (incl. release of patients after therapy)
- IAEA:VIII.4 Radiation therapy (justification, optimization, equipment, calibration, patient dosimetry in teletherapy and brachytherapy, QA, unintended and accidental exposures, examples)

**Part IX Emergency exposure situations and emergency preparedness and response** (40 h). LO.IX.1.01-02 [2], .2 [2], .3 [4], .4 [2], .5 [1], .6 [1], .7 [5], .8 [2], .9 [2], .10 [2].
- IAEA:IX.1 Basic requirements and principals
- IAEA:IX.2 Planning basis for emergency exposure situations
- IAEA:IX.3 Protection strategies for emergency exposure situations (exposure of emergency workers)
- IAEA:IX.4 Protection of the public and protection of the workers (protective actions, operational intervention levels, planning areas)
- IAEA:IX.5 Emergency management system and operations
- IAEA:IX.6 Radiological assessment (environmental monitoring in emergencies; field)
- IAEA:IX.7 Medical response in emergency exposure situations
- IAEA:IX.8 Providing instructions to and communicating with the public in a nuclear or radiological emergency
- IAEA:IX.9 Plans and procedures, training and exercises
- IAEA:IX.10 International arrangements (role of IAEA)

**Part X Existing exposure situations** (15 h). LO.X.1.01-04 [4], .2 [3], .3 [9], .4 [3].
- IAEA:X.1 Basic requirements and principles (exclusion; reference levels; legal framework)
- IAEA:X.2 Remediation of areas contaminated by residual radioactive material (remediation plan, justification, optimization, waste, post-remedial activities, case study)
- IAEA:X.3 Exposure to short-lived progeny of 222Rn (radon and lung exposure; control of exposure)
- IAEA:X.4 Exposure to radionuclides in commodities and to cosmic radiation

**Part XI Training the trainers** (30 h). LO.XI.1.01-03 [3], .2 [4], .3 [9], .4 [5], .5 [4], .6 [1].
- IAEA:XI.1 Being a trainer (introduction)
- IAEA:XI.2 How adults learn
- IAEA:XI.3 Course design and lesson planning
- IAEA:XI.4 Communication with a group
- IAEA:XI.5 Teaching aids
- IAEA:XI.6 Oral presentation for the work project

**Part XII Work project** (80 h): IAEA:XII (project assignment applying the course to a specific radiation protection problem; written findings and oral presentation).

### A2. IAEA TCS-85 Topics (radiation protection officer, industrial radiography) [IAEA2]
IAEA2:1 Introduction to the concept of the radiation protection officer; IAEA2:2 Basic concepts of ionizing radiation; IAEA2:3 Quantities and units; IAEA2:4 Radiation sources, facilities and equipment used in industrial radiography; IAEA2:5 Health effects of ionizing radiation; IAEA2:6 Principles of radiation protection; IAEA2:7 Control measures and dose reduction techniques; IAEA2:8 Framework for radiation protection and safety; IAEA2:9 General responsibilities of employers and authorized parties; IAEA2:10 Radiation protection programme; IAEA2:11 Transport safety; IAEA2:12 Emergency preparedness and response. Printed as "TOPIC n: ..." in capitals; sub-topics not itemised.

## B. American Board of Health Physics [H1, H2]

Two exams (H1): Part I = 150 multiple-choice questions, 3 hours, computer based, on-screen calculator (TI-30XS) only, pass typically about 95 of 150; Part II = 6 hours, personal calculator allowed, questions selected to the same five domain percentages. The other Part passed within seven years of the first. The five "Domains of Practice" below (H2 Section 4 "Examination Topics - Role Delineation", from a role delineation study of the mid-1980s, reaffirmed by surveys in 1993 and 1999). Headings as printed; bullets condensed.

**Domain 1 Measurements and Instrumentation (25% of total)**
- ABHP:1.1 Types of Measurements: criticality monitoring and dosimetry; radiation fields (ionizing, nonionizing); external dose; surface contamination; airborne radioactivity; internal deposition incl. bioassay and whole body counting; process and effluent samples; environmental media; appropriateness of methods.
- ABHP:1.2 Selection of Instruments: response to type and energy; limitations; in-line versus laboratory; interpretation.
- ABHP:1.3 Analytical Techniques for Sampling: statistics; removable and fixed contamination; frisking and scanning; air sampling devices; hood, airflow and filter testing; collection media (tritium, radioiodine, particulates); exposure pathways; media selection; representative sampling; release of equipment and facilities.
- ABHP:1.4 Measurement Methods: instrument use by radiation type and sensitivity; swipe analysis; dosimetry processing and location; uptake and internal dose calculations; air sample analysis; DAC-hours; effluent concentrations and dose; environmental media concentrations and dose; instrument inventory.
- ABHP:1.5 Interpretation and Reporting of Results: models; ingrowth, decay, activation and decay chains; counting statistics; background evaluation; stay-times; whole body and organ dose from dosimetry; interferences; LLD, decision level, Type I and Type II errors.
- ABHP:1.6 Quality Control and Data Quality Objectives: control charts; data management; DQOs for license termination/unconditional release; bias and precision indices.
- ABHP:1.7 Instrument Calibration, Maintenance, and Performance Testing: standards and methods; geometry, self absorption, energy, count rate; frequency; standards, blanks, spikes; performance tests; identifying malfunction.

**Domain 2 Standards and Requirements (20%)** (ICRP, NCRP, ANSI, ASTM; NRC, DOE, EPA, DOT, OSHA, FEMA, Postal Service, state agencies; ANI, INPO)
- ABHP:2.1 Maintenance of Licenses, Permits and Regulations
- ABHP:2.2 History and Development (historical compliance; current regulations; evolution of standards; risk basis of dose levels)
- ABHP:2.3 Use and Application (TEDE from mixed internal and external; external dosimetry compliance incl. deep, shallow, neutron; safety programmes for EMR/RF/microwave, IR/UV, waste minimization; compliance assessment)
- ABHP:2.4 Types of Regulations (hierarchy; agencies having jurisdiction)
- ABHP:2.5 Interpretation and Knowledge

**Domain 3 Hazards Analysis and Controls (20%)**
- ABHP:3.1 Hazard Identification (physical, chemical, criticality; design basis accident; first-time operations; industrial hygiene problems e.g. ozone)
- ABHP:3.2 Evaluate and Assess Significance/Consequence (fault tree; failure of protective systems; barriers; shielding, interlocks, ventilation, remote handling)
- ABHP:3.3 Devise and Implement Controls (technical specifications, operational safety requirements, limiting conditions; double contingency for criticality)
- ABHP:3.4 Types of Engineered Controls (air cleaning for particulates, radioiodines, noble gases; exposure routes; permanent and temporary shielding programme)
- ABHP:3.5 Designs and Specifications (containment; shielding evaluation and optimization; decontamination; criticality safety; inventory control; laser safety)
- ABHP:3.6 Selection and Evaluations (PPE for contamination and external sources; engineered controls; air cleaning technology; temporary shielding limits; decontamination effectiveness)
- ABHP:3.7 Use and Operations (adequacy of controls; effectiveness from surveys; filter and trap requirements; source reduction)
- ABHP:3.8 Document and Communicate (hazards analysis report; explanation to non-technical audience)

**Domain 4 Operations and Procedures (20%)**
- ABHP:4.1 Standard Operating Practices and Procedures (minimum HP procedures; radiological cautions; response to nuclear weapon or improvised device; contamination control; audits; emergency exercise scenario)
- ABHP:4.2 Emergency Response (plan; lost source recovery; rapid off-site dose assessment; protective action recommendations; emergency worker dose control; contaminated persons, decontamination, decorporation; graded response; drills; "quick sort" for criticality accident)
- ABHP:4.3 Basis for Operations and Program (justify survey, monitoring, personnel monitoring frequency)
- ABHP:4.4 Program Types (ALARA administration; respiratory protection; access control; radiological environmental monitoring programme; sealed source control; industrial radiography)
- ABHP:4.5 Records (required records; instrument calibration, survey, air sample, effluent; reconstruct releases from historical and meteorological data; communicating risk)

**Domain 5 Fundamentals and Education (15%)**
- ABHP:5.1 Skills of the Trade - explain (LNT; basis of standards; chronic and acute effects; embryo/fetus; high and low level waste; deterministic dose-response; laser, UV, RF effects; heritable, teratogenic, carcinogenic; principles for practices and interventions; quality, LET, microdosimetry; neutrons in tissue; alpha versus beta/gamma/X; natural radiation by geography, altitude, solar cycle; technogenic additions; known effects of major accidents e.g. criticality accidents, Three Mile Island, Chernobyl)
- ABHP:5.2 Types (training and education requirements; technician qualification; training programmes for general employees, industrial radiography, emergency responders; job-task analysis)
- ABHP:RN FUNDAMENTAL CHARACTERISTICS OF COMMONLY ENCOUNTERED RADIONUCLIDES: H-3, C-14, F-18, P-32, S-35, Co-60, Sr-90, Tc-99m, I-125 & I-131, Cs-137, Ra-226, Am-241 (decay mode, radiations, energies, half-life).

**Part II structure (H2 Section 5)**
- Core section (6 questions, all graded, 50 points each): ABHP:P2C1 personnel dosimetry (internal and external); ABHP:P2C2 shielding and activation; ABHP:P2C3 measurements and instrumentation; ABHP:P2C4 biological effects of radiation (risk).
- Specialty section (8 questions, any 4 graded, 100 points each, at least one per area): ABHP:P2S1 Accelerators; ABHP:P2S2 Environmental; ABHP:P2S3 Fuel Cycle (mining, milling, fuel fabrication and fuel reprocessing) and waste management; ABHP:P2S4 Medical; ABHP:P2S5 Research and Power Reactors; ABHP:P2S6 University; ABHP:P2S7 General (can include emergency response, meteorology, standards and regulations, and topical subjects); ABHP:P2S8 Nonionizing.
- The Part II pass mark of 469 of 700 points came only from a web-fetch summary: NOT VERIFIED.

## C. Australia and New Zealand [N1 to N6]

**C1. ARPANSA RPS C-1 (Rev. 1) 2020 [N2]**: contents read. The Code does not use the term radiation safety officer in its text; it requires a "qualified expert" (glossary: certification by boards or societies, professional licence or academic qualifications and experience; e.g. medical physics, radiation protection, occupational health).
- RPSC1:2.1 Justification; RPSC1:2.2 Optimisation and limitation; RPSC1:2.3 Aligning safety and security objectives; RPSC1:2.4 A graded approach to implementation; RPSC1:2.5 The role of the Responsible Person.
- RPSC1:3.1 General requirements (application of principles; radiation management plan; management for protection and safety; optimisation; prevention and mitigation of accidents; safety assessment; record keeping; radiation generators and radioactive sources; incl. consultation with a qualified expert (RPSC1:QE)).
- RPSC1:3.2 Requirements for Occupational Exposure (compliance by workers; cooperation between Responsible Persons; information, instruction and training; conditions of service; monitoring).
- RPSC1:3.3 Requirements for Public and Environmental Exposure (radioactive waste and discharges; monitoring and reporting).
- RPSC1:SA Schedule A dose limits for occupationally exposed persons; RPSC1:SB Schedule B dose limits for members of the public.
- RPSF1:P1 to RPSF1:P10, the Ten Principles of Radiation Risk management from RPS F-1 as printed in C-1 Appendix 2: P1 Clear division of responsibilities; P2 Legislative and regulatory framework; P3 Leadership and management for safety; P4 Justification; P5 Optimisation of protection; P6 Limitation of risks; P7 Protection of present and future generations; P8 Prevention of accidents and malicious acts; P9 Emergency preparedness and response; P10 Protective actions to reduce existing or unregulated radiation risks. RPS F-1 itself (2014) was not opened.

**C2. NSW EPA Radiation Guideline 5 [N1]** (NSW example of a published RSO competence and function list)
- NSW:2.1.1 appropriate qualification for the activity (medical physicist or equivalent, industrial radiography licence, radiographer); NSW:2.1.2 completed an appropriate training course in radiation protection; NSW:2.1.3 knowledge of NSW legislation and codes (Act and Regulation, EPA guidelines, ARPANSA RPS, codes, Australian Standards); NSW:2.1.4 desirable minimum two years FTE operational radiation protection experience; NSW:2.1.5 ability to research and resolve technical issues; NSW:2.1.6 communication and interpersonal skills.
- NSW:2.2 Membership of a radiation safety committee (chair, secretary, members).
- NSW:3.1.1 ascertain hazards and advise on ALARA arrangements; 3.1.2 inspect monitoring devices; 3.1.3 inspect facilities and protocols; 3.1.4 external monitor systems; 3.1.5 advise on internal monitoring; 3.1.6 investigate abnormal exposures; 3.1.7 pregnant women (RPS C-1 clause 3.2.12); 3.1.8 periodic area monitoring; 3.1.9 induction and training; 3.1.10 licensing of employees; 3.1.11 radiation management licence; 3.1.12 liaison for ALARA; 3.1.13 engineering controls and maintenance; 3.1.14 radiation management plans; 3.1.15 identification of controlled and supervised areas; 3.1.16 access to controlled areas; 3.1.17 inspect areas; 3.1.18 warning signs; 3.1.19 accidents and unsafe practices; 3.1.20 safe storage; 3.1.21 waste disposal; 3.1.22 dose records; 3.1.23 medical services and records; 3.1.24 independent safety assessment protocol; 3.1.25 transport (incl. security plan endorsed by a consulting radiation expert, CRE); 3.1.26 notify fire brigade; 3.1.27 contingency plans; 3.1.28 security-enhanced source plan; 3.1.30 other tasks (3.1.29 is not printed). Each is itemised as `NSW:3.1.n`.
- NSW:3.2 Functions of a radiation safety committee (3.2.1 to 3.2.13: management plan, procedures and engineering, new operations, safe working rules, legislation and codes, training, personal monitoring results, emergency guidelines, incident reviews, RSO reports, unsafe practice notice, discharges and disposal, annual report).

**C3. Radiological Council of WA, RSO fact sheet [N3]**: appointment in writing by the registrant, prior Council approval, may need to pass the Council examination under the Radiation Safety (Qualifications) Regulations 1980 or hold an approved qualification (regulations text itself not read: NOT VERIFIED). Regulation 19(3) duties:
- WA:a prepare working rules; WA:b ensure shielding and approved plans for premises; WA:c ensure safety devices, monitoring and survey devices tested and serviced; WA:d recommend medical examination of radiation workers; WA:e maintain records; WA:f ensure registration conditions complied with; WA:g notify registrant of contraventions; WA:h evaluate dose to unnecessarily exposed persons; WA:i notify exposures above reg. 15 limits; WA:j notify abnormal or unplanned exposures.

**C4. ARPAB accreditation, Candidate's Kit v9, Feb 2009 (superseded by Version 4.2, June 2025) [N4]** (superseded: the current kit is Version 4.2 of June 2025 and leads to the title Certified Radiation Safety Advisor ("Radiation Protection Advisor" in the 2009 kit). The items and item numbers here are those of the 2009 kit; the current kit does not number its topics and no longer lists some of them)
- ARPAB:3 Objectives of accreditation (3.1 to 3.6); ARPAB:4 Definition and duties of a Radiation Protection Advisor (list of the 2009 kit, not in the current one; 4.1 to 4.17: supervise protection; advise on practices; liaise with regulator; licensing; plan work; monitor areas; personal monitors calibrated yearly; dose records 50 years (RPS C-1 now: to age 75 and at least 30 years after the last assessment); medical services; inspections; report accidents; notify fire brigade; local rules; source inventory; storage and waste; instruction; other tasks).
- Theory syllabus: ARPAB:5.1 mathematical skills (equations, exponentials, logarithms, counting statistics); 5.2 structure of matter; 5.3 radioactivity and radiation; 5.4 radiation units; 5.5 biological effects; 5.6 natural and man-made radiation; 5.7 system of radiological protection; 5.8 radiation detection and measurement; 5.9 the external radiation hazard; 5.10 the internal radiation hazard; 5.11 nuclear reactor health physics; 5.12 radioactive waste; 5.13 x-rays and radiography; 5.14 radiation protection in medicine; 5.15 health physics laboratory techniques; 5.16 radiological emergencies; 5.17 legislation and regulations; 5.18 organisation and administration of health physics services (2009 kit; not a topic of the current one); 5.19 duties of a Radiation Protection Advisor (2009 kit; not a topic of the current one).
- ARPAB:6 Assignment: a radiation protection plan (about 5000 words, defended orally); ARPAB:7 Syllabus for Practical Work with Radiation Monitors (selection, absorbers, locating hidden sources, source type, safe distances).
- Exams: Current kit (Version 4.2, June 2025): 2 h written paper of multiple-choice, short-answer and one long question with 70% in each section, a radiation protection plan of about 5000 words, a practical of about 20 min, an interview of about 30 min, and one year of relevant experience.

**C5. Other ANZ documents**
- RHSAC:1 (N5): Radiation Health and Safety Advisory Council letter of 8 December 2025 on a National Workforce Competency Framework for the safe use of radiation sources; no competency list is published in it; competencies were incorporated into the Australian Qualifications Framework in 2016 (statement in the letter; the units themselves not read); options named are inclusion in the RPS series or the National Directory for Radiation Protection. A CEO response (ARPANSA, 2026-07 file) was downloaded; its text was not itemised: NOT VERIFIED.
- NZ:RSO: New Zealand defines a radiation safety officer in the Code of Practice for Radiation Therapy (issued under s86 of the Radiation Safety Act 2016) as a person competent in radiation protection and safety designated by the managing entity. Seen only in a search excerpt: NOT VERIFIED.
- ARPS (Australasian Radiation Protection Society) own syllabus: none found; its only published scheme found is the joint ARPAB accreditation (C4).
- Not read: Queensland Health RSO approval page (HTTP 403); Victorian, SA, Tasmanian, NT, ACT RSO requirements; NZ Radiation Safety Regulations 2016; ARPANSA RPS F-1 full text; NDRP 2nd edition body; WA Qualifications Regulations 1980.

## D. Proposed modules

22 modules under the 11 fixed area keys. Line: `id` **Title**: scope. A: = IAEA ids (module ids, e.g. I.2), B: = ABHP ids, C: = ANZ ids; EX: = existing module that already covers the item well enough (item is also listed in A:B:C: so the check counts it once). "x-y" is a range of the listed ids in order.

### hpfundamentals
`hpnuclides` **Radionuclides, decay chains and sources of radiation**: decay, ingrowth, activation, natural and man-made sources, NORM, key radionuclides. A:I.1,I.2,I.4 B:RN,5.1,1.5 C:ARPAB:5.2,ARPAB:5.3,ARPAB:5.6,ARPAB:5.1 IAEA2:2 EX:atomnuc(I.2 basics)
`hpquantities` **Quantities and units for protection**: fluence, kerma, absorbed, equivalent, effective, operational quantities, neutron dose, interaction of radiation with matter for protection. A:I.3,II.1,II.2 C:ARPAB:5.4,IAEA2:3 EX:quantities,photons,particleint

### hpdosimetry
`hpextdose` **External dosimetry and personal monitoring**: monitoring programme design, TLD/OSL/EPD, extremity, neutron, dose reconstruction, records. A:V.1 B:1.4,2.3,P2C1 C:NSW:3.1.2,NSW:3.1.4,NSW:3.1.22,ARPAB:5.9,WA:c

### hpinternal
`hpintdose` **Internal dosimetry and bioassay**: intake modes, biokinetic models, bioassay, whole body counting, committed dose, DAC-hours, public dose from intakes. A:V.2,V.3 B:1.1,P2C1 C:ARPAB:5.10,NSW:3.1.5

### hpinstruments
`hpcounting` **Counting statistics, detection limits and quality control**: Poisson counting, LLD, decision level, control charts, DQOs. A:I.2 B:1.5,1.6 C:ARPAB:5.1,ARPAB:5.8 EX:statistics
`hpdetectors` **Survey and contamination instruments**: detector types, response, selection, calibration, performance tests, hidden-source practical. A:II.3 B:1.1,1.2,1.7,P2C3 C:ARPAB:7,ARPAB:5.8,NSW:3.1.8
`hpsampling` **Air, swipe and effluent sampling**: air samplers, filters, tritium and radioiodine media, swipes, release of equipment, ventilation tests. A:V.1 B:1.3,1.4 C:ARPAB:5.15

### hpshielding
`hpshieldcalc` **Shielding and dose-rate calculation**: point, line, area sources, buildup, beta and neutron shielding, temporary shielding, activation. A:I.3,II.2 B:3.4,3.5,P2C2 C:WA:b EX:linacshielding,roomshielding,brachysafety
`hpsourcecontrol` **Source control and contamination control**: containment, ventilation, air cleaning, PPE, respiratory protection, decontamination, inventory, sealed sources, access control, criticality safety. A:VI.2 B:3.1,3.2,3.3,3.5,3.6,3.7,3.8,4.4 C:NSW:3.1.15,NSW:3.1.16,NSW:3.1.18,NSW:3.1.20,NSW:3.1.13,WA:j
`hpnonionizing` **Nonionizing radiation safety**: lasers, UV, RF and microwave, EMR programmes and effects. B:2.3,5.1,P2S8,3.5

### hpenvironment
`hpwastetrans` **Radioactive waste and transport**: waste classes, discharges, NORM waste, transport regulations and packages, shipments. A:VII.8,VII.9 B:P2S3 C:NSW:3.1.21,NSW:3.1.25,RPSC1:3.3,IAEA2:11
`hpenviron` **Environmental monitoring and public dose**: effluents, REMP, pathways, meteorology, public dose, release reconstruction. A:IV.7,VI.3 B:P2S2,4.5,1.1 C:RPSC1:SB
`hpexisting` **Existing exposure situations**: radon, remediation, commodities, cosmic radiation, mining and processing. A:X.1,X.2,X.3,X.4,VII.7

### hpemergency
`hpemergency` **Emergency preparedness and response**: planning basis, protective actions, OILs, responder doses, medical response, public communication, lost sources, drills. A:IX.1,IX.2,IX.3,IX.4,IX.5,IX.6,IX.7,IX.8,IX.9,IX.10 B:4.2,P2S7 C:NSW:3.1.27,RPSF1:P9,IAEA2:12 EX:incidents
`hpaccidents` **Hazard analysis and accident case histories**: hazard identification, fault trees, design basis accident, criticality quick sort, case histories, safety assessment. A:IV.8,III.2 B:3.1,3.2,3.3,4.1 C:NSW:3.1.19,NSW:3.1.24,NSW:3.2,ARPAB:5.16,RPSF1:P8 EX:incidents

### hpregulation
`hpframework` **International system and regulatory framework**: ICRP, IAEA safety standards, BSS, legal framework, regulators, licensing, hierarchy, exemption, safety assessment of regulation. A:IV.1,IV.2,IV.3,IV.4,IV.5,IV.6,IV.9,IV.10,VI.1 B:2.1,2.2,2.4,2.5,P2S7 C:RPSC1:2.1,RPSC1:2.2,RPSC1:2.3,RPSC1:2.4,RPSC1:2.5,RPSF1:P1,RPSF1:P2,RPSF1:P3,RPSF1:P4,RPSF1:P5,RPSF1:P6,RPSF1:P7,RPSF1:P10,ARPAB:5.7,ARPAB:5.17,NSW:3.1.10,NSW:3.1.11,RHSAC:1,NZ:RSO EX:regulation
`hpprogramme` **Radiation protection programme and the RSO role**: occupational and public requirements, areas, local rules, records, committee, RSO duties and competence, ALARA, registers. A:VI.2 B:4.3,4.4,4.5,2.1 C:RPSC1:3.1,RPSC1:3.2,RPSC1:QE,RPSC1:SA,NSW:2.1.1,NSW:2.1.2,NSW:2.1.3,NSW:2.1.4,NSW:2.1.5,NSW:2.1.6,NSW:2.2,NSW:3.1.1,NSW:3.1.3,NSW:3.1.6,NSW:3.1.7,NSW:3.1.9,NSW:3.1.12,NSW:3.1.14,NSW:3.1.17,NSW:3.1.23,NSW:3.1.26,NSW:3.1.28,NSW:3.1.30,WA:a,WA:d,WA:e,WA:f,WA:g,WA:h,WA:i,ARPAB:3,ARPAB:4,ARPAB:5.18,ARPAB:5.19,IAEA2:1,IAEA2:6,IAEA2:7,IAEA2:8,IAEA2:9,IAEA2:10 EX:protectionpractice

### hpmedical
`hpmedicaluse` **Medical exposures and patient protection**: diagnostic, nuclear medicine, radiotherapy, justification, DRLs, release of patients, staff protection. A:VI.4,VIII.1,VIII.2,VIII.3,VIII.4 B:P2S4 C:ARPAB:5.14 EX:brachysafety,nucmed,linacshielding
`hpindustrial` **Industrial and research uses**: radiography, irradiators, gauges, tracers, isotope production, consumer products, universities. A:VII.1,VII.2,VII.3,VII.4,VII.5,VII.10 B:P2S6 C:ARPAB:5.13,IAEA2:4
`hpnuclear` **Nuclear installations and accelerators**: reactors, fuel cycle, accelerators, activation, health physics at facilities. A:VII.6 B:P2S1,P2S5 C:ARPAB:5.11,ARPAB:5.12

### radbio
`hpbioeffects` **Biological effects and risk for protection**: cell effects, tissue reactions, stochastic and hereditary effects, embryo and foetus, epidemiology, detriment. A:III.1,III.3,III.4,III.5,III.6,III.7 B:P2C4,5.1 C:ARPAB:5.5,IAEA2:5 EX:radiationrisk,cellradbio

### professional
`hptraining` **Training, communication and the work project**: trainer skills, training programmes, risk communication, project assignment, assignment for accreditation. A:XI.1,XI.2,XI.3,XI.4,XI.5,XI.6,XII B:5.2 C:ARPAB:6

## E. Check

The script below reads this file. It collects every `SRC:id` item declared in sections A to C (prose tokens plus the expanded ranges written in the script) and checks each appears in a section D line, and that D cites no undefined id; it also checks module ids are lowercase letters only, not in the existing list, within 14 to 22, and that area keys are the fixed ones. Run: `py -3 coverage_hp_check.py coverage_hp.md` after saving the block as that file (it is embedded here so only one file is delivered).

```python
import re, sys
t = open(sys.argv[1], encoding="utf8").read()
secA = t.split("## A. ")[1].split("## D. ")[0]
d = t.split("## D. ")[1].split("## E. ")[0]
# ids written as SRC:id in prose of A to C
defs = set(re.findall(r"IAEA:[IVX]+(?:\.\d+)?|ABHP:[0-9A-Za-z.]+?(?=[ :,;)]|$)|RPSC1:[0-9A-Z.]*[0-9A-Z]|NSW:2\.[0-9.]*[0-9]|RHSAC:1|NZ:RSO", secA))
defs |= {f"IAEA2:{n}" for n in range(1, 13)}
defs |= {f"ARPAB:5.{n}" for n in range(1, 20)} | {"ARPAB:3", "ARPAB:4", "ARPAB:6", "ARPAB:7"}
defs |= {f"RPSF1:P{n}" for n in range(1, 11)}
defs |= {f"NSW:3.1.{n}" for n in list(range(1, 29)) + [30]} | {"NSW:3.2"}
defs |= {f"WA:{c}" for c in "abcdefghij"}
need = {"ABHP:RN", "ABHP:P2C1", "ABHP:P2C4", "ABHP:P2S8", "IAEA:XII"}
assert need <= defs, need - defs
cited = set()
for line in d.splitlines():
    if not re.match(r"`([a-z]+)` ", line): continue
    for k in re.findall(r"(?<![A-Za-z])A:(\S+)", line): cited |= {"IAEA:" + x for x in k.split(",") if x}
    for k in re.findall(r"(?<![A-Za-z])B:(\S+)", line): cited |= {"ABHP:" + x for x in k.split(",") if x}
    for k in re.findall(r"(?<![A-Za-z])C:(\S+)", line): cited |= {x for x in k.split(",") if x}
    cited |= set(re.findall(r"IAEA2:\d+", line))
mods = re.findall(r"^`([a-z]+)` ", d, re.M)
existing = set("atomnuc quantities photons particleint ionchambers detectors refdosimetry reldosimetry smallfields invivo linacprinciples beamshaping othermachines photonbeams electronbeams beamdata tpsalgorithms conformalplanning imrtplanning electronplanning planimaging positioning igrt motion stereotactic specialtechniques brachysources brachysafety brachyplanning ldrbrachy imagingfundamentals ctsim mri nucmed kvunits kvdosimetry kvplanning protonphysics protonsystems mrlinac regulation protectionpractice linacshielding roomshielding incidents linacacceptance linacqa imagingqa tpsqa plancheck qualitymanagement cellradbio fractionation radiationrisk clinicalinduction anatomy statistics informatics ai montecarlo".split())
print("modules", len(mods), "collisions", [m for m in mods if m in existing], "dups", len(mods) - len(set(mods)))
print("areas", sorted(set(re.findall(r"^### (\w+)", d, re.M))))
print("declared", len(defs), "uncovered:", sorted(defs - cited))
print("undefined:", sorted(cited - defs))
```

Check result (run 1 December 2026): 22 modules, no id collisions, no duplicates, 11 area keys as fixed; 211 declared item ids (ABHP 40, ARPAB 23, IAEA 66, IAEA2 12, NSW 37, NZ 1, RHSAC 1, RPSC1 11, RPSF1 10, WA 10); uncovered: none; undefined cited: none. ARPAB:4.1 to 4.17 are covered through ARPAB:4. Coverage is by topic, not by Learning Objective: LO wording was not itemised.

### Things not read (NOT VERIFIED)
- IAEA TCS-18: Learning Objective wording, practical exercise lists and bibliographies were not itemised; the 2002 edition and any later revision after Rev. 1 (2019) were not looked for beyond the search result.
- IAEA TCS-85: year of publication and topic bodies.
- ABHP: the Part II pass mark (469/700); no per-question topic list beyond Section 4 and 5 of the prep guide; the prospectus pages 9-14 (fees, renewal) not read.
- ANZ: Queensland Health RSO page (HTTP 403); Victoria, SA, Tasmania, NT, ACT requirements; NZ Radiation Safety Regulations 2016 and RSO rules; ARPANSA RPS F-1 body; NDRP body; WA Qualifications Regulations 1980; the ARPANSA CEO response to the competency framework; the ARPS website (no syllabus found); whether the ARPAB kit v9 (2009) is current.

## F. Simulators and interactive tools, ranked

1. Counting statistics and detection limits: Poisson counts, background, LLD, decision level, Type I and II errors, control charts (ABHP 1.5, 1.6; ARPAB 5.1).
2. Survey meter and contamination monitor response and calibration: energy and geometry response, efficiency, dead time, selecting an instrument for a source, hidden-source search (ABHP 1.2, 1.7; ARPAB 7).
3. External dose from point, line and area sources with shielding and buildup, stay-times, neutron source dose (Part II.2, ABHP 3.5, P2C2).
4. Internal dose from intakes: biokinetic model, bioassay retention, committed effective dose, DAC-hours, TEDE sum (Part V.2, ABHP 1.4, 2.3).
5. Emergency dose assessment: plume and ground-shine, OILs, responder dose control, lost-source and criticality quick sort (Part IX, ABHP 4.2).
6. Decay chains and ingrowth: parent-daughter equilibrium, generators, activation, radon progeny.
7. Transport package classification: A1/A2 values, type of package, transport index, labels (VII.8).
8. Air sampling: sampler flow, filter loading, DAC calculation, effluent concentration to public dose (ABHP 1.3, 1.4).
9. Gamma spectroscopy: peak identification, efficiency calibration, interferences, MDA.
10. Personal dosimeter reader: badge response, extremity and neutron dose, dose record and compliance with limits.
