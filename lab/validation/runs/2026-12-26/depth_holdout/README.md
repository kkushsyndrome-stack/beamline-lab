# Prospective depth/width holdout, 26 December 2026

The interpolation, training map, widths, depths, seeds, histories and acceptance gates were written to `frozen.json` before transport. The map remains exactly the earlier a_co60/a_mrl7 training map; no holdout observation has changed it. This tests transfer of a historical map into fresh histories and intermediate depths/widths in the **current engine snapshot**. The old training files report engine identifier `8c2a977fafd08768`; the current engine differs. Full snapshot hashes and actual run engine hashes are retained. This is an engine-relative water-scatter test, not clinical or apparatus validation.

## Frozen method

Within a training depth row, interpolate log(square side) linearly against log(strip width). Between the 5, 10 and 20 cm training rows, interpolate log(side) linearly against physical depth. Reject any width outside 2–20 cm or depth outside 5–20 cm. Dimensions use the saved transport surface convention: SSD 100 cm cobalt, 133.5 cm MR, with MR 1.5 T along z and strip across y. No change is made to a source spectrum or transport parameter to improve agreement.

Use the existing `strip_square.mjs` in-memory 3D transport patch, scoring geometric field dose from common pencil histories. The isolated wrapper snapshots that tool, engine and spectrum source under `lab/local/finish/depth/` before running. It changes scoring from the stock sparse depth bands to 220 rows of 0.1 cm. Requested dose at depth d is the mean over d +/-1 cm, exactly matching stock 5/10/20 cm bands. Intermediate-depth results also represent bands, not infinitesimal point doses. Field widths use stock 0.1 cm cumulative-bin interpolation. Only scorer bookkeeping changes; particle transport, random draws, materials and source remain unchanged. No production file is edited. Auxiliary unused edge scoring is retained but does not enter these measurements.

Frozen widths (cm): 2, 2.25, 2.5, 2.75, 3, 3.5, 4, 4.5, 5, 6, 7, 8.5, 10, 12.5, 15, 17.5, 20. Frozen depths: 5, 7.5, 10, 12.5, 15, 17.5, 20. Each beam scores 119 points from one million histories in 20 equal batches. Seeds 6261301 and 6261302 had no matches in existing saved validation txt/json/md files before these runs. That search establishes local recorded non-use, not global non-use. Paired delete-one-batch jackknife estimates the SE of 100*(square dose at frozen side / strip dose -1), preserving numerator-denominator correlation.

Acceptance follows the existing tool's central-value gates: absolute residual <=0.5% at 10 cm and <=2.5% at other tested depths. The 2.5% limit at intermediate depths extends the endpoint gate and was explicitly frozen before measurement. Confidence bounds are reported separately; they never replace or relax a gate. Cobalt additionally checks y/z symmetry at all 17 widths at 10 cm within 3 SE; MR has no y/z symmetry requirement in the magnetic field.

## Observations

All **238 central-value gates pass**, with no outside-target point. Cobalt symmetry passes at all 17 widths. Values after +/- below are one jackknife SE in percentage points.

| Beam | Worst over seven depths | Worst at 10 cm |
| --- | --- | --- |
| Cobalt | -0.450400% +/-0.101105% at depth 17.5, width 2.5 cm | -0.204792% +/-0.046452% at width 4.5 cm |
| MR7 | -0.578181% +/-0.129601% at depth 12.5, width 2.5 cm | +0.336217% +/-0.097352% at width 2 cm |

The MR 10 cm worst point has |error|+1.96 SE =0.527027%, slightly above 0.5%; central-value passage is not evidence of 95% containment within that target. The largest |error|+1.96 SE at the other depths is 0.832199%. These are descriptive pointwise normal approximations, without multiplicity correction, training statistical uncertainty, historical rounding uncertainty or systematic transport uncertainty. The frozen historical map is treated as fixed for the holdout jackknife. The earlier diagnostic quantified rounding alone; it cannot recover missing training covariance. These limits prevent a clinical dose-accuracy conclusion.

