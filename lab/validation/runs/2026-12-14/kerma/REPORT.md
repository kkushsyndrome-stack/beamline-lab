# D-03 / BM-KNIST-001: why collision kerma reads high

Script: `lab/tools/kerma_study.mjs` (Node v24.19.0). It loads `src/engine.js` with in-memory patches; `src/engine.js`
itself is not changed. Four patches only add tallies (kerma by branch, absorption-branch kerma by energy, PCUT dumps)
and leave the random stream unchanged: seed 24 at 300k histories reproduces the suite's 1.016 (1.0158). The opt-in
variant `nocoh` adds one line to the absorption branch, `if (W.cohP && rand() < W.cohP(E)) continue;`: with
probability coh/mu_A the photon is not absorbed and flies on undeflected. The XCOM water partial cross-sections
(coherent, incoherent, photoelectric, pair) were read from physics.nist.gov (XCOM) on 14 December 2026 and are
embedded in the script. Each set is six seeds of 300k histories; ± is the standard error over the seeds. The date
stamps inside the run files are UTC (13 December).

## Measured ratio (K − R) / ref

| | 1.26 MeV | 5.95 MeV | 14.7 MeV |
|---|---|---|---|
| engine | 1.0142 ± 0.0017 | 1.0065 ± 0.0022 | 1.0123 ± 0.0030 |
| predicted ⟨mu_tr,eng / mu_en⟩ (1 − g_eng) | 1.0125 | 1.0054 | 1.0101 |
| nocoh | 0.9995 ± 0.0036 | 1.0037 ± 0.0033 | 1.0007 ± 0.0027 |

The collision tally agrees with Σ F·E·mu_tr,eng to 1.0016, 1.0011 and 1.0022 (each within 1 s.e.), so the excess is
set by the cross-sections, not by the tallies. The single-seed spread at 300k histories is about 0.4 to 0.7 % (s.d.).

## Candidates (share of the reference)

| | 1.26 | 5.95 | 14.7 MeV |
|---|---|---|---|
| bin centre against bin average | ≤ 0.0005 % | ≤ 0.0005 % | ≤ 0.0005 % |
| 10 keV floor; PCUT dumps | 0; ≤ 2e-5 % | same | same |
| log-log against linear mu_en | 0.02 % | 0.03 % | 0.10 % |
| **Rayleigh absorbed at full E** | **+1.62 %** | **+0.37 %** | **+0.24 %** |
| … of which photons below 0.2 MeV | 1.37 % | 0.33 % | 0.22 % |
| absorption beyond coherent + photoelectric (KN ≠ bound incoherent) | −0.35 % | +0.19 % | +0.22 % |
| Compton transfer, KN against XCOM incoherent | +0.05 % | −0.16 % | −0.23 % |
| pair, engine against XCOM | −0.01 % | +0.07 % | +0.17 % |
| radiative, g* − g_eng | −0.05 % | +0.08 % | **+0.59 %** |
| sum (= predicted − 1) | 1.26 % | 0.54 % | 1.00 % |

g* is derived, not tabulated: g* = 1 − mu_en / mu_tr, with mu_tr from XCOM (incoherent times the Klein-Nishina
transfer fraction, plus photoelectric, plus pair times (1 − 2mc²/E)).

## Cause

- **Established:** coherent scattering is booked as photoelectric absorption (engine.js header; the absorption branch
  is mu − mu_KN − mu_pair) and the full photon energy goes to kerma. At the primary energy this is only 0.12 % of mu_en
  at 1.26 MeV; the effect comes from the scattered spectrum, where coherent scattering is 30 to 46 % of mu_en at 30 to
  80 keV. Removing it brings all three ratios to 1 within 0.4 %.
- **Candidate (largest at 14.7 MeV), not established:** radiated energy may be under-booked. The radiated tally holds
  only discrete bremsstrahlung above 10 keV and there is no annihilation in flight; g_eng is 4.57 % against a derived
  5.16 %. The 14.7 MeV budget does not close (see the cautions below), so this is not shown to be the remainder.
- **Not the cause:** fluence binning, the 10 keV floor and interpolation (together below 0.1 %).

## Cautions on the derivation and the budget

- The derived g* = 1 − mu_en/mu_tr goes negative between 30 and 150 keV, down to −0.0126 at 60 and 80 keV
  (`det.txt`). A negative g is unphysical, so the derived mu_tr is about 1 % low there and the derivation is not
  good to 0.5 %.
- The XCOM incoherent value at 14.72 MeV (0.01284 cm²/g) exceeds the free-electron Klein-Nishina value for water
  (0.012787, which the engine matches). Bound incoherent scattering cannot exceed the free-electron value, so that
  XCOM column holds extra terms. They feed both the "Compton transfer" row (−0.23 %) and the "radiative" row
  (+0.59 %), which offset each other.
- The 14.7 MeV budget does not close: nocoh reads 1.0007 against an expected 1.0076.
- The nocoh variant uses min(1, coh/mu_A). Between about 0.15 and 0.6 MeV it therefore removes all absorption,
  photoelectric included, not only the coherent part.
- Established, and unaffected by the above: Rayleigh booked as absorption (supported by the code, the +1.62 % budget
  row at 1.26 MeV, and nocoh 0.9995 ± 0.0036 at 1.26 MeV).

## Where the fault is

In the engine, as a physics simplification. The test's reference calculation is correct; the registry's description
of the check as an exact identity is not.

## Proposed change (not applied; an engine change needs the owner's approval)

1. Carry a coherent cross-section per material and sample it with no energy transfer, so that absorption is
   photoelectric only; ideally take the Compton share from bound incoherent scattering.
2. Consider annihilation in flight (a candidate only; see the cautions below).
3. Have the test print the seed spread; tighten the gate only after (1).

## Still needed

- Coherent cross-section tables for every material (from XCOM, read at the time).
- An independent tabulated g to check g_eng against.
- More histories at 14.7 MeV: nocoh reads 1.0007 against an expected value of about 1.008 (2.5 s.e. apart).
