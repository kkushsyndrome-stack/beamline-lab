# Transport checks on 27 December 2026

These runs use the engine and test inputs at `8ea30e6`, Node v24.19.0 on Windows. The SHA-256 of `src/engine.js` with LF line endings is `c575967635ea07275e8e46113ae1630ba9941fc90632bf8fb256c6d476013ef4`. The tests retain the existing history counts, seeds and acceptance criteria. Throughput and elapsed time vary between runs.

## Reproduction

Run the following from `lab` in PowerShell. The output directory for the kerma diagnostic points away from the historical runs.

```powershell
node test_engine.mjs
node test_lab.mjs
node test_levels.mjs
node tools/t_mu_between.mjs
$env:KERMA_OUT = "local/kerma-replay"
node tools/kerma_study.mjs set 15 300000 base 6
Remove-Item Env:KERMA_OUT
node tools/t_benchmarks.mjs
```

The [engine run](../proton/test_engine.txt) had 56 passing checks. The [lab run](test_lab.txt) had 35 and the [level run](test_levels.txt) completed all 24 levels. The [interpolation checks](t_mu_between.txt) include 2,060 comparisons with XCOM and 883 with the model for the energy-absorption coefficient. The six-seed diagnostic and levels provide additional evidence outside the plotted results. The registry reads the three relevant run files with `node tools/bench_record.mjs 2026-12-27`. Rerunning the recorder changed no extracted values. The original runs remain in their dated folders.

## Electron reference

[Rogers and Bielajew (1986), printed p. 693](https://people.physics.carleton.ca/~drogers/pubs/papers/RB86.pdf#page=7) gives both Table III and equation (2). The printed row labels and the infinite-SSD column were read together from the rendered page. The source PDF had SHA-256 `01e781de0e3fb33a50ab98f29adfc6790b0fb26648f85cbfa923e17b7e292923`. Each quoted uncertainty comes from the final digits in parentheses, as described in footnote a.

| Energy (MeV) | Table III R50 (cm) | Lab R50 (cm) | Energy from equation (2) (MeV) |
|---:|---:|---:|---:|
| 5 | 1.952 ± 0.006 | 1.988 | 5.0097 |
| 10 | 4.138 ± 0.008 | 4.183 | 9.9726 |
| 15 | 6.320 ± 0.016 | 6.362 | 15.0061 |
| 20 | 8.451 ± 0.018 | 8.502 | 20.0445 |

The fit gives energy divided by R50. Multiply by R50 in cm to recover energy in MeV. All four inferred energies are within the paper's 0.4% fit accuracy. The benchmark uses the tabulated values. Correcting the description of the fit left all four reference values unchanged. The lab predicts a deeper R50 at each energy, within the original 2% regression tolerance.

## Limits of the regression checks

The 6 mm water-gas cavity at 1 MeV gives 0.9844 ± 0.0045 for the ratio of gas dose to wall dose. The 2 mm case at 3 MeV gives 1.014 ± 0.0064. Both estimates lie outside the registry's 1% interval around unity. The test suite allows the larger of 2.5% and three standard errors. A successful test therefore leaves the physical discrepancy open.

At 14.724 MeV the three-seed collision-kerma ratio is 1.006 ± 0.0045. The [extended check](set_base_15MeV_6x300000.txt) gives 1.0064 ± 0.0026 over six seeds of 300,000 histories. Seeds 24 to 26 are included in both estimates. A two-sided 95% Student interval using five degrees of freedom is approximately 0.9997 to 1.0131. It includes unity and describes only the observed variation between seeds. The 2.5% regression tolerance stays in force. The size and origin of any remaining bias are uncertain.
