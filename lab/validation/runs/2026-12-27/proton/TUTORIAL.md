# Proton tutorial calibration

The normal `particles-bragg` page was opened with the source loader, then explicitly set to 150 MeV, zero energy spread and 60,000 histories. The page uses seed 7, 0.1 cm cells, ten uncertainty groups and deterministic mean-path alignment. No generated-page rebuild was used.

The module's broad-beam geometry uses four laterally reflecting rows, each 0.1 cm high. It scores deposited energy over the lateral plane. This differs from the finite-width bench geometry used in the separate cell-size comparison.

[The calibration script](tutorial-calibration.mjs) reproduces both the simulator calls and the driven page state. [Full numerical results](tutorial-calibration.json) include the input settings, dose metrics, standard errors and rendered page text.

| Quantity | Observed value |
|---|---:|
| Numerical source energy | 150.002646859 MeV |
| Distal R80 | 15.753685896 cm |
| Distal R90 | 15.698365436 cm |
| Distal R50 | 15.858601866 cm |
| Peak to entrance ratio | 5.870457 |
| Fall-off from 80% to 20% | 2.342173 mm |
| Peak width at 80% | 0.376374 cm |

The displayed source energy is 150.00 MeV. Mean-path alignment accounts for terminal numerical stepping and the cutoff. It does not set a measured R80 or calibrate the model against an external beam. The tutorial now makes this distinction explicit and retains its existing answer tolerances.

With 1% energy spread and otherwise identical settings, the fall-off is 4.385175 mm and the peak to entrance ratio is 4.454955. The calibration also includes the original 20,000-history alternatives and the 100 MeV step of the tutorial.

The separate slab exercise uses 20,000 histories, 0.1 cm cells and seeds 11 and 12. Water, bone and lung runs all start from the same nominal 150 MeV settings with numerical mean-path alignment. Bone occupies depths 4 to 6 cm and lung occupies depths 4 to 10 cm.

| Quantity | Seed 11 | Seed 12 |
|---|---:|---:|
| Bone range decrease, cm | 1.381292 | 1.392049 |
| Lung range increase, cm | 4.444785 | 4.441585 |
| Lung increase minus WET prediction, mm | −0.086567 | −0.118565 |

The WET prediction for the lung increase is 4.453442 cm. Negative differences mean that the Monte Carlo increase is slightly smaller. Both methods share the stopping-power table, so this checks internal consistency rather than independent physical accuracy.

Run the following from the lab directory.

```text
node validation/runs/2026-12-27/proton/tutorial-calibration.mjs
node tools/t_set2.mjs
node tools/t_particles.mjs
```

Validation results are recorded in [the tutorial suite log](test_set2.txt) and [the particle-module log](test_particles.txt).

All 319 tutorial checks and all 162 particle-module checks passed. All 122 numeric answer tolerances in the tutorial source remain unchanged.
