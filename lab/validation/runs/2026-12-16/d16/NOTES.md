# D-16 / D-19: bound incoherent scattering with angles from Klein-Nishina x S(x,Z)/Z (16 Dec 2026)

## Pre-registration (written before any run that shows a result)

Branch from `project-excellence` at `a75c262` (release 3.0.1).

### Hypothesis
Binding suppresses small-angle incoherent scattering. The test of 15 December (`../../2026-12-15/d19/`) took the
bound (XCOM incoherent) Compton share but kept Klein-Nishina angles, which are then too far forward and may carry
energy too deep. Sampling the angle from Klein-Nishina x S(x,Z)/Z (Waller-Hartree, no Doppler broadening; the scattered
energy keeps the Compton formula) may remove the rest of the I-125 excess.

### Data
- The program holds no incoherent scattering function S(x,Z). It does hold the XCOM incoherent totals per element (run
  file `../../2026-12-14/xcom/xcom_elements.txt`, the same XCOM read as the coherent table already in `src/engine.js`).
- No new published data is added. Hydrogen uses the exact hydrogen-atom (1s) result S(x) = 1 - (1 + (2 pi a0 x)^2)^-4
  (physics, not a table). Every other element uses a two-parameter form S/Z = 1 - (1 + (x/b)^2)^-p **fitted** to that
  element's XCOM incoherent totals (Klein-Nishina x S/Z integrated over angle, against XCOM, 0.01 to 1 MeV). This is a fit,
  not the published S(x,Z), and is said so wherever it is used. The fit residual is reported, and the hydrogen form is
  checked against XCOM's hydrogen totals in the same way.
- Terms: `THIRD_PARTY_NOTICES.md` names NIST SRD 126 only and states that NIST asserts copyright and permission has not
  been sought. XCOM (SRD 8) is not named there, although its coherent table is already embedded since D-03. Adding the
  incoherent totals from the same XCOM read does not change that position, but the notice gap is reported as open.

### Switch
Engine option `boundIncoh` (default off). On: the Compton share is the XCOM incoherent total (mixture rule, cut to what
pair leaves, as in the D-19 test), and the angle is Klein-Nishina accepted with probability S(x,Z)/Z of an element drawn
by its share of the incoherent cross-section. Off: bit-identical to `a75c262`.

### Gates (fixed now; not to be loosened after results)
1. **D-19 brachytherapy gate, unchanged.** I-125 and Pd-103 radial dose tables regenerated with the switch on (same
   generator, `tools/t_brachy_gen.mjs`, 6 million histories each or more):
   a. the `t_brachy.mjs` check as it stands: I-125 g_P(r) within 5 % of the TG-43U1 consensus g_P at 2 and 3 cm
      (|ratio - 1| <= 0.05);
   b. the D-19 adoption rule of 15 December: at 10 cm both sources closer to the consensus than the tables they would
      replace. Read strictly here, against both candidates: closer than the tables in `brachy_data.js` now (I-125 0.737,
      Pd-103 0.465) and than the current engine's regeneration (I-125 1.290, Pd-103 0.849). So |ratio - 1| at 10 cm must
      be below 0.151 for Pd-103 and below 0.263 for I-125 (Pd-103 is the binding one).
2. **Thin water sphere against NIST mu_en/mu**, the walk of D-18 (`NM.sphereAF`, R = 0.02 cm, 10 million histories, the
   switch on): energy absorbed per interacting photon / (mu_en/mu of the NIST water table the engine holds) within
   **3 %** at 30, 60, 100 and 140.5 keV. Basis: statistics, about 1 % (1 s.d.) at 60 keV, the worst case, with 10 million
   histories; second collisions add about +0.5 %; left out are Doppler broadening and the binding energy in the Compton
   energy transfer, and the S(x,Z) here is a fit; the radiative yield is below 0.1 % in water at these energies. With
   the switch off the walk reads 0.90, 0.84 and 0.96 of NIST at 30, 60 and 140.5 keV (D-18 notes), so the gate can fail.
3. **Full tier** (`node tools/run_tests.mjs --full`, which builds first) passing, with every moved expected value
   recorded before / after with its reason.

