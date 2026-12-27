# Reference runs needed from an independent code

## Why, and what comes back

The benchmark registry (`lab/validation/benchmarks.json`) marks nine benchmarks `needs_independent_reference`. The registry contains no independent EGSnrc or Geant4 run files. This document describes the requested comparisons. Preliminary checks of individual observables do not satisfy the full protocols below. Engine numbers are quoted from the registry.

Return for each run the input files (geometry, source, transport parameters, scoring) and the run file described at the end. A result without its input files will not be recorded. Send no patient or vendor data.

Priority: **P1** BM-GEOM-001 and BM-MV-001 (D-05, D-08, D-09), BM-CO60-001 (D-07, D-08, D-10). **P2** BM-R50-001 (D-07), BM-CAV-001 (its 1.5 % noise cannot show sub-percent agreement). **P3** BM-BRAGG-001 (D-04), BM-MAG-001 (electron return, no open discrepancy). BM-PSTAR-001 is described in its own entry below (P3). BM-TVL-001 is not covered here: its comparison is like for like since 23 December 2026 (D-12, closed).

## What the engine does

A 2D grid uniform in z with 3D directions. Photon attenuation includes coherent (Rayleigh) scattering, which the engine samples as a change of direction with no energy transfer. Its angles are approximate: atomic form factors are not carried, and each element uses the Thomson distribution inside a forward cone sized to reproduce the XCOM cross-section (header of `lab/src/engine.js`). Before 14 December 2026 the engine booked it as absorption (D-03, `validation/runs/2026-12-14/kerma/REPORT.md`). There is no fluorescence; Compton is Klein-Nishina on free electrons; pair production above 1.022 MeV. Electrons: restricted Bethe loss, delta rays above 30 keV, discrete bremsstrahlung (screened Bethe-Heitler) above 10 keV, Highland multiple scattering, steps of at most 8 % loss. Photons below 10 keV and electrons below 30 keV (kinetic) stop on the spot (`lab/src/engine.js`).

## Settings for every run

| Item | Requirement |
|---|---|
| Run A, engine-matched | EGSnrc: bound Compton off, relaxation off, Bethe-Heitler bremsstrahlung; Rayleigh on, with a Thomson-like forward-peaked angular distribution if the code allows, since the engine samples coherent scattering with approximate angles and no energy transfer (if the code cannot match the angles, say so). Rayleigh off is not matched: it attenuates less than the engine by coh/mu, about 3 % at 100 keV (NIST XCOM). Geant4: no fluorescence if the list allows; same Rayleigh note |
| Run B, best physics | Same, with bound Compton, relaxation, Rayleigh with atomic form factors and NRC bremsstrahlung on; A to B shows what the engine omits or simplifies |
| Cuts | EGSnrc: AE = ECUT = 0.541 MeV total (30 keV kinetic), AP = PCUT = 0.010 MeV. Geant4: cuts giving about 30 keV (electrons) and 10 keV (photons) in each material; report the thresholds |
| Transport (recommended) | EGSnrc: EXACT boundary crossing, PRESTA-II, ESTEPE stated. Geant4: `G4EmStandardPhysics_option4` (TOPAS `g4em-standard_opt4`), step limits stated |
| Density and I | Use the table below; if the code cannot, use its defaults and say so |
| Statistics | k=1 per point; at least 10 independent batches |
| Header | Code and version, physics settings, histories, seed, date, machine |

Materials (from `MATERIAL_DATA`, `lab/src/engine.js`):

| Material | Density (g/cm³) | I (eV) | Composition by mass |
|---|---|---|---|
| Water | 1.0 | 75.0 | H 0.111898, O 0.888102 |
| Air | 1.205e-3 | 85.7 | C 0.000124, N 0.755268, O 0.231781, Ar 0.012827 |

Photon spectra are line lists (energy in MeV, share of photons, i.e. fluence weight) in `lab/src/spectra.js`: `co60` (1.173 and 1.332, equal weight), `mv6` (49 lines, 0.101 to 6.5076, mean 1.795) and `mv18` (49 lines, 0.2528 to 18.7369, mean 4.597). Export each as a line file and send it with the inputs. They contain no vendor data.

## The beam geometry used by the photon benchmarks (scene `pdd`)

Water fills a bench of 40 cm (depth, x) by 25 cm (y), cells 0.25 cm, surface at x = 0. An ideal point source (no head, collimator, filter or off-axis softening) sits one SSD from the surface on the axis (y = 12.5 cm). The field is the width given at the surface; intensity falls as 1/r². Dose to water, normalised to the maximum of the smoothed curve.

- **Strip (2D equivalent):** w cm in y by L cm in z at the surface, L at least 60 cm (state L). The engine does not diverge in z; note in the header that a point source does.
- **Square (conventional):** s by s cm at the surface, same source.
- Phantom at least 40 cm deep and 40 cm wide. Score in voxels 0.25 cm deep, 1.5 cm in y and z, on the axis.

