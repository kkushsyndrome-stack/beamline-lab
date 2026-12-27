# FFF planning profiles

The tuned PBC and CCC engines now use water-profile correction factors indexed by strip width, depth and signed lateral position. The MR beam retains separate sides. Widths use the existing commissioning knots plus 30 and 40 cm. The depth planes are 0.125, 0.5, 1, 2, 4, 7, 10, 15, 22, 30 and 39.75 cm. Each side has 513 samples at 0.0625 cm spacing. Factors hold their outermost sampled value outside the lateral or depth range. Profile and axial factors share one raw water calculation per width. The flattened-beam correction tables retain their original grid and interpolation.

Run both checks from the repository root in a Git checkout that includes the baseline commit.

```sh
node lab/tools/t_tpscalc.mjs
node lab/validation/runs/2026-12-27/fff/check.mjs
```

The first command passed all 108 checks, including all 41 rows in each of 15 commissioning suites (615/615), the new off-knot profile checks, raw-dose invariance after tuning, and the complete 400,000-history Monte Carlo pool test on three workers. Commissioning tolerances were not changed. The focused checks cover 8.3 and 16.7 cm fields at depths 4.3 and 13.7 cm on both sides of the 6 MV FFF and MR beams. Their largest normalized interior difference was 0.5315%, below the existing 2% teaching tolerance. Displaced fields remained finite and nonnegative.

The second command regenerates compact [results.json](results.json) directly from the source and baseline commit `fd76415aa6900719180e070452b1b2f90856e2ef`. It uses the same beam and machine models for both versions, records their SHA-256 hashes, and requires no ignored files or retained dose arrays. Dose is calculated on a 0.25 cm grid and sampled bilinearly. Profiles use signed 0.1 cm lateral spacing within the central 80% of the projected field and are normalized to the exact field centre. Error is percent relative to the beam model. Each profile contributes its maximum error to the reported quantiles. Field-centre results use the signed percent difference in absolute dose before normalization. A change greater than 0.01 percentage points counts as improved or regressed.

The 972 holdout profiles combine nine FFF beam models, PBC/CCC, widths 0.65, 1.3, 3.7, 8.3, 16.7 and 25 cm, and depths 0.125, 0.3, 0.7, 1.9, 4.3, 8.1, 13.7, 23.4 and 33.3 cm. Of these, 881 improved, 66 regressed and 25 changed by no more than the counting threshold. The worst interior error decreased from 73.2005% to 15.9109%. All 108 x7mrl holdout profiles improved. The remaining regressions comprise 50 profiles at 0.65 cm width and 16 at 3.7 cm. The largest increase was from 9.9780% to 13.4024% for the 10 MV Versa HD CCC model at width 0.65 cm and depth 1.9 cm.

The 108 displaced profiles cover the 6 MV FFF and MR beams, both algorithms, widths 3.7, 8.3 and 16.7 cm, offsets -3.2, 1.1 and 3.2 cm, and depths 4.3, 13.7 and 23.4 cm. Their reference is the EPL evaluation of the displaced beam. There were 87 improvements and 21 regressions. The worst error decreased from 24.8612% to 5.0705%. The largest regression was from 0.7670% to 2.2296% for 6 MV FFF PBC at width 3.7 cm, offset -3.2 cm and depth 4.3 cm.

The extended-field comparison covers widths 20.1, 23.3, 29.5, 33.7 and 39.9 cm at the same nine depths. All 180 FFF profiles improved, with the worst interior error decreasing from 19.5269% to 0.8829%. The 270 flattened-beam profiles were unchanged. Complete dose-array comparisons for 78 raw, EPL and flattened-beam cases, including widths 25 and 39.9 cm, had exactly zero maximum dose difference. Eight signed-side lookup checks also confirmed exact holding of factors outside the sampled lateral and depth ranges.

## Limits of the fit

Normalized profiles can improve while the field-centre dose gets worse. Across the 972 centred profiles the 95th percentile of the absolute field-centre error fell from 6.557% to 5.210%. The worst remaining value was +13.744% for TrueBeam 10 MV FFF PBC at a width of 0.65 cm and depth of 0.125 cm, compared with +15.554% before. At this width only a few dose-grid cells span the aperture. Across the 108 displaced profiles, the 95th percentile of the absolute field-centre error rose from 1.172% to 1.535%.

An additional 32 stress tests compare 40 cm fields at offsets of ±15 cm with the displaced EPL model. They use 6 MV FFF and MR beams, both algorithms, a 52 cm phantom half-width and depths of 0.125, 4.3, 13.7 and 33.3 cm. Sixteen normalized profiles improved and 16 regressed. For the MR beam with CCC at +15 cm offset and 33.3 cm depth, the maximum normalized discrepancy fell from 30.597% to 16.255% while the field-centre error rose from +5.104% to +10.465%.

The broad comparisons describe how the teaching models agree with one another. The script rejects invalid dose values, out-of-grid samples, changes to preserved paths and failures of boundary holding. The 2% criterion applies to the focused profile checks in the first command. The other profiles are exploratory. Independent measurements or particle transport would be needed to assess accuracy. The two-dimensional strip geometry, water corrections and approximate treatment of heterogeneous material remain limitations.
