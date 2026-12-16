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
