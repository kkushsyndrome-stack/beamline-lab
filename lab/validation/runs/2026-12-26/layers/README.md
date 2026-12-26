# Two concentric shielding layers: independent transport evidence

Observed repository HEAD: `d74df3ee11fe7acfdb8da7feaee166703fa1a123`. The application source contained uncommitted changes; the evaluated hpdose.js SHA-256 is `b9698ee7153036d2d0b36962d8cf36623183beeb9b14c375f8423cbda8a39e64`. Evaluation UTC: 2026-12-26T12:40:56.262Z. See comparison.json for harness hash and full precision.

## Method and scope

The independent NumPy transport was taken from the existing referee mc.py, whose header dates its saved NIST inputs to 24 December 2026. This run used those saved inputs, not a new web retrieval. prepare.py extracts the numerical arrays and changes only input loading; transport.py retains the original transport algorithms. It imports no application code. All five extracted tables match the original parser arrays exactly. The package contains numerical data and local code only; no saved web HTML or proprietary publication content is copied.

Geometry is an isotropic point source at the centre of a solid metal sphere, concentric concrete shell, and vacuum outside. The metal radius and concrete radial thickness are the stated centimetres. This is a spherical far-field air-kerma transmission ratio, not an infinite planar slab or a local dose measurement. At the start of every photon flight the next-flight escape contribution is its weight times exp(-optical depth) times E mu_en,air(E), normalized to source-energy kerma. Contributions accumulate per source history across Compton scatters. Forced collisions sample optical depth conditional on a collision before escape; the weight is multiplied by the collision probability and incoherent/total attenuation ratio. Compton angles follow Klein-Nishina via the original Kahn sampler. Low-weight roulette: below 1e-3, survival probability 0.1 and surviving weight times 10; energy cutoff 0.020 MeV.

NIST XCOM supplies incoherent scattering and total attenuation excluding coherent scattering, log-log interpolated. Densities in g/cm3: lead 11.35, tungsten 19.3, concrete 2.3 (iron 7.874 is preserved as an unused input). Coherent scattering, fluorescence, electron transport and secondary photons from pair production are absent; non-Compton interactions remove weight. Air energy-absorption coefficients supply kerma weighting. The 1.25 MeV historical cases therefore have additional limitations from omitted pair secondaries. The lower-energy fresh comparisons stay above 0.3 MeV at the source, but cutoff and fluorescence limitations remain. Model and cross-section uncertainty are not included in the quoted statistical errors.

The original 16 values used N=80000 each and one continuous NumPy default_rng(261226), in the order stored in original16.jsonl. check_reference.py replays that exact order; all 16 means and SEs reproduce with zero numerical difference on the recorded environment (absolute tolerance 1e-15). original16_generator.py is the untouched historical script for provenance; its old working-directory import should not be used as the package replay command.

Fresh cases were selected before their MC output: the two 0.468 MeV, 2 cm metal + 20 cm concrete cases receive 1000000 histories each, in twenty independent batches of 50000. Six other cases receive four batches of 50000: both metals with 10/30 cm concrete at 0.468 MeV and 2 cm metal, and both metals with 10 cm concrete at 0.316 MeV and 0.5 cm metal. Seed = 261226800 + 100*case_index + batch_index; exact seeds and individual batch scores are saved. No product parameters were tuned by this worker.

For equal batch sizes, mean = average(batch means); SE = sqrt(sum(batch SE squared))/number of batches. Each batch SE is the original estimator population standard deviation over sqrt(N). The tiny N/(N-1) correction is not applied. CI95 is mean +/- 1.96 SE and is an approximate normal statistical interval only. batch_mean_SE is separately reported as a cross-check, with only four batches for the modest cases. The 30 cm tungsten result has 8.87% relative SE and should not support fine distinctions. Raw history arrays are discarded per batch to bound RAM.

