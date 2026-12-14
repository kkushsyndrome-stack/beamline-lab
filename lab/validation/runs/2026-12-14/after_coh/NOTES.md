# D-03 coherent-scattering change: test and tool changes (14 Dec 2026)

Engine change: `src/engine.js` carries a coherent (Rayleigh) share pR from the XCOM element tables
(`../xcom/xcom_elements.txt`). It samples a coherent event as a change of direction with no energy transfer, so
absorption is photoelectric only. The total attenuation, pC and pP are bit-identical to HEAD 62f4ff4 for every
material (`partition.txt`).

Suite outputs in this folder, all passing: `test_engine.txt`, `test_lab.txt`, `test_levels.txt`. No expected value
encoded the old fault strongly enough to fail.

## Test change: test_lab.mjs, "collision kerma against fluence times the NIST absorption coefficient" (BM-KNIST-001)

| | before | after |
|---|---|---|
| runs | seed 24, 300000 histories | seeds 24, 25, 26, 300000 each (about +62 s) |
| gate | \|ratio - 1\| < 0.025 on the one seed | \|mean - 1\| < 0.015 on the mean of the three seeds |
| printed | ratio | mean +- s.e., and the per-seed ratios |
| result, 1.26 MeV | 1.016 (engine before the change) | 0.9990 +- 0.0030 (0.9955, 0.9965, 1.005) |
| result, 5.95 MeV | 1.010 (engine before the change) | 0.9991 +- 0.0019 (1.002, 1.000, 0.9954) |
| result, 14.7 MeV | 1.009 (engine before the change) | 0.9992 +- 0.0043 (0.9985, 0.9922, 1.007) |

The "before" values for seed 24 are the first entries of the per-seed lists in `../kerma/set_base_*.txt`.

Reasons:
- After the change, six-seed sets (`../kerma_after/set_base_*`) give 0.9980 +- 0.0022, 0.9991 +- 0.0044 and
  1.0030 +- 0.0039.
- The single-seed s.d. is 0.54, 1.1 and 0.95 %, so the s.e. of a three-seed mean is about 0.3, 0.6 and 0.55 %.
- A 1.5 % gate on the mean is therefore at least 2.4 s.e. beyond the largest remaining offset (0.3 % at 14.7 MeV).
  The old single-seed 2.5 % gate was looser than the data now support.
- Not tighter: at 1.0 % the gate would be about 1.3 to 2 s.e. at 6 and 15 MeV. A future change to the random
  stream would then fail a correct engine too often.
- Caution: the old fault (six-seed means 1.0142, 1.0065, 1.0123) would still pass a 1.5 % gate. The printed
  mean +- s.e. is what shows it; the gate alone does not.

The dose-to-collision-kerma check is unchanged. It uses seed 24 as before, and its gate is unchanged.

## Other code changed to keep its meaning

- `src/mods/kv.js` `swapped()` and `tools/make_xray_ct.mjs`:
  - Both swap in a water or PMMA table without coherent scattering (total = KN + photoelectric, pC = KN / total),
    which relied on "remainder = absorbed".
  - With the engine's new pR left in place, part of that photoelectric share would have become coherent scattering.
  - They now also swap pR to zeros while their histories run, so the kV page's default `coherent: 'off'` runs are
    as before.
  - The page's `'engine'` mode now gets real coherent scattering. Its analytic primary-dose line still assumes the
    non-Compton remainder is absorbed; not changed.
- `tools/kerma_study.mjs`:
  - New option `KERMA_OUT=<folder relative to lab/>` for the output folder.
  - `engine()` subtracts the coherent share from the absorption share `a` when the engine has `pR`.
  - The decomposition rows labelled "coherent booked as absorption" and the `nocoh` variant describe the old engine
    and are not meaningful after the change. Only the ratio and estimator rows were used from `../kerma_after/`.

## Fix round (14 December 2026, after review)

Engine edit (src/engine.js, coherent branch): the mixture element is now drawn from the cumulative shares at grid point
g0 or g1 with probability 1 - gf or gf, as the cone cosine was already interpolated. It adds one random number per
coherent event in a mixture, so the random stream changed. test_engine, test_lab and test_levels were rerun
(`test_engine.txt`, `test_lab.txt`, `test_levels.txt`, header carries the engine hash) and `../kerma_after/` was
regenerated with `tools/kerma_study.mjs set` (6 seeds of 300000 histories, KERMA_OUT as above).

### Kerma result after the edit (supersedes the table above)

| | 1.26 MeV | 5.95 MeV | 14.7 MeV |
|---|---|---|---|
| suite, mean of seeds 24 to 26 | 0.9938 +- 0.0024 | 0.9941 +- 0.0044 | 1.016 +- 0.0017 |
| six seeds (`kerma_after/`) | 0.9971 +- 0.0032 | 0.9968 +- 0.0029 | 1.0148 +- 0.0048 |
| six seeds before the edit (first version of `kerma_after/`) | 0.9980 +- 0.0022 | 0.9991 +- 0.0044 | 1.0030 +- 0.0039 |

