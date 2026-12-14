# Sources read for discrepancy D-07 (accessed 2026-12-14)

Only what was opened in this task is recorded. PDFs are kept outside the repository.
"read" = opened and the number seen; "not opened" = could not be read.

## 1. R50 of monoenergetic electrons (BM-R50-001)
- Code: 5, 10, 15, 20 MeV give 1.952, 4.138, 6.32, 8.451 cm; broad beam, test within 2 %.
- Source: Rogers and Bielajew 1986, Med Phys 13:687, **Table III** (printed p. 693, just before the p. 694 header; the page footer in the text layer is ambiguous). Free copy: https://people.physics.carleton.ca/~drogers/pubs/papers/RB86.pdf. **Read.**
- Table III: "R50 ... broad parallel beam calculations done with EGS4 using the 1983 stopping powers", for SSD infinity, 100, 80, 50 cm. The text layer is OCR-garbled and its energy labels are shifted. The infinite-SSD column reads 1.097, 1.952, 3.265, 4.138, 6.320, 8.451, 12.56, 16.39, 19.88 cm, with 1-sigma digits in brackets (e.g. 4.138(8), 8.451(18)). The row labels are inferred as 3, 5, 8, 10, 15, 20, 30, 40, 50 MeV. Check against the paper's Eq. (2), E0/R50 = 2.806 - 0.4288 ln R50 + 0.1056 (ln R50)^2 (E0 in MeV, R50 in cm). A referee checked the corrected form against all five labelled rows and it confirms the inferred labels: R50 1.097, 1.952, 4.138, 6.320 and 8.451 cm give 3.04, 5.01, 9.97, 15.01 and 20.04 MeV, that is 3, 5, 10, 15 and 20 MeV.
- Implication: the code's four numbers match the source, but the table is for SSD infinity (broad parallel). The EGS4 uncertainty is about 0.2 % (last digit 8 on 4.138; 18 on 8.451). TG-25 (aapm.org) returned HTTP 403: not opened, not needed.
- Recommendation: **keep the four values**. Change provenance to "read, Table III, SSD infinity column; row labels inferred and cross-checked with Eq. 2". Add the stated 1-sigma and 'broad parallel beam, 1983 stopping powers'.