Sources: [NIST XCOM database](https://physics.nist.gov/PhysRefData/Xcom/html/xcom1.html), [XCOM method](https://physics.nist.gov/PhysRefData/Xcom/Text/intro.html), [NIST dry-air mass attenuation and energy-absorption table](https://physics.nist.gov/PhysRefData/XrayMassCoef/ComTab/air.html). input_provenance.json gives original saved-file hashes, extraction conventions, Python and NumPy versions. transport_inputs.json holds natural-log numerical arrays with the original edge perturbations.

## Comparison definitions

The current model is called through tools/dom.mjs boot and BL.hpdose.lineT(E, [{mat: metal, cm}, {mat: concrete, cm}], true), near omitted (far field). The old product comparison is explicitly the current single-metal lineT multiplied by the current single-concrete lineT. It isolates the previous separate-material multiplication approximation; it does not replay every older engine revision. All table ratios are application prediction / independent MC. These are quantitative comparisons, not significance tests or a newly chosen acceptance band.

## Fresh Monte Carlo results

| Metal | E MeV | Metal cm | Concrete cm | N | MC | SE | Current / MC | Old product / MC |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| lead | 0.468 | 2 | 20 | 1000000 | 0.00288321327 | 2.5157e-05 | 1.21617 | 1.26577 |
| tungsten | 0.468 | 2 | 20 | 1000000 | 0.000666319683 | 1.1813e-05 | 1.22883 | 1.29266 |
| lead | 0.468 | 2 | 10 | 200000 | 0.0114522989 | 0.00011603 | 1.20019 | 1.21430 |
| lead | 0.468 | 2 | 30 | 200000 | 0.000596620933 | 2.4063e-05 | 1.23603 | 1.32346 |
| tungsten | 0.468 | 2 | 10 | 200000 | 0.00261147482 | 5.3596e-05 | 1.23845 | 1.25680 |
| tungsten | 0.468 | 2 | 30 | 200000 | 0.000141056967 | 1.2509e-05 | 1.21073 | 1.32113 |
| lead | 0.316 | 0.5 | 10 | 200000 | 0.055142268 | 0.00026385 | 1.16025 | 1.16967 |
| tungsten | 0.316 | 0.5 | 10 | 200000 | 0.029706033 | 0.00019506 | 1.15573 | 1.16759 |

The current model is closer to MC than the old product at all eight fresh cases, yet remains 15.6 to 23.8% above the independent transport. For the million-history cases the overestimates are 21.6% (lead) and 22.9% (tungsten), larger than the statistical uncertainty. These observations do not establish clinical accuracy or validate other layer orders, materials, spectra, near-field geometry, slab geometry, higher scatter spectra, or ambient-dose conversion.

## Preserved original 16 references

| Metal | E MeV | Metal cm | Concrete cm | MC | SE | Current / MC | Old product / MC |
|---|---:|---:|---:|---:|---:|---:|---:|
| lead | 0.316 | 0.5 | 20 | 0.0110488102 | 0.00017802 | 1.16166 | 1.19131 |
| lead | 0.468 | 2 | 20 | 0.00296232976 | 9.1335e-05 | 1.18369 | 1.23197 |
| lead | 0.661655 | 2 | 20 | 0.0166146849 | 0.00021112 | 1.12620 | 1.18260 |
| lead | 1.25 | 4 | 20 | 0.0256218022 | 0.00026147 | 1.02682 | 1.10600 |
| lead | 0.4 | 1 | 20 | 0.00855672022 | 0.0001547 | 1.18728 | 1.22537 |
| lead | 0.55 | 1.5 | 20 | 0.0153744767 | 0.00020695 | 1.12949 | 1.17691 |
| lead | 0.8 | 3 | 20 | 0.0128254805 | 0.00018469 | 1.11727 | 1.18409 |
| lead | 1 | 3 | 20 | 0.0259246083 | 0.00026211 | 1.08318 | 1.15497 |
| tungsten | 0.316 | 0.5 | 20 | 0.005880199 | 0.00012989 | 1.16575 | 1.20375 |
| tungsten | 0.468 | 2 | 20 | 0.00065359314 | 4.3993e-05 | 1.25276 | 1.31783 |
| tungsten | 0.661655 | 2 | 20 | 0.00626191596 | 0.00013322 | 1.11965 | 1.19360 |
| tungsten | 1.25 | 4 | 20 | 0.00642907076 | 0.00012964 | 1.14496 | 1.25681 |
| tungsten | 0.4 | 1 | 20 | 0.00364553854 | 9.9527e-05 | 1.17760 | 1.22748 |
| tungsten | 0.55 | 1.5 | 20 | 0.00585962953 | 0.00012369 | 1.24366 | 1.31343 |
| tungsten | 0.8 | 3 | 20 | 0.00335047496 | 9.4778e-05 | 1.17011 | 1.25882 |
| tungsten | 1 | 3 | 20 | 0.00821632825 | 0.0001476 | 1.16009 | 1.25901 |

## Historical regression gates, separate from fresh MC

The four existing lead/concrete comparisons in tools/t_hpdose.mjs:162 use historical reference numbers and the existing strict criterion 1 < prediction/reference < 1.25. They were neither substituted for the fresh MC nor widened. They all pass for this source snapshot. These four gates do not validate the whole model.

| E MeV | Metal cm | Historical reference | Current | Ratio | Gate |
|---|---:|---:|---:|---:|---|
| 0.316 | 0.5 | 0.01158 | 0.012834928 | 1.10837 | pass |
| 0.468 | 2 | 0.00291 | 0.00350648608 | 1.20498 | pass |
| 0.661655 | 2 | 0.01694 | 0.0187115058 | 1.10458 | pass |
| 1.25 | 4 | 0.02542 | 0.0263089596 | 1.03497 | pass |

## Reproduction and checks

Run from repository root with Python and NumPy plus Node.js:

```text
python lab/validation/runs/2026-12-26/layers/prepare.py
python lab/validation/runs/2026-12-26/layers/run_mc.py
python lab/validation/runs/2026-12-26/layers/check_reference.py
node lab/validation/runs/2026-12-26/layers/compare.mjs
python lab/validation/runs/2026-12-26/layers/report.py
```

prepare.py and check_reference.py require the original local referee files; the preserved transport_inputs.json and transport.py suffice to rerun fresh MC without those HTML files. compare.mjs uses the live working tree and therefore intentionally changes results/hashes when application source changes.

Observed checks: 29/29 passed: four exact material-table extractions, one exact air-table extraction, sixteen exact seeded historical replays, and eight finite/statistical-output checks with analytic uncollided-primary lower bounds. These verify packaging and limited numerical behavior, not full transport physics. The current model was evaluated through its normal exported calculation entry point. artifact_hashes.json identifies this report and generated files.
