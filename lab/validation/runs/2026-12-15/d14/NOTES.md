# D-14: brachytherapy tables regenerated (15 December 2026)

Command and run header: `brachy_gen.txt`; output `gen.json`; test output after the change `t_brachy_after.txt`. Engine: `src/engine.js` sha256 8db4587f... (HEAD 2cbda49, coherent scattering sampled). Run time about 5 minutes (32 million histories).

The five tables in `src/mods/brachy_data.js` were replaced (date 2026-12-15); the labels "computed with the engine before 14 December 2026" were replaced with the new date in `brachy_data.js` and on the brachy page (`src/mods/brachy.js`). `hvl` values are unchanged.

## Expected values that moved
`node tools/run_tests.mjs brachy`: before the regeneration 106 of 106 checks (t_brachy.mjs); after, 105 of 106.

| value | before | after | reason |
|---|---|---|---|
| t_brachy: I-125 g_P(r) computed / consensus, 2 cm | 0.980 | 1.052 | the table now includes coherent scattering as a change of direction instead of absorption, so more low-energy photons reach large radii |
| same, 3 cm | 0.963 | 1.111 | as above |
| same, 4 / 5 / 6 / 8 / 10 cm | 0.901 / 0.896 / 0.860 / 0.781 / 0.736 | 1.113 / 1.170 / 1.203 / 1.233 / 1.290 | as above; the old table fell low beyond 3 cm, the new one rises above the consensus |

The check "engine g_P(r) for I-125 within 5% of the consensus g_P to 3 cm" now FAILS (2 cm 1.052, 3 cm 1.111). The gate was not changed. Old and new engine g for I-125 at 2, 3, 5, 10 cm: 0.8029 to 0.8617, 0.6121 to 0.7063, 0.3288 to 0.4293, 0.0596 to 0.1044. Consensus values implied by the printed ratios: 0.8191, 0.6357, 0.3669, 0.0809. The cause of the new excess is not established (untested candidates: the approximate coherent angular distribution, the free-electron Compton treatment at 28 keV, D-16). Registered as D-19.

Other tables (Ir-192, Co-60, Cs-137, Pd-103) moved by up to 0.02 in g at 1.5 to 12 cm for Ir-192, Co-60 and Cs-137 (within or near the stated errors), and for Pd-103 by +4 % at 1.5 cm to +67 % at 12 cm; no check depends on them beyond the page smoke test, which passes.

The skin-surface check (D-17) uses the engine, not these tables, and passes with its new regression gate (side 2 cm 0.937, within 0.9224 +- 3 x 0.0330).
