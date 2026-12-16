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

### S(x,Z) fit (`fit_sx.mjs`, `fit_sx.txt`)
Klein-Nishina x S/Z against the XCOM incoherent totals, 0.01 to 1 MeV. Hydrogen, exact 1s form, not fitted: largest
difference 0.09 %, which checks the method. Oxygen fitted: rms 0.64 %, largest 1.25 %. Elements up to Z = 32: rms
0.5 to 1.1 %. W, Pb, Bi: rms 2.6 to 2.9 %, largest 7.7 % (Bi). Free Klein-Nishina without S is up to 40 % above XCOM for
oxygen.

### Gate 2: thin water sphere against NIST mu_en/mu: PASS (`thin_sphere_gate.mjs`, `thin_sphere_gate.txt`)
Energy absorbed per interacting photon / NIST mu_en/mu, 10 million histories, R = 0.02 cm, with 1 s.d.:

| keV | switch on | switch off |
|---|---|---|
| 30 | 1.0065 ± 0.0064 | 0.9036 |
| 60 | 0.9969 ± 0.0105 | 0.8386 |
| 100 | 1.0014 ± 0.0085 | 0.9220 |
| 140.5 | 1.0088 ± 0.0083 | 0.9634 |

### Gate 1: brachytherapy: FAIL (`brachy_gen_on.mjs`, `gen_on.json`, 12 million histories each, 22 s; `compare.mjs`, `compare.txt`)
g_P(r) / TG-43U1 consensus with the switch on (standard error / consensus in brackets), next to the earlier columns:

| source, r | brachy_data.js now | engine 3.0 | D-19 test (KN angles) | this test (S angles) |
|---|---|---|---|---|
| I-125, 2 cm | 0.980 | 1.053 | 1.024 | 1.026 (0.003) |
| I-125, 3 cm | 0.962 | 1.110 | 1.052 | 1.052 (0.002) |
| I-125, 5 cm | 0.896 | 1.166 | 1.082 | 1.071 (0.004) |
| I-125, 10 cm | 0.737 | 1.289 | 1.133 | 1.093 (0.004) |
| Pd-103, 2 cm | 0.949 | 1.039 | 1.013 | 1.011 (0.002) |
| Pd-103, 3 cm | 0.886 | 1.063 | 1.025 | 1.014 (0.005) |
| Pd-103, 5 cm | 0.764 | 1.090 | 1.023 | 0.988 (0.004) |
| Pd-103, 10 cm | 0.465 | 0.865 | 0.801 | 0.753 (0.016) |

- 1a FAIL: I-125 at 3 cm 1.052 against the 1.050 limit (2 cm 1.026 passes).
- 1b FAIL for Pd-103: |0.753 - 1| = 0.247 against 0.151. I-125 passes (0.093 against 0.263).

### Decision (by the pre-registered rule)
Not adopted. The option stays in the engine, off by default; with it off the engine is bit-identical to `a75c262`
(a brachy run of I-125 1e6 and Pd-103 5e5 histories gives byte-identical output with the `a75c262` engine, and the D-18
sphere numbers are identical). `brachy_data.js` keeps the I-125 and Pd-103 tables from before 14 December 2026. D-16 and
D-19 stay open.

### What the evidence says
- The first-collision physics of water is now right with the option on: the thin sphere reads NIST mu_en/mu within 1 %
  from 30 to 140.5 keV. So the remaining I-125 excess is not in the interaction shares, nor in the energy transfer at
  one collision.
- Bound angles cut the I-125 excess beyond 5 cm (10 cm +13.3 % to +9.3 %) but not at 2 to 3 cm (3 cm unchanged at
  +5.2 %). Pd-103 falls below the consensus from 5 cm (10 cm 0.753 ± 0.016).
- Candidates left, untested: the coherent angular model (a sharp cone with no form factors, so coherent photons may stay
  too far forward); the line-source inversion (the engine's slice is uniform into the screen, so `mcRadial` computes a line source and inverts it to a point source; `invertLine` in `src/mods/brachy.js`); the source line spectra
  and the encapsulation the consensus includes and the point-source tally does not; the 10 keV photon cut-off.

### Changes kept (all behind the option, off by default)
- `src/engine.js`: INCOH (XCOM incoherent totals, from the D-19 test), SX (S(x,Z) parameters: hydrogen exact, others a
  fit), the option and `configure()`, per-material incoherent element shares, `incohAccept()`, and the rejection step in
  the Compton branch (no random number drawn when off). Header names the option.
- `src/mods/a_nm.js`: the sphere walk applies the same rejection when the option is on.
- `tools/t_nm.mjs`: one check with the option on (thin sphere at 60 keV, 1.0016 of NIST, tolerance 5 %; off it reads
  0.84), then the option is switched back off and checked off.