Adoption: only if 1a, 1b and 2 all pass with the switch on. Then the switch becomes the default, I-125 and Pd-103 are
regenerated, the "earlier tables" labels go from the brachy page and About > Limits, and D-16 and D-19 close. If any
fails: the switch stays off by default, results are recorded here, and D-16 and D-19 stay open with this evidence.

## Results (after the pre-registration commit)

All results below are from the final code (element drawn once per event; see "Element draw"). The first run, with
the biased draw, gave the same verdicts (gate 2 1.0065, 0.9969, 1.0014, 1.0088; gate 1 I-125 3 cm 1.052, Pd-103 10 cm
0.753; full tier 115 of 115) and is superseded.

### S(x,Z) fit (`fit_sx.mjs`, `fit_sx.txt`)
Klein-Nishina x S/Z against the XCOM incoherent totals, 0.01 to 1 MeV. Hydrogen, exact 1s form, not fitted: largest
difference 0.09 %, which checks the method. Oxygen fitted: rms 0.64 %, largest 1.25 %. Elements up to Z = 32: rms
0.5 to 1.1 %. W, Pb, Bi: rms 2.6 to 2.9 %, largest 7.7 % (Bi). Free Klein-Nishina without S is up to 40 % above XCOM for
oxygen.

### Element draw (`element_draw_check.mjs`, `element_draw_check.txt`)
Water, 30 keV, 4 million samples each, against direct integration of sum_Z n_Z KN S_Z (true hydrogen share of
incoherent events 0.2161; engine share from XCOM 0.2166):
- A, element by incoherent share redrawn on every rejection (the first version): hydrogen 0.2337, chi2 38.6 on 20 bins.
  Biased: each element's mean acceptance is counted twice.
- B, element by incoherent share drawn once, Klein-Nishina resampled until S/Z keeps it: 0.2168, chi2 11.2.
- C, element by electron share redrawn on every rejection: 0.2161, chi2 22.0. Also exact.
- E, the engine's `incohElement` and `incohKeep` as now used (B): 0.2167, chi2 18.1.
The cosine chi2 separates the shapes of H and O weakly, so the hydrogen share is the decisive figure. B is used, because
its element shares follow the XCOM totals and not the fit. The reviewer estimated the effect of A on mean energy transfer
at -0.22 % at 20 keV and -0.09 % at 30 keV.

### Gate 2: thin water sphere against NIST mu_en/mu: PASS (`thin_sphere_gate.mjs`, `thin_sphere_gate.txt`)
Energy absorbed per interacting photon / NIST mu_en/mu, 10 million histories, R = 0.02 cm, with 1 s.d.:

| keV | switch on | switch off |
|---|---|---|
| 20 (diagnostic, added after review; not a gate) | 1.0071 ± 0.0035 | 0.9557 |
| 30 | 1.0077 ± 0.0064 | 0.9036 |
| 60 | 0.9890 ± 0.0104 | 0.8386 |
| 100 | 1.0119 ± 0.0086 | 0.9220 |
| 140.5 | 1.0109 ± 0.0082 | 0.9634 |

### Gate 1: brachytherapy: FAIL (`brachy_gen_on.mjs`, `gen_on.json`, 12 million histories each, about 22 s; `compare.mjs`, `compare.txt`)
g_P(r) / TG-43U1 consensus (standard error / consensus in brackets). "3.0 rerun" is the switch-off rerun of 15 December
(d19 `gen_off.json`). The 10 cm limits use the pre-registered values (1.290 and 0.849, the D-14 table of 15 December),
which differ from this rerun within its statistics.

| source, r | brachy_data.js now | 3.0 rerun | D-19 test (KN angles) | this test (S angles) |
|---|---|---|---|---|
| I-125, 2 cm | 0.980 | 1.053 | 1.024 | 1.025 (0.002) |
| I-125, 3 cm | 0.962 | 1.110 | 1.052 | 1.052 (0.003) |
| I-125, 5 cm | 0.896 | 1.166 | 1.082 | 1.063 (0.003) |
| I-125, 10 cm | 0.737 | 1.289 | 1.133 | 1.087 (0.004) |
| Pd-103, 2 cm | 0.949 | 1.039 | 1.013 | 1.008 (0.003) |
| Pd-103, 3 cm | 0.886 | 1.063 | 1.025 | 1.014 (0.003) |
| Pd-103, 5 cm | 0.764 | 1.090 | 1.023 | 0.998 (0.006) |
| Pd-103, 10 cm | 0.465 | 0.865 | 0.801 | 0.753 (0.016) |

