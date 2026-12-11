# Changelog

## Unreleased (branch project-excellence)

- Validation centre (`#validation`): the benchmark registry with references and their provenance, seeds and
  histories, results quoted from named runs, uncertainty bands, residuals and a register of open discrepancies.
- The version is set in one place, `lab/VERSION`; a release check confirms the installer, the change log, the
  guides and the built pages agree, that nothing loads from the network, and the release checksums.
- Continuous integration workflow (`.github/workflows/ci.yml`).
- The About page's validation method no longer says the Fano tests use a 1% tolerance: the suite accepts 2.5%.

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