## P1. BM-GEOM-001 and BM-MV-001 (D-05, D-08, D-09)

| Item | Requirement |
|---|---|
| Quantities | Dose at 5, 10 and 20 cm (percent of maximum); depth of maximum; TPR20,10 as the engine computes it (1.2661 × D20/D10 − 0.0595) and true TPR (SDD 100 cm, 10 × 10 cm² at the detector); output = dose at 10 cm per unit primary fluence on the axis at the surface (dose per history × beam area, Gy cm²) and its ratio to the 10 × 10 square; 20 to 80 % penumbra (mm) at 10 cm |
| Beams | `mv6` at SSD 100 and 80; `mv18` at SSD 100 (BM-MV-001) |
| Fields (GEOM) | Strips w = 1, 2, 5, 10, 20 cm. Squares s = 1, 2, 5, 10, 20, 40 cm. Engine's own case: strip 5 cm, whose scatter matches a square of about 8.5 cm at 10 cm depth (BM-GEOM-001) |
| Uncertainty | To be set by the runner for k=1 below 0.3 % on each dose point (below 0.5 % for 1 cm fields) |
| Acceptance | `as_coded`: none. Rule (registry): within 1 percentage point of a read dataset for a stated machine class; GEOM: the registry's rule covers squares against published data; for the strips themselves it is to be set by the runner before the run |

Strips and squares are both required for every beam: D-05 is quantified as strip w against square s. The engine's own answer is in BM-GEOM-001; most needed are 18 MV strips, fields of 1 to 3 cm, strips of 20 cm and 12 MeV electrons.

## P1. BM-CO60-001 (D-07, D-08, D-10)

Same geometry and quantities as above, SSD 100 and 80. Use a real unit's spectrum as well as the two lines (`co60`), and if possible the electrons of a real unit: the spectrum explains only 0.7 of the 1.7 points of D-10. Give also the tissue-air ratios of the 10 × 10 cm² field at 5, 10 and 20 cm, which need no dose at the maximum. Fields: strip 5 cm, squares 5, 10 and 20 cm. Uncertainty: below 0.2 % at 10 cm. Acceptance (registry): within 2 percentage points of a read reference value; `as_coded`: none. A table read from BJR Supplement 25, with its page, is welcome as a separate file.

## P2. BM-R50-001 (D-07)

| Item | Requirement |
|---|---|
| Quantity | R50 in cm, at 5, 10, 15 and 20 MeV (kinetic) |
| Geometry | Water, broad parallel beam at normal incidence, laterally infinite (the engine mirrors its top and bottom edges), depth to 0.62 E + 1 cm, 0.05 cm depth bins, depth dose taken as energy deposited per depth bin summed over the full plane |
| R50 definition | Engine method: maximum of the 5-bin running mean, then the first bin where the raw curve falls below half of it, interpolated linearly. Report that, and your own method if different |
| Settings | Runs A and B; ESTEPE and cuts as above |
| Uncertainty | The suite prints none. Recommended: k=1 below 0.2 % of R50, one tenth of the 2 % tolerance (to be set by the runner) |
| Acceptance | `|r50/ref - 1| < 0.02` |

## P2. BM-CAV-001

| Item | Requirement |
|---|---|
| Quantity | Dose ratio water/air: mean dose in the two 0.2 cm water layers touching the cavity, divided by the dose in the air. Also the Spencer-Attix water/air stopping-power ratio (Δ = 30 keV) from the same run's electron fluence in the cavity position without the cavity |
| Geometry | Water slab 3.2 cm thick, laterally infinite (use at least 100 cm square, or periodic/reflecting edges, and show the answer no longer changes with width). Air cavity 0.2 cm thick at depth 1.5 to 1.7 cm. Water layers at 1.3 to 1.5 and 1.7 to 1.9 cm. Vacuum outside the slab |
| Source | Monoenergetic 1.25 MeV photons, parallel, normal incidence, over the whole face |
| Settings | Runs A and B. egs_chamber or cavity is acceptable; describe any variance reduction |
| Uncertainty | The registry gives one standard error of 0.017 on 1.121 (about 1.5 %) from 4,000,000 histories. Scaling as 1/√N, 0.2 % needs about 4e6 × (1.5 / 0.2)² ≈ 2.3e8 analogue histories in the engine's scheme; fewer with valid variance reduction. State the achieved value |
| Acceptance | `|ratio/(Lw/La) - 1| < max(0.02, 3 err/ratio)`; the registry aim is 1 % |

## P3. BM-BRAGG-001 (D-04)