- 1a FAIL: I-125 at 3 cm 1.052 against the 1.050 limit (2 cm 1.025 passes).
- 1b FAIL for Pd-103: |0.753 - 1| = 0.247 against 0.151. I-125 passes (0.087 against 0.263).

### Decision (by the pre-registered rule)
Not adopted. The option stays in the engine, off by default. With it off the engine is bit-identical to `a75c262`:
- a brachy run of I-125 1e6 and Pd-103 5e5 histories gives byte-identical output with the `a75c262` engine;
- the D-18 sphere numbers are identical;
- the reviewer found identical world hashes and tables, also after switching on and off.

`brachy_data.js` keeps the I-125 and Pd-103 tables from before 14 December 2026. D-16 and D-19 stay open.

### What the evidence says
- With the option on, the thin sphere is consistent with NIST mu_en/mu within about 1 % from 20 to 140.5 keV. That
  tests only a combination of the interaction shares and the mean energy transfer at one collision, at about 1 % (1 s.d.),
  so offsetting errors could hide. It is also close to circular: NIST mu_en and the fitted S both rest on bound-incoherent
  data of the XCOM kind. It says nothing about the angle and energy spectrum of the scattered photons, which drive g(r).
- Bound angles cut the I-125 excess beyond 5 cm (10 cm +13.3 % to +8.7 %) but not at 2 to 3 cm (3 cm still +5.2 %).
  Pd-103 falls below the consensus at 10 cm (0.753 ± 0.016).
- Candidates left, untested:
  - the coherent angular model (a sharp cone with no form factors);
  - the line-source inversion (the engine's slice is uniform into the screen, so `mcRadial` computes a line source and
    inverts it to a point source; `invertLine` in `src/mods/brachy.js`);
  - the source line spectra, and the encapsulation that the consensus includes and the point-source tally does not;
  - the 10 keV photon cut-off;
  - the scattered-photon spectrum itself (no Doppler broadening).

### Changes kept (all behind the option, off by default)
- `src/engine.js`:
  - INCOH, the XCOM incoherent totals from the D-19 test;
  - SX, the S(x,Z) parameters (hydrogen exact, other elements a fit);
  - the option and `configure()`;
  - per-material incoherent element shares;
  - `incohElement()` and `incohKeep()`, and the rejection step in the Compton branch (no random number drawn when off);
  - a header line naming the option.
- `src/mods/a_nm.js`: when the option is on, the sphere walk applies the same step, with the element drawn once per
  event outside the retry loop.
- `tools/t_nm.mjs`: one check with the option on (thin sphere at 60 keV, 0.996 of NIST, tolerance 5 %; off it reads
  0.84). The option is switched back off in a `finally`, then checked to be off.

### Independent review (16 Dec 2026)
1. Element draw biased (defect). Fixed: B, as above.
2. x, cosines, hydrogen form, rejection: nothing wrong.
3. Fit integral and factors: nothing wrong; hydrogen reproduces; the quadrature has converged.
4. Bit-identity when off: confirmed independently.
5. The on-check in `t_nm` needed try/finally. Done.
6. The gates were applied as written. The "3.0" column showed the rerun (0.865), not the limit's 0.849. Now labelled.
7. "The remaining excess is not in the shares nor the energy transfer" overclaimed. Reworded as above, and the 20 keV
   point was added as a diagnostic.

## Full tier
`node tools/run_tests.mjs --full` (builds first) on `e75f1e2`, the final code: 115 of 115 passed, 08:20 to 08:48 UTC (`run_tests_full.txt`). The run on `e33f21e`, with the first element draw, also passed 115 of 115 (`run_tests_full_e33f21e.txt`). No expected value moved: with the option off the engine is unchanged, and the only new checks are in `t_nm.mjs`.
