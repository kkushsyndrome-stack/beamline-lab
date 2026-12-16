# Changelog

## 3.0.2 (2026-12-16)

Missions
- The water tank's "find the fault" order now differs between trainees and stays the same for one trainee. Each saved
  record keeps a random offset (no personal data), and a trainee sees all 16 faults before any repeats. Older records
  keep their rotation.

Physics and validation
- The engine has a bound-incoherent scattering option (D-16), off by default: XCOM incoherent totals with Klein-Nishina
  angles weighted by S(x,Z)/Z (the exact 1s form for hydrogen, a two-parameter fit to the XCOM totals for the other
  elements). With it on, thin-sphere absorption in water is within 3% of NIST mu_en/mu from 30 to 140.5 keV (0.84 to
  0.96 with it off). It stays off because the pre-registered brachytherapy gate (D-19) fails: with it on, Pd-103 at
  10 cm reads 0.753 of the model 200 consensus (0.721 with the corrected inversion below) against a limit of 0.849.
  With the option off, every result is unchanged.
- D-19: the brachytherapy sources are bare nuclide lines in water, compared with consensus data for encapsulated seeds
  (Pd-103 model 200; for I-125 the 6711, identified from its dose-rate constant), so the comparison is not
  like-for-like. A corrected line-to-point inversion closes within 0.28% but is kept as a patch, because it takes an
  Ir-192 noise check past its limit. Records: validation/runs/2026-12-16/d16 and d19.

Data and notices
- THIRD_PARTY_NOTICES.md and About > Data name the NIST XCOM element tables that the engine embeds.

## 3.0.1 (2026-12-16)

