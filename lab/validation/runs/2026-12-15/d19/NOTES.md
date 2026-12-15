# D-19 / D-16: bound incoherent (XCOM) Compton share, test of the I-125 excess (15 December 2026)

## Summary (decision: NOT ADOPTED; switch left OFF, engine behaves exactly as HEAD)

Strict rule: adopt only if, with the switch on, I-125 and Pd-103 are within the existing t_brachy gates AND closer to the
consensus at 10 cm than the current tables. Both parts fail:
- I-125 at 3 cm with the switch on: g_P / consensus = 1.052 (g 0.6688 against 0.636). The t_brachy gate is relative,
  |a - b| <= 0.05 b, so it fails (needs <= 1.050). A repeat run gave 1.051 (also a fail). 2 cm passes (1.024).
- Pd-103 at 10 cm moves away from the consensus: 0.801 with the switch on against 0.849 now (se 0.016 each).
  I-125 at 10 cm does move closer: 1.133 against 1.290.

Finding: the bound incoherent share removes about half of the I-125 excess (10 cm: +29.0 % to +13.3 %; 5 cm: +17.0 %
to +8.2 %; 3 cm: +11.1 % to +5.2 %). It does not explain all of it. Pd-103 out to 7 cm comes within 0 to 3 % of the
consensus.

| r (cm) | I-125 pre-D-03 | I-125 current | I-125 switch ON | Pd-103 pre-D-03 | Pd-103 current | Pd-103 switch ON |
|---|---|---|---|---|---|---|
| 2 | 0.980 | 1.052 | 1.024 | 0.949 | 1.035 | 1.013 |
| 3 | 0.962 | 1.111 | 1.052 | 0.886 | 1.064 | 1.025 |
| 5 | 0.896 | 1.170 | 1.082 | 0.764 | 1.074 | 1.023 |
| 10 | 0.737 | 1.290 | 1.133 | 0.465 | 0.849 | 0.801 |

These are engine g_P(r) divided by the TG-43U1 consensus g_P (point-source columns G125P and G103P in src/mods/brachy.js;
t_brachy uses the same I-125 values). All distances, with standard errors and a switch-off rerun, are in `compare.txt`.

Files changed: `src/engine.js` (uncommitted). It adds the INCOH data block, the `OPTS.boundIncoh` switch (default false),
`BeamEngine.configure()` and `BeamEngine.opts`. With the switch off it is bit-identical to HEAD (checks below). The
controller may keep the switch for later work or remove it. No other source file was touched, and
`src/mods/brachy_data.js` is unchanged.

## What was done

1. `make_incoh.mjs` builds the INCOH strings from `../../2026-12-14/xcom/xcom_elements.txt` (incoh column, layout of COH).
   Run with the coh column, the same builder reproduces all 20 embedded COH strings exactly. The incoh column is
   continuous at every duplicated edge row (0 differences). The output is `incoh_block.txt`, pasted into src/engine.js.
2. In the engine, the switch `OPTS.boundIncoh` (default false) can be set before load with
   `globalThis.BeamEngineOptions = { boundIncoh: true }`, or after load with `BeamEngine.configure({ boundIncoh: true })`,
   which rebuilds MATS in place. When it is on, `photonAtE` takes Compton = min(XCOM incoh by the mixture rule, mu - pair).
   Pair is computed exactly as before (from KN), so the total and pair are unchanged. Coherent is min(XCOM coh, what
   is left), and photoelectric is the rest. Klein-Nishina still samples the angle and energy.
3. `partition_check.mjs` writes `partition.txt`. With the switch on, water at 0.02, 0.03 and 0.1 MeV matches XCOM
   incoh, coh and photo to the printed digits (photo / XCOM 0.9996, 1.0005, 1.0058). At 1 MeV the photo share is
   3.32e-6 against 3.68e-6. At 10 MeV incoh is 1.710e-2 against 1.711e-2, and coh and photo are 0 against 5.6e-7 and
   1.4e-7. These small residues come from the NIST total being slightly below the XCOM incoh + pair. Incoh is cut by
   at most 0.055 % of mu in water and 0.22 % in the light materials, at 0.1-1 MeV and above.
   The total (mu, muX) and pair (pP, pPx) are bit-identical to HEAD in every material: max difference 0.
   With the switch off, every table is bit-identical to HEAD: mu, pC, pP, pR, cohCum, cohCos, the stopping powers
   and the exact accessors, max difference 0. The configure() path is identical to setting the switch before load.
4. `node test_engine.mjs` with the switch off (`test_engine_switch_off.txt`) against HEAD before the edit
   (`test_engine_baseline_HEAD.txt`): all checks pass, and the only differing lines are the histories-per-second
   figures. Every physics value is identical.
5. `brachy_gen_on.mjs` is a copy of tools/t_brachy_gen.mjs that turns the switch on or off and writes to d19 only.
   The runs and their headers are `brachy_gen_on.txt` / `gen_on.json`, `brachy_gen_off.txt` / `gen_off.json`, and
   `brachy_gen_on_stream2.txt` / `gen_on_stream2.json` (repeat, stream shifted by a dummy pd103:1e5 first).
   The run logs confirm the water Compton share at 0.03 MeV: 0.48683 with the switch on (= XCOM incoh / NIST total)
   and 0.53176 with it off (KN). Each run takes about 13 s for 12 M histories.
   The switch-off rerun reproduces the committed tables within the standard errors (I-125 10 cm 1.289 against 1.290).
   The repeat with the switch on agrees with the first far more closely than the stated standard errors (Pd-103
   identical to 4 digits at 5 and 10 cm), so it is probably not an independent sample. Treat it as a repeat.
6. `compare.mjs` writes `compare.txt`.

## Not run
test_lab.mjs and test_levels.mjs were not run: they are run only on adoption, and the engine is unchanged in
behaviour with the switch off.
