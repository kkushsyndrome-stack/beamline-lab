# D-18: coherent scattering in the nuclear-medicine water-sphere photon walk (16 Dec 2026)

## Change
`src/mods/a_nm.js`, `NM.sphereAF` (the 3D photon walk behind the absorbed fractions and S values on the nuclear-medicine therapy pages). Before, every interaction that was not Compton ended the history with the photon's whole energy deposited (`if (r.u() >= pC) { dep += E; break; }`), so coherent (Rayleigh) scattering was booked as absorption. Now one uniform chooses Compton (pC), coherent (pR) or photoelectric (the rest), all three read from the engine's water tables with the same interpolation as mu. A coherent event changes the direction only: no energy is deposited and the photon goes on. Its angle is sampled exactly as the engine samples it since D-03 (`src/engine.js`, commit 73ca224): the element struck from the engine's cumulative coherent shares (`cohCum`, mixing the two grid points as the engine does), then the Thomson distribution 1 + cos^2 inside that element's forward cone (`cohCos`, interpolated). No atomic form factors, as in the engine. The walk's interaction guard went from 200 to 1000 per history, because coherent events add interactions. The function also returns `coherentFirst` (the share of first interactions that were coherent) and `coherentPerPhoton`.

Texts corrected to match: `src/mods/nm.js`, sphere page "Absorbed fractions here" (now names coherent scattering, and says a photon below 10 keV is absorbed where it is, as the code does); collimator page "How the Monte Carlo is set up" said the engine "has no Rayleigh scattering", untrue since D-03. `src/content/t_nm.js`: the lesion example's S value, 2.57 to 2.56 mGy per MBq h (the page shows three figures).

## Published reference
`a_nm.js` cites no published absorbed-fraction reference for this walk; the page compares only the uncollided escape with a quadrature. None was invented. The one published quantity the program already carries that bears on it is the NIST mu_en/rho of water (engine tables, `w.muEn`): in a thin sphere the energy absorbed per interacting photon tends to the first-collision transfer share mu_tr/mu, which for water at these energies is mu_en/mu (no fluorescence, radiative loss negligible). `partition.txt`, `sphere_after.txt`:

| keV | engine mu_tr/mu, coherent deposit-free (after) | coherent absorbed (before) | NIST mu_en/mu | after / NIST | before / NIST |
|---|---|---|---|---|---|
| 30 | 0.3733 | 0.4977 | 0.4145 | 0.901 | 1.201 |
| 60 | 0.1299 | 0.1975 | 0.1549 | 0.838 | 1.275 |
| 112.9 | 0.1474 | 0.1731 | 0.1587 | 0.928 | 1.091 |
| 140.5 | 0.1712 | 0.1878 | 0.1776 | 0.964 | 1.057 |
| 208.4 | 0.2200 | 0.2269 | 0.2214 | 0.994 | 1.025 |
| 364.5 | 0.2960 | 0.2979 | 0.2955 | 1.002 | 1.008 |
| 637 | 0.3758 | 0.3766 | 0.3748 | 1.002 | 1.005 |

Thin-sphere Monte Carlo (R = 0.02 cm, 2 million histories, seed 5), energy absorbed per interacting photon, before / after: 30 keV 0.5024 / 0.3752; 60 keV 0.1995 / 0.1275; 140.5 keV 0.1870 / 0.1702. The walk now reproduces the engine's mu_tr/mu. The fix moves every energy closer to NIST. What remains below 200 keV is the free-electron Klein-Nishina Compton share, which is too large at low energy so the photoelectric remainder is too small (D-16, not touched here): at 60 keV the engine's photoelectric share is 0.047 of interactions.

## Numbers that moved (same calls, same seeds; `sphere_before.txt`, `sphere_after.txt`, script `measure_sphere.mjs`)

Tests in `tools/t_nm.mjs` (no expected value changed; all pass before and after):

| check | before | after | gate |
|---|---|---|---|
| uncollided escape, 208.4 keV, R 0.5 / 3 / 20 cm (20000) | 0.9527 / 0.7505 / 0.2637 | 0.9528 / 0.7513 / 0.2615 | quadrature 0.9511 / 0.7521 / 0.2593, 4 s.d. + 0.002 |
| phi 208.4 keV, R 3 / 20 / 150 cm | 0.0689 / 0.4111 / 0.8978 | 0.0648 / 0.3952 / 0.8898 | rising, p3 0.85 to 1, p1 < 0.15 |
| phi 30 keV, R 0.5 cm (8000) | 0.0730 | 0.0555 | 0 to 1 |
| S Lu-177 30 mL (mGy per MBq h) | 2.5679 | 2.5663 | 2.57 ± 0.06 |
| S Lu-177 300 mL x 10 / S 30 mL | 1.0152 | 1.0145 | within 0.1 of 1 |
| S I-131 30 mL (tutorial) | 3.7497 | 3.7481 | 3.75 ± 0.1 |
| photon share of the I-131 dose, % (tutorial) | 8.133 | 8.095 | 8.1 ± 1.5 |

Tutorial answers (`src/content/t_nm.js`), all still inside their tolerances: I-131 30 mL S 3.75 (page 3.7497 to 3.7481, MeV per decay 0.19503 to 0.19495); photon share 8.1 % (8.133 to 8.095); lesion dose 19.7 Gy (19.724 to 19.716). Text changed: lesion S 2.57 to 2.56 (2.5660 to 2.5649). Kidneys (300 mL) in the same example: S 0.2607 to 0.2604, dose 3.340 to 3.336 Gy. MIRD page S (Lu-177 30 mL, 1500 histories): 2.5648 to 2.5636.

