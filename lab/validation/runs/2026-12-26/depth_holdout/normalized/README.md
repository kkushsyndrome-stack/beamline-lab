# Independent check of the normalized candidate

This is a separate prospective experiment. Original map-only holdout files in the parent folder are retained unchanged. The formula, exact 10 cm anchors, their source hashes, evaluation grid, seeds and gates were frozen in this folder's `frozen.json` before transport. No result was used to tune any value.

```text
surface_side(w,d) = eqSquare(w*G,id,ssd0)/G * f(w,d)/f(w,10)
G = sad/ssd0
```

Here f is the previous frozen side map, with log(side) linear in log(width), then log(side) linear in depth between 5/10/20 cm. `normalized.mjs` boots the current beam/TPS modules once to capture eqSquare(w*G,id,ssd0)/G for all 17 widths before running. It stores their full source hashes, snapshots under `lab/local/finish/depth/`, and each exact surface-side anchor. Each transport process asserts that its 10 cm side equals the captured anchor within 1e-12 cm. Existing production source has not been edited by this experiment.

Fresh seeds are cobalt 6261311 and MR7 6261312, one million histories each, 20 paired jackknife batches. The seven depths and 17 widths match the original experiment, yielding 238 new points. Sources, geometry, 2 cm depth bands, scorer, map and frozen limits otherwise match the parent report: central absolute residual <=0.5% at 10 cm, <=2.5% at other tested depths. The normalized rule uses the same instrumented snapshot captured before the coordinator's stock check-mode alignment correction.

All **238 central gates pass**. No point is outside either target.

**Separate symmetry guard fails for this cobalt seed:** at 15, 17.5 and 20 cm widths the parallel-strip y/z differences are respectively +0.159295% +/-0.044991%, +0.160157% +/-0.036664%, +0.107893% +/-0.027570%, each above the frozen 3-SE gate. These are correlated field widths from one seed; no multiplicity correction or floor was introduced after observing them. The original holdout cobalt seed passed all 17 symmetry checks. Thus all dose gates pass, but not all validation guards. This must be resolved or explicitly bounded before adopting the normalized candidate; it is not silently waived. MR y/z equality is not required because of its magnetic geometry. The coordinator was notified immediately.

The separately prespecified five-million-history follow-up (`../symmetry5m/`) still fails the 3-SE symmetry gate at 20 cm width: +0.0727044% +/-0.0172415% (4.21682 SE); the other 16 widths pass. The previous three failures remain untouched. Consequently no all-guards-passing claim or full-domain adoption is established by these experiments.

| Beam | Worst across all depths | Worst at 10 cm | Max (absolute error +1.96 SE) at 10 cm |
| --- | --- | --- | --- |
| Cobalt | -0.527906% +/-0.103608% at 15 cm depth, 2.5 cm width | +0.147550% +/-0.060037% at width 6 cm | 0.269779% |
| MR7 | -0.698489% +/-0.153566% at 17.5 cm depth, 2 cm width | -0.170493% +/-0.070567% at width 2.5 cm | 0.308805% |

Uncertainties are conditional on a fixed training map and fixed captured anchors, not full model uncertainties. The maximum descriptive absolute-error-plus-1.96-SE over all depths is 0.999477%, below 2.5%. These are pointwise normal approximations, not simultaneous confidence bounds or evidence of apparatus dose accuracy. The central gate is unchanged. At 10 cm both beams also have descriptive pointwise 1.96-SE bounds below 0.5%, unlike the earlier map-only MR result. This improvement was obtained by the frozen anchor formula, not selection or retuning of results.

The measured domain is the same restricted on-axis water geometry described in the parent report: these two spectra, nominal SSDs, MR field orientation and listed depth bands/widths. The data support a research candidate for interpolation within surface widths 2–20 cm and depths 5–20 cm. They do not establish other beams, SSDs, field orientations, source sizes, profiles, heterogeneous media or an arbitrary clinical point-dose domain. A production implementation must use the exact normalized formula, preserve the existing 10 cm inverse/calibration behavior, audit all callers, and keep aperture head scatter separate. This experiment changes no planning behavior.

Commands used after the pre-transport freeze:

```text
node lab/validation/runs/2026-12-26/depth_holdout/normalized.mjs freeze
node lab/validation/runs/2026-12-26/depth_holdout/normalized.mjs co60
node lab/validation/runs/2026-12-26/depth_holdout/normalized.mjs mrl7
node lab/validation/runs/2026-12-26/depth_holdout/summarize.mjs normalized
```

The freeze command refuses an overwrite. Capture each beam's JSON stdout in this folder's matching JSON file. Full numerical results and measured SEs are retained in `co60.json`, `mrl7.json`; `summary.json` includes hashes and per-depth worst cases. Original source snapshots and generated transport scripts are retained locally. The source generator depends on the parent experiment's existing generated scorer files in that local folder. No extra independent data were inferred from repeated histories.
