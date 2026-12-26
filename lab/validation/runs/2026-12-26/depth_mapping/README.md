# D-21 depth mapping diagnostic, 26 December 2026

This is a retrospective reproduction using saved, rounded strip3 transport output. It is not a new transport run, a planning calibration, an independently validated dose model, or a preregistered experiment. The prior reviewer had already inspected these validation sets. Freezing the training split in this script prevents refitting to them here; it does not restore prospective independence.

From the repository root run:

```text
node lab/validation/runs/2026-12-26/depth_mapping/diagnostic.mjs
node lab/tools/t_strip_square.mjs
```

The first command writes `results.json` (source hashes, saved engine identifiers, histories, seeds, frozen mapping, summaries and each residual) and `residuals.csv`. It uses only Node built-ins and performs no transport. The second is the existing normal rule test, including its existing few-thousand-history head-scatter checks. Both passed locally on branch `main`, HEAD `0a5cbdb3987fca9ec19f79f392d59a1a77f36fcc`; source files may have concurrent uncommitted edits. No beam model, transport physics, or planning caller was changed by this diagnostic.

## Method and split

Only `a_co60` (seed 53001, one million histories) and `a_mrl7` (54001, one million) train the mapping. At each of 5, 10 and 20 cm depth separately, find the two saved square dose ratios bracketing each strip dose ratio and invert the line in dose versus natural log of square side:

```text
log(side) = log(side_lo)
          + (strip_ratio - square_ratio_lo)
          / (square_ratio_hi - square_ratio_lo) * log(side_hi / side_lo)
```

The ratios are each relative to the 10 x 10 cm square at that same depth in the same run. Widths and square sides are on the surface, in cm, as in the saved dose-ratio lines. SSD is 100 cm for cobalt and 133.5 cm for MR. No SSD/SAD conversion is applied in this diagnostic, because it compares the two source curves in their own identical coordinates. This matters: RULE4.txt records an earlier MR judging conversion error. The MR source is 1.5 T along z, with the strip across y.

Freeze eight mapped widths per beam/depth: 2, 3, 4, 5, 7, 10, 15 and 20 cm. The script constructs and hashes this map before it reads validation files. Check the mapped side using the validation square curve and compare against its strip ratio. Validation is `c_co60` (53111), `d_mrl7` (54004), `e_mrl7` (54005), each two million histories. MR validation adds 2.5 cm, absent from training: interpolate log(side) linearly in log(width) between the fixed 2 and 3 cm knots. No test values determine a side, coefficient or interpolation rule. There is no interpolation across depth. Validation and training share the saved engine, spectra, apparatus assumptions and estimator; different seeds test sampling stability only.

## Observed residuals

The residual is 100 * (validation square ratio at frozen mapped side / validation strip ratio - 1). The table gives the largest absolute residual for each depth, with its sign and strip width. There are 78 validation points: eight widths for cobalt and nine for each MR run, at three depths.

| Saved validation | 5 cm | 10 cm | 20 cm |
| --- | --- | --- | --- |
| c_co60 | -0.0654% at 3 cm | -0.1451% at 5 cm | -0.2163% at 2 cm |
| d_mrl7 | -0.1561% at 2.5 cm | +0.2258% at 2 cm | +0.2017% at 2 cm |
| e_mrl7 | -0.1837% at 2.5 cm | -0.2024% at 2.5 cm | +0.3868% at 3 cm |

All central residuals are below 0.4%. This reproduces the prior review within its stated rounded-input scope. A conservative four-decimal rounding interval reaches 0.4092% at the worst point, so a strict below-0.4% statement is fragile to saved precision. The interval perturbs each training strip and bracketing square ratio by +/-0.00005, then both validation ratios likewise. Positive interpolation weights and monotonicity bound the result; the interval is not a statistical confidence interval. Raw tally covariance and unrounded dose-ratio standard errors are not available in these lines. Shared-history correlations preclude deriving an honest transport uncertainty from independent-error assumptions. Printed uncertainties on other quantities do not supply that missing covariance.

The script checks strict monotonicity, positive inverse slopes, round-trip error below 1e-12 in dose ratio, distinct training/test seeds, matching SSD, and an unchanged map after validation. It rejects extrapolation. Inverting shallow square-response slopes can amplify small dose-ratio errors into larger side errors; `results.json` records side intervals, rather than treating the inferred side as exact. The 0.4% assertion is a reproduction check on these central saved values, not a new clinical acceptance threshold.

## Known limits and missing coverage

- Below 2 cm and above 20 cm, arbitrary intermediate widths, depths between or outside 5/10/20 cm, other SSDs, off-axis profiles, buildup, heterogeneities, oblique incidence and moving apertures are untested. Only MR at 2.5 cm checks interpolation between frozen width knots. Cobalt has no independent in-between-width validation here.
- The saved square grid ends at 40 cm. For the 40 cm strips the required square exceeds that range at these depths; extrapolation would be unsupported. Saved 30 cm strip points exist, but are deliberately outside this 2–20 cm diagnostic. The claim does not cover the original wider 40 cm ambition.
- Other beam qualities and magnetic field strengths/directions are untested by this mapping. Do not interpolate from cobalt to MR, or infer MR behavior merely from TPR20,10. MR uses one idealised spectrum at one field orientation.
- The transport geometry uses a point source in water, without source size, jaw/MLC geometry, head scatter or a measured treatment unit. There is no apparatus measurement, independent transport engine, or new published-data comparison here. Agreement within the same transport code cannot resolve D-10 depth dose errors or D-21 planning model output discrepancies. The saved cobalt training run also prints a symmetry failure at another width; its provenance is retained, not silently upgraded to an all-clear transport run.

## Guard and possible later integration

`t_strip_square.mjs` formerly required cobalt/MR 20 cm error to remain above 2.5% and below or equal to 3.5%. Its lower bound is removed; the historical 3.5% regression ceiling is unchanged. Any error above 2.5% prints `OUTSIDE TARGET` even when the regression test passes. Current normal-entry-point results remain outside target: cobalt -3.14% at 3 cm width, MR -2.60% at 2 cm width. The diagnostic is not installed into that planning path, so these are still expected observations, not corrected outputs.

A defensible later change would first specify a separate depth-aware water-scatter API with explicit coordinate conventions, supported beam/field identifiers and domain rejection. Preserve the existing 10 cm equivalent-square API and its inverse until all callers are audited. Current `tps_calc.js` uses `eqSquare` in `refAxis`, normalization/depth calculations and validation labels; `tps.js` also uses reference-dose calls for curves and output. Changing only the depth used by one call would leave normalization, inverse width lookup and displayed field labels inconsistent. Keep head scatter tied to the physical aperture, not to the depth-dependent water-scatter square.

Before adoption, freeze width/depth interpolation and uncertainty handling, then obtain untouched transport seeds and depth/width holdouts, including MR widths around 2–3 cm; assess all affected reference-dose ratios and normalization through the planning entry point. Compare independently against square/strip data with apparatus and spectrum provenance and an uncertainty budget. Check depth-curve continuity, monotonic inversion, field-size range/clamping, symmetry appropriate to the magnetic geometry, SSD/SAD transformations, the 10 cm regression and output-factor behavior. Agree acceptance limits before evaluating those fresh data. This record supports that proposed experiment; it does not show that it has been performed.