`co60.json` and `mrl7.json` retain every measured residual, SE, mapped side, gate, seed and history count. `summary.json` is derived by `summarize.mjs` and includes output SHA256 hashes. Engine identifiers are in each raw result; snapshot input hashes are in `frozen.json`. CPU seconds are measured process CPU only, not wall time or a cost prediction. No external apparatus or independent physics data were added.

## Reproduction and instrumentation checks

The initial command, which refuses to overwrite an existing freeze, was:

```text
node lab/validation/runs/2026-12-26/depth_holdout/run.mjs freeze
```

With retained local snapshots, reproduce results using two independent processes:

```text
node lab/validation/runs/2026-12-26/depth_holdout/run.mjs co60
node lab/validation/runs/2026-12-26/depth_holdout/run.mjs mrl7
node lab/validation/runs/2026-12-26/depth_holdout/summarize.mjs
```

Capture each run's JSON stdout as the corresponding beam JSON to update summaries. The wrapper validates snapshot hashes before executing and records exact seeds/histories. Local snapshots are intentionally outside Git; reproducibility on another checkout requires supplying the matching snapshots or matching source hashes, not silently substituting a later engine.

`patch_check.txt` records the existing tool's same-seed patched/unpatched engine test at seed 6261399 (40,000 histories per beam). `parity.mjs` repeats each holdout seed using the stock sparse depth scorer, retaining the identical engine, spectrum, histories and frozen sides; its output is saved as `*_parity.json`. `parity_results.json` records numerical comparisons against dense scoring at the common 5/10/20 cm bands. Intermediate bands have no stock equivalent and are validated by the explicit scorer construction. Parity repetitions are the same histories, not extra independent validation seeds.

**Unresolved validation guard:** the stock `check 6261399` command exited 1 for all four beams. All 64,000 engine cells were identical and the next random number matched, but the tag-derived strip comparison failed, with largest reported absolute differences 0.039 (cobalt), 0.10 (6 MV), 0.14 (18 MV), 0.37 (electrons). Thus exact engine-state preservation is observed but the complete stock scorer guard does not pass. Numerical holdout successes are conditional on resolving or explaining this guard. The coordinator was notified immediately; this record does not silently waive it.

**Subsequent resolution of that instrumentation guard:** the coordinator identified the mismatch at the 0.7 cm strip boundary on the 0.25 cm check grid, and changed check mode only to an aligned 0.05 cm grid. Repeating the same command on that tool revision exited 0; `patch_check_aligned.txt` retains the observed result. All 1.6 million cells per beam and the next RNG agree; largest tag differences are 8.9e-15, 4.7e-15, 7.3e-15 and 6.5e-6 for the four beams. The engine snapshot hash is unchanged. Neither original nor normalized measurement scorer used check mode, so its physics, grids, data and frozen hashes remain unchanged. This resolves the instrumentation comparison; the separate normalized cobalt symmetry gate failure remains, as described in that experiment's report.

## Domain justified by this result

The observed evidence supports a **research water-scatter mapping** for these two specified source/field configurations at the listed 17 widths and seven 2 cm depth bands. Interpolation throughout width 2–20 cm and depth 5–20 cm is a tested proposal with multiple midpoint holdouts, not proof at every continuous coordinate. A possible later API should use explicit beam/field identities and surface coordinates, reject extrapolation, keep physical-aperture head scatter separate, and retain the original 10 cm API until inverse width lookup, calibration/normalization, profiles and displayed labels have been audited together. No production adoption occurs here.

This result does not justify other qualities, magnetic strengths/directions, arbitrary SSD/SAD, buildup, source size, jaws/MLC, off-axis dose, obliquity, heterogeneous media or moving apertures. Neither a measured device nor independent transport code is present. Normal planning beam models can still disagree with engine strips even if their equivalent square is improved. A planning implementation requires a separate integrated regression through planning reference/calibration entry points and must label this constrained engine-derived domain. A clinical or apparatus claim requires independent measured or validated transport data and a full uncertainty budget. The MR 2 cm /10 cm uncertainty margin merits an independent precision run before claiming confidence-based 0.5% containment; no post hoc run is used to change this experiment's gate.