## 2. PSTAR proton range in liquid water (BM-PSTAR-001)
- Code (test_engine.mjs line 106): CSDA range 0.1230, 2.227, 7.718, 15.77, 25.96, 37.94 g/cm2 at 10, 50, 100, 150, 200, 250 MeV; the printed note lists stopping power 5.445 MeV cm2/g at 150 MeV.
- NIST pages: https://physics.nist.gov/PhysRefData/Star/Text/PSTAR.html **read**; it has no data. The table URL ap_table.pl?matno=276 (GET) returns "Request Invalid": the tables are form-only, and no form was submitted. **NIST table not opened.**
- What was read: a static HTML copy of the PSTAR "WATER, LIQUID" output, headed "PSTAR : Stopping Power and Range Tables for Protons", mirrored by the GAMOS project (CIEMAT): https://fismed.ciemat.es/GAMOS/download/GAMOS.6.2.0/windows/GAMOS.6.2.0/data/StoppingPowers/WATER,%20LIQUID.html. **Read, but a third-party mirror, not NIST's own page.**
- Mirror columns: electronic / nuclear / total stopping power; CSDA; projected range. CSDA g/cm2: 10 MeV 0.1230; 50 MeV 2.227; 100 MeV 7.718; 150 MeV 15.77; 200 MeV 25.96; 250 MeV 37.94. Stopping power at 150 MeV: electronic 5.443, nuclear 2.001E-3, total 5.445 MeV cm2/g.
- All six ranges agree with the code. The 5.445 is the **total**, not the electronic, stopping power; relabel it.
- I-value: PSTAR help page (https://physics.nist.gov/PhysRefData/Star/Text/programs.html, read) says it uses the mean excitation energies of ICRU Report 37 and gives no water number. The mirror's composition page returned 404. An open paper (Strait, JINST 19 P01009, 2024, open access, read) states ICRU 37 gives (75 +- 3) eV for liquid water. The value 75 eV is therefore ICRU 37 as reported by that paper, not read on a NIST page.
- Recommendation: **keep the values**; relabel as "read in a mirror of the PSTAR table; NIST's own form output not opened; to be confirmed by the owner from the NIST form". Fix the 5.445 label (total).

## 2b. ICRU Report 90 water I-value (independent-reference question)
- Strait, JINST 19 P01009 (2024): "ICRU-90 recommended value for liquid water is (78 +- 2) eV"; ICRU 37 is (75 +- 3) eV. **Read** (https://iopscience.iop.org/article/10.1088/1748-0221/19/01/P01009/pdf).
- Burigo, arXiv:1812.07877v2 (2019), carbon ions, 250 MeV/u: stopping-power ratios "0.5 % lower for Iwater = 78 eV" than for 75 eV (Fig. 2). **Read.** This is a carbon-ion statement. No free source opened gives the change in proton CSDA range. By the Bethe formula a roughly 0.5 % lower stopping power gives a roughly 0.5 % longer range (an inference, not a source statement). ICRU 90 itself was not opened.
- Recommendation: state that PSTAR (75 eV) and ICRU 90 (78 eV) differ in range by a few tenths of a percent to about half a percent, far inside the 1.5 % tolerance, but label this as inferred until a proton-range source is read.

## 3. Spencer-Attix water/air ratio for cobalt-60 (about 1.133)
- Code: 1.133 quoted in test_lab.mjs line 145 and src/mods/about.js; the engine gives 1.130 (restricted).
- IAEA TRS-398 (2000), https://www-pub.iaea.org/MTCD/Publications/PDF/TRS398_scr.pdf, **read**: Appendix II, section II.2.1 "Value for sw,air in 60Co": "sw,air = 1.133 ... calculated by Andreo et al. [80]", standard uncertainty 0.5 %, plus 0.1 % beam-assignment. (It is on the page after printed p. 174.) Stopping powers: Spencer-Attix, cut-off 10 keV (section 1 text).
- TRS-398 Rev. 1 (2024): **not opened** (not found as a PDF). Secondhand only: Burigo 2019 Table 1 (read) lists "(1.127)" for ICRU 90 data, a 0.5 % drop. This is a research paper, not TRS-398 Rev. 1.
- Recommendation: **keep 1.133, cite TRS-398 Appendix II.2.1 with 0.5 % uncertainty**; add 1.127 (ICRU 90, Burigo) as the new-data value. The engine's 1.130 sits between them; the check cannot separate 1.133 from 1.127 (0.5 %).

## 4. Cobalt-60 PDD at 10 cm (BM-CO60-001)
- Code (earlier version): 59 % "for 10 x 10 cm2" vs 59.4 % for a 5 cm strip at SSD 100 cm. The current engine run gives 58.7 % at 10 cm for the strip (validation/runs/2026-12-14/truth_pdd.txt).
- Source: Podgorsak (ed.), Radiation Oncology Physics (IAEA 2005), https://www-pub.iaea.org/MTCD/Publications/PDF/Pub1196_web.pdf. **Read.** Table 6.2 (printed p. 182, SSD 100 cm): PDD(10, A, 100, Co) = 58.7 for 10x10, 53.3 for 5x5, 61.6 for 15x15, 44.7 for 0x0 (calculated). Table 6.4 (p. 183): 59 for 10x10, SSD 100 cm.
- Recommendation (as adopted in the registry, BM-CO60-001): **plot the reference as 58.7 (Table 6.2, 10 x 10 cm2, SSD 100 cm); cite Table 6.4 (59, rounded)**. The comparison is a 10 x 10 cm2 field against the engine's 5 cm strip (D-10), so it is a loose comparison and not a like-for-like agreement: a strip is not a 5 x 5 square (53.3) either, and the handbook gives 61.6 for 15 x 15 cm2.

## 5. Steel tenth-value layer at 6 MV (BM-TVL-001)
- Code (earlier version): 10 cm "from NCRP 151". The current engine gives 9.59 +- 0.03 cm at 6 MV and 10.71 +- 0.03 cm at 18 MV (iron slab, validation/runs/2026-12-14/truth_tvl.txt).
- NCRP 151: **not opened**.
- IAEA Safety Reports Series No. 47 (2006), https://www-pub.iaea.org/MTCD/Publications/PDF/Pub1223_web.pdf, **read**: Table 4 "TVL for 60Co and X ray energies (approximate values based on large attenuation)", steel (7800 kg/m3), primary beam: Co-60 71 mm, 4 MV 91, **6 MV 98**, 10 MV 105, 15 MV 108, 18 MV 111 mm. Secondary beam at 6 MV: 80 mm. It gives one TVL per energy, not TVL1 and TVLe. Credits: "Adapted from Varian Associates"; Co-60 from NCRP Report 49 (1976). **It does not credit NCRP 151.**
- IAEA training slides (Part 7, slide 60) give a steel row of 9.1 to 11 cm citing Cember 1992 and Siemens 1994 (secondary; column alignment ambiguous). Not used.
- Recommendation: **correct the reference to 9.8 cm (IAEA SRS-47 Table 4, primary beam, 6 MV)** and drop the NCRP 151 attribution. The current engine's 9.59 cm at 6 MV is 2.1 % below 9.8 cm, and its 10.71 cm at 18 MV is 3.5 % below the 111 mm of the same table, but the engine slab is iron at 7.874 g/cm3 and the reading is the transmitted energy share, so the comparison is not like-for-like (D-12). Say "approximate, one TVL".

## Summary
R50: confirmed from the paper. PSTAR: confirmed from a mirror; fix the stopping-power label. 1.133: confirmed in TRS-398 App. II.2.1. PDD: 59 and 58.7 read. TVL: reference is 9.8 cm from SRS-47, not 10 cm from NCRP 151.