| Item | Requirement |
|---|---|
| Quantities | Integral depth dose (energy per depth bin, summed over the whole lateral plane) at 70, 150 and 230 MeV: depth of the peak, distal 80 % depth R80, 80 to 20 % fall-off, peak-to-entrance ratio (peak bin over the bin at 0.50 to 0.75 cm), and the share of the incident energy not deposited in the phantom |
| Geometry | Water, at least 40 cm deep and 30 cm wide laterally; parallel beam at normal incidence, 4 cm wide, mono-energetic, no energy spread, starting at the surface; 0.25 cm depth bins (the engine's) and 0.05 cm bins |
| Physics | Geant4: recommended `G4EmStandardPhysics_option4` with a binary-cascade list (TOPAS `g4h-phy_QGSP_BIC_HP`), plus a run with nuclear interactions off. I = 75.0 eV for water, plus a run with the code's default I |
| Uncertainty | To be set by the runner for k=1 below 0.1 % of R80 and below 1 % of the peak-to-entrance ratio |
| Acceptance | `|r80/csda - 1| < 0.02`, against the engine's own CSDA range; for an independent reference, the code's own R80 replaces the CSDA range |

## P3. BM-PSTAR-001 (D-04)

An independent proton range in liquid water, to test what PSTAR cannot: the engine and PSTAR share Bethe theory and I = 75 eV, so agreement between them does not test the I-value (D-04; I = 78 eV, ICRU Report 90, lengthens the range by 0.49 to 0.78 %, `validation/runs/2026-12-14/prange_ivalue.txt`).

| Item | Requirement |
|---|---|
| Quantity | CSDA range (g/cm²) and mean projected range in liquid water at 10, 50, 100, 150, 200 and 250 MeV, the energies of the engine's check |
| Reference | Either measured ranges (published, with their uncertainty and page), or a Geant4 or TOPAS run with I stated: 75 eV and 78 eV, `G4EmStandardPhysics_option4` |
| Uncertainty | k=1 below 0.1 % of the range for a simulation; for measurements, as published |
| Acceptance | Registry: the engine's range within 1.5 % of the reference; the run shows whether 75 or 78 eV is closer |

## P3. BM-MAG-001 (electron return effect)

| Item | Requirement |
|---|---|
| Quantities | Dose at 11.5 to 12 cm and at 17 to 17.5 cm depth, each divided by the dose at 9 to 10 cm, with B = 0, 0.35 and 1.5 T; depth of maximum at 0 and 1.5 T for water only; the depth-dose curve |
| Geometry (scene `ere`) | Water 0 to 12 cm, air 12 to 17 cm, water 17 to 40 cm. Field uniform over the whole bench, perpendicular to the beam axis and along the strip's long axis (z). Source: `mv6`, SSD 100, field 6 cm wide at the surface. Depth band 2 cm wide across the axis |
| Strip and square | Strip: 6 cm in y by at least 60 cm in z, B along z. Square: 6 × 6 and 10 × 10 cm², B perpendicular to the beam and to one field edge. Report both, to separate D-05 |
| Physics | A code with magnetic-field transport (EGSnrc EMF macros, or Geant4). State the field-step control, the field sign convention and which side the dose shifts to. Runs A and B |
| Uncertainty | To be set by the runner for k=1 below 0.5 % on the ratios |
| Acceptance | `as_coded` covers only the vacuum orbit (`|dx/2r - 1| < 0.01`); the electron return effect has none, so the registry rule is to be written when the numbers exist |

## Run file format

Name: `lab/validation/runs/<date>/ref_<code>_<bm>.txt` (for example `ref_egsnrc_BM-R50-001.txt`). Header lines start with `# ` and hold the items in the header row above. Then one line per point; group 1 is the value and group 2 its k=1 uncertainty, so `lab/tools/bench_record.mjs` can match each line with a regex.

| Benchmark | Line pattern (the regex that will match it) |
|---|---|
| BM-R50-001 | `R50 <E> MeV: <v> +- <u> cm` → `R50 5 MeV: ([0-9.]+) \+- ([0-9.]+) cm` |
| BM-CAV-001 | `CAV dose ratio water/air: <v> +- <u>` and `CAV Spencer-Attix water/air (Delta 30 keV): <v> +- <u>` |
| BM-BRAGG-001 | `BRAGG <E> MeV R80: <v> +- <u> cm`, and likewise `peak`, `falloff`, `peak/entrance`, `energy not deposited` |
| BM-MAG-001 | `ERE <b0\|b035\|b15> <geometry> D(11.5-12)/D(9-10): <v> +- <u>` and `D(17-17.5)/D(9-10)`; geometry is `strip6`, `sq6` or `sq10` |
| BM-CO60-001, BM-MV-001, BM-GEOM-001 | `PDD <spec> SSD <ssd> <field> <quantity>: <v> +- <u> <unit>` with `<field>` = `strip<w>` or `sq<s>` and `<quantity>` one of `dmax`, `D5`, `D10`, `D20`, `TPR20/10`, `TPRtrue`, `output`, `output/sq10`, `penumbra` |

Use plain decimals with no separators. After the point lines add the depth-dose table (depth in cm, dose, k=1 uncertainty) under a `# curve` heading. List the input files with sha256 checksums in the header.
