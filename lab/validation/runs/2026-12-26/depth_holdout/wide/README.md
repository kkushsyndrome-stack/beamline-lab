# Enlarged-phantom cobalt symmetry confirmation

The original phantom is finite across y (100 cm, centered at y=50 cm) but unlimited in z. A photon crossing a y boundary is killed, while its corresponding z trajectory survives. Distant z deposits may still contribute to stripY, whereas distant y deposits cannot contribute to stripZ. Thus the original y/z symmetry null is approximate and can have a positive stripY/stripZ bias. The original five-million-history result remains a failed gate: at width 20 cm it reports +0.0727044% with paired jackknife SE 0.0172415%, or 4.2168 SE.

A same-seed diagnostic doubled the phantom width to 200 cm and centered the source at y=100 cm. With the same engine, 5,000,000 histories and seed 6261321, the 20 cm residual became -0.00146230% with SE 0.0143266%; all 17 symmetry and 119 incidental normalized dose gates passed. This diagnostic supports the boundary explanation but is not independent confirmation. Its raw output is retained as `diagnostic.json`, copied without changes from `lab/local/finish/symmetry-investigation/wide.json`.

Before the following runs, `run.mjs freeze` wrote `frozen.json` with a fresh independent seed 6261331 and 5,000,000 histories, plus a repeat of the original normalized seed 6261311 and 1,000,000 histories. Both use the 200 cm phantom, the same 17 widths, 20 batches and 119 depth/width dose comparisons. All 17 paired y/z residuals are individually required to lie within 3 jackknife SE, without a floor or multiplicity adjustment. Dose gates remain absolute central residual <=0.5% at 10 cm and <=2.5% at other depths. The normalized mapping and anchors are unchanged.

## Observed outcome

Both frozen runs completed and passed every unchanged gate. The independent five-million-history run passes all 17 symmetry checks and all 119 normalized dose checks. Its largest absolute symmetry residual is +0.0970910% with SE 0.0401614% at width 8.5 cm, within 3 SE. The original normalized seed also passes all 17 symmetry and 119 dose checks after the same geometry correction.

| Run | Seed | Histories | 20 cm y/z minus one, % | Paired jackknife SE, % | Symmetry | Dose | CPU seconds |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Independent 200 cm phantom | 6261331 | 5,000,000 | +0.0334358426 | 0.0209552852 | 17/17 | 119/119 | 205.032 |
| Prior normalized seed, 200 cm phantom | 6261311 | 1,000,000 | +0.0597318976 | 0.0439995328 | 17/17 | 119/119 | 41.281 |

`summary.json` records the original failed gate and the same-seed diagnostic alongside these confirmation results, with raw SHA256 hashes. Both new runs report unchanged LF-normalized engine SHA256 `d1555465edcd8ca4f682613afc82f08cbeb527d220dae82919cdb21f76ee0084`. These observations support enlargement of the benchmark phantom as a valid practical correction for the finite-y boundary artifact, without changing transport physics, tolerances or mapping values.

`run.mjs` reconstructs the saved scorer using `../reproduce.mjs`, verifies the frozen source SHA256, and uses the unchanged tracked engine and spectrum bytes. The scene changes only from `NY=400, YC=50` to `NY=800, YC=100`; depth is still 40 cm and cell size 0.25 cm. Generated modules are local ignored files, and the raw results here preserve all individual gates. `summarize.mjs` checks seeds, actual histories, the engine hash, result counts and every gate against the frozen specification.

Reproduce from the repository root:

```text
node lab/validation/runs/2026-12-26/depth_holdout/wide/run.mjs independent > lab/validation/runs/2026-12-26/depth_holdout/wide/independent.json
node lab/validation/runs/2026-12-26/depth_holdout/wide/run.mjs prior_seed > lab/validation/runs/2026-12-26/depth_holdout/wide/prior_seed.json
node lab/validation/runs/2026-12-26/depth_holdout/wide/summarize.mjs
```

The saved frozen specification must be retained; freeze refuses to overwrite it. The 200 cm geometry still has finite y boundaries, and this is an engine-internal geometry validation rather than independent apparatus or transport-code validation. No claim of infinite-phantom convergence is made from this extent alone. The original failures remain in their original result files.
