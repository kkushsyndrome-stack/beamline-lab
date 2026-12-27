# Pd-103 reference clarification, 27 December 2026

D-19 remains open. This comparison examines how the choice of reference affects the observed difference. The dose calculator retains the TG-43U1 consensus and the displayed comparison curves retain their historical tables. The bound-electron question (D-16) also remains open.

## Provenance and reproduction

- Source tree checked on `main`, initial HEAD `63ee0c4b99b783f87082da85ae13619660b7288b`.
- [CLRPv2 TheraSeed 200 page](https://physics.carleton.ca/clrp/egs_brachy/seed_database/Pd103/TheraSeed_200) links the light and heavy workbooks. The values come from `radial_dose` A/B/C rows 24/28/32/38. Column A is radius in cm, B is line-source gL, C is point-source gP. The model has 4.23 mm active length. The two Pd coating thicknesses are distinct source models. Neither is selected by tuning agreement.
- [Seltzer et al. 2003](https://nvlpubs.nist.gov/nistpubs/jres/108/5/j85sel1.pdf), Table 4 column f and footnote f, p. 350, describes the five soft lines in the historical experiment as a nominal emergent transaxial Pd-103 spectrum assumed for five source designs, including TheraSeed 200. This does not establish a model-specific spectrum or a soft-photon escape fraction. The CLRPv2 page separately offers a spectrum scored on its model surface. This analysis preserves the spectrum used in the original calculation.
- [Taylor, Yegin and Rogers 2007](https://physics.carleton.ca/sites/default/files/clrp/databases/seed/papers/Ta06b.pdf), Table II, p. 450, gives an older independent calculation for Thera 200, with columns labelled L = 4.2 mm and Point. It reports approximate statistical uncertainties of 1% at 5 cm and 2% at 10 cm for this source. The three references describe different calculations.

Run the following commands from the repository root.

```
python lab/validation/runs/2026-12-27/pd_reference/check_reference.py
node lab/validation/runs/2026-12-23/mu_between/pd_ff.mjs 4000000 20261230
node lab/validation/runs/2026-12-27/pd_reference/compare.mjs
```

`check_reference.py` downloads into memory only, checks upstream SHA256 values and exact cell values recorded in `references.json`. No workbook or PDF is retained. `pd_ff_rerun.txt` records the fresh run above. All six printed ratio/standard-error rows match the historical `pd_ff.txt` exactly, with zero rejection weights above one. The historical script and output remain unchanged. The rerun took 27 CPU seconds as reported by that script. The test uses the separate 3D point-source, track-length kerma experiment. XCOM data and line inputs are shared with the application, limiting independence.

## Arithmetic and limits

The historical script divides its point-source g by historical consensus **gL**, namely 0.302, 0.0887, 0.0262 and 0.00615 at 3, 5, 7 and 10 cm. `compare.mjs` reconstructs g from each printed ratio q and that denominator, then divides by each reference gP to match the point-source tally. It also records direct gL rebasing, explicitly labelled as unmatched geometry, to expose reference sensitivity. The retained precision of q and its standard error is only 0.001; six output decimals show arithmetic, not six-digit physical precision. The q-rounding bound is 0.0005 times historical gL divided by reference gP. At 10 cm for the light model it is approximately 0.000564. Scaled statistical errors exclude reference uncertainties and systematic errors.

For the form-factor case with rare high-energy lines, ratios using the light model’s point-source convention at 3/5/7/10 cm are 1.043014/1.053005/1.044399/0.963377 for soft escape 1, and 1.043999/1.057939/1.059958/1.037830 for escape 0.6. The same two 10 cm ratios against heavy gP are 1.061484 and 1.143519. This shift demonstrates why the historical 10 cm deficit cannot be read as a reference-independent engine bias.

The light workbook `TO Dose` L30 = 0.03166 (1 cm) and Y30 = 1.569e-6 (10 cm) imply gP(10) = 100 Y30/L30 = 0.0049557801642451. The `radial_dose` C38 value is 0.00545175854705. The implied value is 9.098% lower. Its origin is unresolved. The total-dose and primary/scatter-separated sheets are therefore not mixed with the radial-dose sheet for matching. This check documents the inconsistency without choosing an explanation.

Open issues include the model-specific emergent spectrum and normalization of rare high-energy photons, coherent-angle and bound-incoherent approximations, reference differences and the workbook inconsistency. Replacing a denominator or finding one near-unity ratio closes none of these issues. No acceptance tolerance was relaxed and no physical pass is claimed.

## Focused regression checks

The normal lab runner `node tools/run_tests.mjs --no-build brachy` passed all five entries. These included 176 checks from `t_brachy.mjs`, 49 anisotropy checks, the generator’s no-argument path, the question bank and a strict smoke test of 828 pages. The generator’s no-argument path did not calculate new curves. The About tests also passed. [Brachytherapy checks](tests_brachy.txt) and [About checks](tests_about.txt) record those runs.
