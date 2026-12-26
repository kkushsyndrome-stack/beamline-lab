# Prespecified independent cobalt symmetry follow-up

This follow-up was explicitly requested after the normalized one-million-history cobalt seed failed 3/17 parallel-strip y/z symmetry comparisons. Those earlier results in `../normalized/co60.json` remain unchanged. This additional experiment cannot erase those observations.

## Observed outcome

The independent five-million-history seed completed and **16/17 symmetry checks pass, one fails** under the unchanged 3-SE gate. At width 20 cm, y/z minus one is **+0.0727044% +/-0.0172415%**, or **4.21682 SE**, beyond 3 SE. This is also the largest absolute symmetry residual. Widths 15 and 17.5 cm now read +0.0560073% +/-0.0231831% and +0.0486078% +/-0.0203663%, respectively, within 3 SE. All 119 incidental normalized dose gates pass. The full 17-point aggregate acceptance rule therefore fails; no multiple-comparison correction, tolerance floor or post hoc width exclusion is applied.

The residual is small compared with the dose-mapping targets, but a possible systematic directional bias remains. These data do not establish that the normalized rule caused it: symmetry is computed on the underlying parallel strip tallies without equivalent-square mapping. Do not claim the transport symmetry guard is resolved, or promote the full 2–20 cm domain as passing every validation requirement. Any narrower domain would be a subsequent proposal needing separately frozen confirmation. `summary.json` preserves the three earlier failures and the one fresh failure side by side, with the raw output hash. The numerical normalized dose successes remain observed results with this unresolved qualification.

Before transport, `symmetry5m.mjs freeze` wrote `frozen.json` with fresh seed 6261321, five million histories, 20 batches, the 17 widths, the scorer SHA256 and the unaltered 3-SE gate. The seed had no matches in saved validation txt/json/md files in the pre-run local search. No floor, tolerance adjustment, subset selection, or aggregation across widths was introduced. Each of the 17 paired y/z residuals at 10 cm is checked individually against 3 jackknife SE. Widths are correlated; no multiplicity correction is claimed.

The exact saved normalized scorer source is copied verbatim and run with this new history count and seed. Thus its engine snapshot, source, geometry, depth/width interpolation and anchor values remain the same as the normalized experiment. Only random seed and sample size change. Incidental normalized dose checks are retained for transparency; they do not replace the earlier independent experiment or change any mapping value. This is an independent run of at least five million histories, not a combination of selected prior favorable seeds.

Reproduce with retained local snapshots:

```text
node lab/validation/runs/2026-12-26/depth_holdout/symmetry5m.mjs freeze
node lab/validation/runs/2026-12-26/depth_holdout/symmetry5m.mjs
```

The freeze refuses to overwrite. Capture the measurement JSON stdout in this folder's `co60.json`. Source SHA checks prevent silently substituting a different saved normalized scorer. The raw JSON retains every y/z residual and paired jackknife SE, all incidental dose residuals, actual histories, seed and engine hash. This checks engine symmetry and does not add independent apparatus or external physics validation.