Photon absorbed fractions in the 30 mL sphere (S-value parts, 6000 histories, seed 11): Lu-177 208.4 keV 0.04435 to 0.04273, 112.9 keV 0.04435 to 0.03772; I-131 364.5 keV 0.04631 to 0.04605, 637 keV 0.04588 to 0.04580. Beta parts unchanged.

Chart on the sphere page (3000 histories, seed 3), volumes 0.2, 0.5, 1, 3, 10, 30, 100, 300, 1000, 3000 mL:
- 208.4 keV: 0.0079 0.0107 0.0149 0.0232 0.0345 0.0445 0.0677 0.0950 0.1331 0.1973 to 0.0072 0.0100 0.0143 0.0220 0.0335 0.0435 0.0652 0.0912 0.1274 0.1839
- 112.9 keV: 0.0070 0.0111 0.0159 0.0216 0.0301 0.0425 0.0640 0.0959 0.1390 0.2156 to 0.0053 0.0084 0.0126 0.0174 0.0246 0.0361 0.0533 0.0786 0.1153 0.1772
- 364.5 keV: unchanged to 3 decimals up to 10 mL; 30 to 3000 mL 0.0513 0.0756 0.0967 0.1423 0.1899 to 0.0506 0.0750 0.0962 0.1416 0.1871
- 637 keV: unchanged up to 30 mL; 100 to 3000 mL 0.0691 0.0976 0.1450 0.2003 to 0.0688 0.0970 0.1436 0.1988

Check table on the sphere page (uncollided escape, 4000 histories): R 3 cm 0.7402 to 0.7428, R 20 cm 0.2707 to 0.2647 (R 0.5 cm 0.9523, unchanged). The escape probability does not depend on the change; these move only because the random-number stream shifts.

High-statistics absorbed fractions (200000 histories, seed 7; 1 s.d. 0.0001 to 0.0011), R = 0.5, 1.93 (30 mL), 4.15 (300 mL), 20 cm:

| keV | before | after |
|---|---|---|
| 30 | 0.06949 0.24969 0.45582 0.84891 | 0.05265 0.19850 0.38743 0.81706 |
| 112.9 | 0.01064 0.04240 0.09348 0.45290 | 0.00902 0.03569 0.07830 0.39999 |
| 208.4 | 0.01142 0.04374 0.09431 0.41660 | 0.01110 0.04227 0.09058 0.39268 |
| 364.5 | 0.01250 0.04670 0.09838 0.40458 | 0.01244 0.04635 0.09731 0.39517 |
| 637 | 0.01202 0.04642 0.09763 0.38922 | 0.01199 0.04631 0.09720 0.38638 |

In large spheres the change is bigger than the coherent share at the starting energy, because photons that have scattered down to low energy have a large coherent share, and each such event used to end the history as absorbed.

## New check (fails on the old behaviour)
`tools/t_nm.mjs`, two checks marked D-18: in a thin sphere at 30 keV the energy absorbed per interacting photon must equal the engine's 1 - pC - pR + pC <T>/E (0.3733, tolerance 0.02; the Monte Carlo s.d. is about 0.004), and the share of first interactions that are coherent must equal the engine's pR at 30 keV (0.1244, 4 s.d.). With the old `a_nm.js` both fail: 0.5024, and no coherent events (`t_nm_old_behaviour.txt`). After: 0.3752 and 0.1277.

Added after the review: the mean cosine of first coherent events at 30 keV against the engine's data (element shares mixed between grid points, interpolated cone cosines, Thomson inside; 0.97792 against 0.97798, tolerance 5 s.d. = 0.0017), and energy conservation history by history at 30 keV, R = 5 cm (absorbed 0.4433 + escaped 0.5567 = 1, no history stopped by the guard). `sphereAF` now also returns `coherentFirstCos`, `escaped` and `lost` (histories stopped by the interaction guard). Mutation tests: a coherent event that ends the history with nothing deposited fails the conservation check (0.3869 + 0.4875) and the existing size check; isotropic coherent angles fail the cosine check (-0.011). `t_nm.mjs` 234 of 234. These additions change no sampled number (`measure_sphere.mjs` output identical).

## Open
- D-16 (free-electron Compton at low energy) now shows in this walk as absorbed fractions below what NIST mu_en implies under about 150 keV (thin-sphere limit 0.84 to 0.96 of NIST at 60 to 140 keV). Before, booking coherent as absorbed hid it by error in the other direction.
- No atomic form factors in the coherent angles (as in the engine).

## Independent review (16 Dec 2026)
A separate reviewer read the change against `src/engine.js` and ran `t_nm.mjs`. No defect found in the partition, the random-number use, the coherent sampling (line for line the engine's branch; the engine's top-of-grid guard is not needed because `gi` caps i0 at NG - 2; c0 = -1 cannot occur in water, smallest cone cosine 0.760), the rotation or the energy bookkeeping; the guard never binds (at most 27 to 34 interactions per history at R = 150 cm). Findings and action:
1. The D-18 checks would pass if a coherent event ended the history with nothing deposited, or with wrong angles. Done: the cosine and conservation checks above.
2. A history that reaches the guard loses its energy without trace. Done: counted in `lost`, checked to be zero.
3. `t_nm.mjs` expects 2.57 for the Lu-177 30 mL S value while the lesion text now says 2.56. Not changed: the check runs 6000 histories, seed 11 (2.5663, which rounds to 2.57), the lesion example 2500 histories, seed 5 (2.5649, shown as 2.56); both are right for their own call.
4. `CHANGELOG.md` lists D-18 as an open gap in the 3.0 notes. Not changed here: it needs a 3.0.1 entry, which the release does.

## Full tier
`node build.mjs`, then `node tools/run_tests.mjs --full` (which now builds first): 115 of 115 passed, 05:59 to 06:26 UTC (`run_tests_full.txt`).