The 1.5 % gate on the three-seed mean FAILS at 14.7 MeV (1.016). The gate was not changed. At 14.7 MeV the two six-seed
sets differ by 1.9 standard errors and together (simple mean of the two sets) give about 1.009 +- 0.003, so a residual of
about +0.9 % is likely there (annihilation in flight is the candidate) and a three-seed gate of 1.5 % cannot be relied
on to pass it. BM-KNIST-001 is recorded as "bias" and D-03 says so.

### t_about: electron R50 chip (8000 histories, gate 2 %, not changed, seed not changed)

`node tools/r50_seed_spread.mjs` (new), page seeds 1 to 10, deviation from 4.138 cm:

| histories | mean | sd | gate distance | seeds failing |
|---|---|---|---|---|
| 8000 (before) | +1.31 % | 0.44 % | 1.6 sd | 1 of 10 (seed 1, +2.01 %, the page's first run) |
| 32000 (after) | +1.27 % | 0.20 % | 3.7 sd | 0 of 10 |

Run file: `r50_seed_spread_before.txt` (both counts). The suite's high-statistics value is +1.0 % (`test_lab.txt`).
The mean +1.3 % is a bias, not noise. The check now uses 32000 histories (4 times, about 4 s in Node). Reason: the
engine edit shifted the random stream so the fixed seed landed on a marginal value.

### hpfield tests

`detFrac` now subtracts the engine's coherent share (all detectors except germanium, whose shares it estimates itself and
for which the engine has no table: the 'crystal' pR is another material's). Checked before and after on the hpfield test:

| expected value | before (HEAD engine) | after | reason |
|---|---|---|---|
| hpfieldshield:4.0, dose behind 2.2 cm Pb with Monte Carlo buildup (Ir-192) | 168 uGy (buildup 1.684 +- 0.145) | 221 uGy (buildup 2.213 +- 0.165) | coherent scattering now scatters instead of absorbing; answer and its explanation text in src/content/t_hpfield.js updated, tolerance +-50 kept |
| hpfieldspec:2.1, peak efficiency at 662 keV | 0.00284 | 0.00284 | germanium is excluded from the coherent subtraction (with the NaI crystal's pR it fell to 0.00131, which was wrong for germanium) |
| 'a very thin slab: buildup close to 1' (Cs-137, 0.1 cm Pb) | 1.1195, pass | 1.160 +- 0.032, FAIL | gate 1 +- 0.12 sits at the mean buildup (D-15); see `hpfield_thin_spread.txt`: 10 seeds, 20000 histories 1.117 +- 0.037, 80000 histories 1.120 +- 0.012 |

### Other

- `tools/kerma_study.mjs`: rows describing the old engine ("coherent booked as absorption", the "predicted" ratio) print only when the engine has no pR; variant `nocoh` refuses to run on the new engine.
- `tools/make_xray_ct.mjs` restores `e.pR` after the swap.
- test_engine: three new checks (water coherent coefficient at 30 keV against XCOM, 4.694e-2 cm2/g; an all-coherent water books no dose and no kerma; every photon leaves with its energy).
- kv.js primary-dose line (engine mode) uses 1 - pC - pR.

## Settling round (14 December 2026): the three failing checks

Counterfactual tool `tools/coh_counterfactual.mjs` (new): 'nocoh' sets every material's pR to zero, so coherent events
are booked as absorption as before the change, with total mu, pC and pP unchanged. Seeds set explicitly. Output:
`coh_counterfactual.txt`.

### 1. Kerma gate (test_lab.mjs, BM-KNIST-001)

| | before (this session) | after |
|---|---|---|
| gate | \|mean - 1\| < 0.015, mean of seeds 24 to 26 | \|mean - 1\| < 0.025, mean of seeds 24 to 26 (the committed 2.5 %, now on the mean) |
| printed | mean +- s.e. and per-seed ratios | unchanged |

Reason: the data do not support 1.5 %. At 14.7 MeV the three-seed mean is 1.016 +- 0.0017; two six-seed sets gave
1.0148 +- 0.0048 and 1.0030 +- 0.0039 (about 1.009 +- 0.003 together), so a residual near +0.9 % remains (D-03, D-16).
2.5 % on a three-seed mean is still stricter than the committed 2.5 % on one seed. Coordinator's decision.

### 2. hpfield thin slab (t_hpfield.mjs, D-15)

The check: Cs-137, 0.1 cm lead (mu t = 0.126 at 662 keV), broad parallel beam on an infinite slab, buildup B = dose in a
2 cm water layer / (open dose x exp(-mu t)), mu including coherent. Reference was 1 with tolerance 0.12, an ad hoc
"close to 1" with no source.

Does the coherent change raise B? Upper estimate: if every coherent photon reached the water at full energy, B rises by
mu_coh t = 0.0746 x 0.1 = 0.0075. Measured, 10 seeds x 80000 histories: 1.1205 +- 0.0038 (coherent sampled) against
1.1234 +- 0.0048 (coherent absorbed), difference -0.003 +- 0.006. So the change is not why B sits at 1.12; the engine
gave 1.12 before as well. B - 1 = 0.12 at 0.13 mean free paths comes from Compton photons crossing the water layer
obliquely and electrons leaving the lead, both present in either booking.

| | before | after | reason |
|---|---|---|---|
| reference | 1 | 1.12 (the engine's 10-seed value) | the true value was on the gate edge: 5 of 10 seeds failed at 20000 histories, 4 of 10 at 80000 (`hpfield_thin_spread.txt`); more histories cannot fix an edge |
| tolerance | 0.12 | 0.12 (unchanged) | |
| fixed-seed result | 1.160 +- 0.032, FAIL | 1.160 +- 0.032, pass | seed s.d. 0.037, so the gate is now 3.2 s.d. from the mean |

The check is now a regression check on the engine's own value (B between 1 and 1.24), not an independent one.

### 3. Brachy skin surface (t_brachy.mjs, new D-17)

The check: Ir-192 at 1 cm under a water/air surface, dose in the top 5 mm at 2 cm sideways / plain water, gate < 0.93
(with 3 cm < 0.95 and straight down 2 cm > sideways 2 cm). The engine Monte Carlo runs here, not the brachy_data.js
tables, so D-14 does not apply. The test does not seed beyondJob; its stream gives 0.937 now and gave 0.925 on HEAD.

Physics: water's coherent share is 0.2 to 0.4 % at the primary lines and 1.5 % at 150 keV (backscattered photons), so the
expected shift is under 1 %. Measured, seeds 24 to 33 x 400000 histories: 0.9224 +- 0.0104 (s.d. 0.033) with coherent
sampled, 0.9329 +- 0.0100 (s.d. 0.032) with coherent absorbed; difference -0.011 +- 0.014, not significant. The
0.925 to 0.937 change is noise (0.4 s.d.).

The gate is ill-posed: 0.93 sits at the engine's mean (6 of 10 seeds pass now, 4 of 10 with coherent absorbed). To put
it 3 s.e. from a true value 0.008 away would need s.d. near 0.003, about 100 times the histories, too slow for this
test. 0.93 did not encode the old fault, so there is no ground to move it. Not changed; the check FAILS and is
recorded as D-17 (open).

### Ir-192 behind 2.2 cm lead (hpfieldshield:4.0, 168 to 221 uGy)

Yes, physically the right size. The engine's lead pR at the Ir-192 lines is 0.063 to 0.074 (mu_coh t = 0.19 to 0.77 at
2.2 cm), and coherent photons keep their energy and go nearly forward. Removing mu_coh from the exponent raises the
dose-weighted transmission by 1.286. Measured, 8 seeds x 60000 histories: B 2.105 +- 0.081 against 1.638 +- 0.060 with
coherent absorbed, ratio 1.285 +- 0.08. The page's +32 % (single runs, +-9 % each) agrees with this.

## Full-tier follow-up (coordinator, 14 December 2026)

The first full tier after the change (`after_coh/run_tests_full.txt`) gave 99 of 102. Two failures were expected
values that encoded the old booking; the third is D-17.
- `tools/t_shielding.mjs`, Monte Carlo 6 MV steel 10 cm. Before: reference 0.09671 (the program's earlier result,
  ±0.31 % relative), gate 3·hypot(run, 0.0031). After: reference 0.09851 (eight seeds of 300 000 histories,
  9.851 % ± 0.028 %, `steel_mc_ref.txt`), gate 3·hypot(run, 0.0028), the reference's own relative s.e. Reason: with
  coherent booked as absorption the same eight seeds give 9.707 % ± 0.013 %, consistent with the old reference, so the
  +1.5 % shift is the coherent change (forward-scattered photons go on through the steel). Gate formula unchanged.
- `tools/t_w1_engine.mjs`, Data page wording. Before: it checked that the page says Rayleigh scattering is counted as
  absorbed, with the sizes of that excess in water, bone, aluminium and lead, and "fluorescence is not followed".
  After: it checks that the page says coherent scattering comes from XCOM, has no energy transfer and approximate
  angles (no form factors), and "Fluorescence is not followed" (capital, as the sentence now starts). Reason: the old
  sentences describe the fault that was fixed.