Physics
- Nuclear medicine (D-18, closed): the water-sphere photon walk no longer books coherent scattering as absorbed. A
  coherent event now changes the photon's direction and deposits nothing, using the engine's coherent data and angular
  sampling. Energy absorbed per interacting photon in a thin sphere at 30 keV falls from 0.5024 to 0.3752 (the
  engine's own value is 0.3733). Absorbed fractions in 30 mL: 0.0424 to 0.0357 at 112.9 keV and 0.0437 to 0.0423 at
  208.4 keV. S values in 30 mL (mGy per MBq h): Lu-177 2.5679 to 2.5663 and I-131 3.7497 to 3.7481; the lesion
  example moves from 19.724 to 19.716 Gy. Every moved number is in validation/runs/2026-12-16/d18/NOTES.md; no
  expected test value changed.
- Open (D-16): with coherent scattering no longer counted, the free-electron Compton treatment at low energy shows in
  this walk: thin-sphere absorption is 0.84 to 0.96 of what the NIST energy-absorption coefficients imply at 60 to
  140 keV.

Tests and build
- The test runner builds the page before testing; `--no-build` skips that, and continuous integration, which builds
  first, passes it.
- The worked-problem number test skips its comparison with the earlier question bank when that commit is not in the
  checkout. Continuous integration checks out a single commit, and the 3.0 check failed there for this reason alone.

## 3.0 (2026-12-16)

The calm interface
- Calm page layout on every section: boxes in the first view at 1280 px fall from 141 to 41 across the 41 routes, and from
  15 to 4 on the most crowded page. Secondary panels are folded and secondary actions sit in More menus.
- Ctrl+K is the one search, from an index built at build time.
- Page changes animate through the view transition (BL.swapView), behind the reduced-motion setting.
- The layout audit is clean at 1280, 1024, 768 and 375 px in light and dark.

Accessibility
- Every page change moves focus to the heading and makes one announcement; results go through one status region.
- Every chart has a table, a one-sentence summary and keyboard zoom.
- Motion that starts by itself can be paused. The particle-track replay stands still under Pause motion and reduced
  motion, showing the complete tracks at once; a recorded clip still plays its replay.
- Forced-colors and contrast rules are in, --s2 and --s3 reach 3:1 on the light theme, and pages reflow at 320 px.
- Keyboard ways for the MLC pattern, the Winston-Lutz ball, the bench, the contrast map, the imaging window and the
  image-quality regions.

The 3D views
- A high-dynamic-range drawing path, picking, preset views, an object list and clips on the 3D views.
- Planning, CT and MR views use the new drawing path; the CT room is a sixth view, labelled "Generic CT scanner,
  schematic: not any manufacturer's machine".
- The colour test reads 0/255 on all six 3D views on both drawing paths. The inset no longer takes the main view's glow
  (0/255, was 87 and 130/255). Hovering a beam no longer changes isodose pixels (a difference of up to 46/255 was fixed).

Physics and validation
- Validation centre (#validation): the benchmark registry (18 benchmarks) with references and their provenance, seeds
  and histories, results quoted from named runs, uncertainty bands, residuals and a register of discrepancies.
- The About > Validation table is generated from the registry. The About page no longer says the Fano tests use a 1%
  tolerance: the suite accepts 2.5% or 3 standard errors.
- Coherent scattering (D-03): Rayleigh events scatter with no energy deposited. Collision kerma at 1.26 and 5.95 MeV is
  now within 0.6% of fluence times mu_en (was +1.4% and +0.65%). Every moved test value is recorded in
  validation/runs/2026-12-14/after_coh/NOTES.md.
- The germanium detector branch subtracts the coherent share (D-13). The brachytherapy tables were regenerated (D-14).
  The thin-slab and skin-surface checks are labelled regression checks (D-15, D-17).
- Open limitations:
  - D-01: the large-cavity Fano result stays at a 2% limitation. The scattering-kick scheme removed the 6 mm deficit but
    failed the electron R50 gates (+2.9% at 5 MeV and +2.1% at 10 MeV against 2%), so the path-length correction stays.
    A fix that keeps thin-layer scattering, and the thin-gap excess, remain open.
  - D-19: the regenerated I-125 table read above the TG-43U1 consensus (1.052 at 2 cm to 1.290 at 10 cm), cause not
    established. The I-125 and Pd-103 tables are the earlier ones restored, with a label on the brachytherapy page and in
    About > Limits; Ir-192, Co-60 and Cs-137 stay as regenerated. The bound-incoherent change halves the I-125 excess
    but leaves 3 cm over the 5% gate, so it was not adopted.
  - D-03: a residual at 14.7 MeV is open. D-16: the photoelectric remainder is mostly the difference between
    Klein-Nishina and bound-incoherent scattering (low priority).
  - D-05: the two-dimensional slice approximation is not quantified; a 3D reference is needed.
  - D-09: the generic 18 MV beam is harder than typical clinical values and has not been rerun.
  - D-10: the cobalt-60 depth dose is compared across different field geometries (strip against 10 x 10 cm2).
  - D-11: the Spencer-Attix reference 1.133 cannot be separated from the ICRU 90 value; TRS-398 Revision 1 was not opened.
  - D-12: the steel tenth-value layer is not like-for-like (material density and quantity read).
  - D-17: the brachytherapy skin-surface check has no sourced reference.
  - D-18: the nuclear-medicine water-sphere photon walk books coherent scattering as absorbed.

The learner record and missions
- A mission credits only what the trainee does after Start, and a completed mission says how many steps were taken. Start
  restores the mission's set-up on every mission (137 missions clean, none on the known-gap list).
- The record compares written answers with the model answer, takes a module's practical share from the questions of its
  finished tutorials, and never raises a module on an older record.
- A table by learning outcome, with CSV.
- Kept MU data is never discarded on Start.

Questions and papers
- Worked problems take typed numbers (all 325 have numerical entries).
- New papers for the imaging and health physics pathways; a time choice on every paper.
- Papers record a worked problem as secure only when its numbers were right, and orals are not topped up from outside
  their categories.

Build and release
- The version is set in one place, `lab/VERSION`; a release check confirms the installer, the change log, the guides and
  the built pages agree, that nothing loads from the network, and the release checksums.
- Continuous integration workflow (`.github/workflows/ci.yml`). Full tier 115 of 115.

## 2.1 (2026-12-08, tagged v2.1)

- Licence: the project is now open source and not for profit. The code is under the MIT licence and the teaching
  content (lessons, tutorials, practicals and questions) is under CC BY 4.0. The setup shows the licence for
  information and no longer asks anyone to accept terms.
- Instrument workspace: experiment apparatus, acquisition and scored results are connected across the offline
  workbenches, and the experimental bench has an inspector.
- MR physics lab: an engine (Bloch simulation, signal equations, FFT, phantoms, k-space helpers) and nine parts in
  teaching order, from image and contrast to quality assurance, with 36 set-ups and 27 missions.
- MR physics lab: nine guided practicals and 60 questions with worked solutions. Limits and criteria are cited from the
  ACR phantom test guidance (2022), the MHRA guidance (2026) and other published documents.
- Correctness fixes in the engine: uncertainty from runs on worker threads is no longer inflated, absorption edges are
  exact in transport, and the six megavoltage spectra are regenerated.
- Correctness fixes in physics: NCRP 151 leakage tenth-value layers in shielding, the phantom scatter factor in monitor
  units at fixed SSD, one CT dose scale across the X-ray page and the CT simulator, and one exact gamma routine for both
  pages.
- Trust fixes: missions credit nothing until the trainee acts, progress separates attempted from secure, and own data
  stays out of the exported progress file unless chosen.
- Saved progress carries a version and reports a failed save. The build fails when a source file is left out.
- Accessibility: page language, a title for each route, a skip link, top-level headings, a visible slider focus ring,
  control borders at 3:1 and 36 px touch targets.
- Fixes after the independent review: the notice that progress is not being saved is shown in every failure case, and the
  progress file is built from the window's own state.
- Fixes after the independent review: one counting rule for the home page, the About page, the Questions page and the
  progress file, and five missions that gave credit by a side route now need the task itself.
- Fixes after the independent review: ambient dose coefficients from the full ICRP 74 table, dose rate behind shields
  summed over the photon lines, and the mammography dose comparison made at equal entrance air kerma.
- Installer metadata names both copyright holders.
- Tests: new tests for the worker path, platform, drawing, missions, record, clinical physics, beams, engine, imaging and
  content, tests for each MR part, and a full tier in the runner.
- The version is 2.1 in the page, the setup and the launcher.

## 2.0 (2026-12-03)

- First release of the teaching simulator and study platform for medical physics trainees on the radiation oncology,
  diagnostic imaging and health physics pathways.
- Monte Carlo and analytic simulators, 3D views, guided tutorials, missions and an exam-style question bank with worked
  solutions.
- A single-file offline program with embedded fonts and no network requests.
- A Windows setup program built with the .NET Framework C# compiler.
- The SIL Open Font License text for the embedded fonts, installed with the third-party notices.
- Ariadne Brodmann recorded as joint copyright holder.
