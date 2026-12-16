# D-19: is the I-125 / Pd-103 comparison like-for-like? (16 Dec 2026)

## Pre-registration (written before the check below was run)

### What the program computes (read from `src/mods/brachy.js`)
- `mcRadial` / `lineJob`: an isotropic source at the centre of a water slice (the engine's two-dimensional world, inverted
  from a line source to a point source by `invertLine`). No capsule, carrier, marker or self-absorption.
- Spectrum: `LINES.i125` and `LINES.pd103`, the radionuclide photon lines of TG-43U1 Table XIII. These are the bare
  nuclide lines. For I-125 they are the Te K x-rays at 27.2 to 31.7 keV and the 35.5 keV gamma. They include no
  fluorescence from seed materials.

### What the D-19 gate compares against
- I-125: `G125P`, "the point-source column g_P of the same seed", Table II of TG-43U1 (Rivard et al. 2004), for "one
  I-125 seed design". The code never names the model. Its data are Λ = 0.965 cGy h⁻¹ U⁻¹ (Table I), active length
  L = 3.0 mm, and F(1 cm, 0°) = 0.370. Those identify TG-43U1's model 6711 (silver-rod seed). This identification is an
  inference, not a label in the source. It rests on Λ = 0.965, which, as recalled without the document, is unique among
  TG-43U1's I-125 seeds. The g_L/g_P pair confirms only L = 3 mm, not the model. it should be checked on the page images when they are next
  opened.
- Pd-103: `G103P`, Table III, named in the code as the Theragenics model 200 (palladium on graphite pellets with a lead
  marker, titanium capsule).

### Finding (no run needed)
The comparison is not like-for-like (the D-10 pattern). A bare-nuclide source is compared with the consensus data of
two encapsulated seed designs whose emergent spectra differ from the bare lines:
- the 6711's silver rod adds Ag K x-rays below the I-125 lines, which softens the spectrum, so the seed's g(r) falls
  faster than a bare source's;
- the model 200's titanium wall filters the Pd K lines, and so does self-absorption in its Pd and Pb above the Pb L edges.
  That removes the 20 keV Kα more than the 22.7 keV Kβ, which hardens the spectrum, so its g(r) falls more slowly than a
  bare source's. (Corrected after review: the first version also named Pb K x-rays. The Pb K edge is at 88 keV, so the
  Pd K lines cannot excite them; only the lines at 295 to 497 keV, about 3e-4 per decay, can.)
- Predicted signs for a bare source against these seeds: I-125 reads high, increasingly with distance; Pd-103 reads low
  at large distance. With the D-16 option on, the program shows both (I-125 10 cm 1.087; Pd-103 10 cm 0.753).

### Like-for-like reference: none available without new data
TG-43U1 gives consensus data only per seed model; there is no consensus g(r) for a bare nuclide. A like-for-like test
needs the emergent spectrum of each seed: the 6711 with its Ag K x-rays, and the model 200 with its Ti filtration and
Pb K x-rays. Neither is held by the program; the program holds only the mean emergent energies averaged over seed
models (Safigholi 2020). That would be a new published dataset, so by the data-terms rule this is stopped and referred
back before any such data is added. No reference was chosen, and the D-19 gate was not rerun.

### The one check possible with data already held (weak, directional)
- Prediction, fixed now: the number-weighted mean energy of the bare I-125 lines (Table XIII) is above 27.68 keV, the
  mean emergent energy averaged over 22 I-125 seed models (Safigholi 2020, already cited). That is consistent with
  real seeds being softer than the bare nuclide.
- No prediction is made for Pd-103: the average over 17 models mixes designs that soften and designs that harden.
- What a pass shows: only that the average seed is softer than the bare lines. It does not quantify the 6711, and it
  can neither pass nor fail the D-19 gate.

## Result
`mean_energy.txt`: bare I-125 lines, number-weighted mean 28.37 keV, above the 27.68 keV seed average, as predicted
This carries almost no information: both numbers were already in the code. Safigholi's mean is averaged over 22 models,
  with and without silver, and whether it is weighted by number or by energy was not recorded here. It is not the 6711. Pd-103 bare lines: 20.74 keV against the 20.55 keV
average over 17 models; no prediction was made.

## Status (reworded after review)
D-19 stays open. A comparison that is not like-for-like is a plausible contributor to the I-125 excess: a bare nuclide against two
encapsulated seed designs, with the signs as predicted above. That is not yet tested quantitatively. The decisive test
needs the emergent spectra of the 6711 and of the model 200 (new published data), or a seed model in the engine, which
its two-dimensional slice cannot represent. Until then, the D-16 option stays off and the fallback tables stay.

It does not account for the Pd-103 tail. Pd-103 reads 1.008, 1.014, 0.998 from 2 to 5 cm and then 0.753 at 10 cm, but a
spectral difference gives a smooth drift, and one big enough for -25 % at 10 cm would give about -12 % at 5 cm. Note too
that the 3 cm gate miss is marginal: I-125 reads 1.052 ± 0.003 against 1.050, under one standard error.

## Independent review of this diagnostic (16 Dec 2026, read-only)
Mandatory findings, all taken:
1. Wrong Pb K x-ray mechanism. Corrected above.
2. The shape does not fit a spectral cause for Pd-103. Added above; closure test pre-registered below.
3. Phantom-size confound not mentioned: the engine world is a 40 x 40 cm water prism, uniform along z, while the
   consensus uses a 15 cm radius sphere. Pre-registered below.
4. Conclusions overconfident. Reworded.
Minor findings, all taken: the basis of the 6711 identification (5); the weak check (6); the Pd-103 high-energy lines
are an uncontrolled factor (7, pre-registered below); the gate miss is marginal (8).

## Pre-registration 2: three checks with the engine (no new data), D-16 option on, 12 million histories each
Written before running. These are diagnostics; the D-19 gate itself is not rerun here.
- **P. Phantom size.** Water only inside a 15 cm radius disc around the source, air outside. In the engine's slice this
  is a 15 cm radius cylinder, infinite along z, not the consensus's sphere. Prediction: g(10 cm) falls for both sources,
  for I-125 by about 2 to 6 %. For Pd-103 the deficit deepens.
- **H. Pd-103 without its lines above 30 keV** (39.75, 294.98, 357.5, 497.1 keV). Prediction: Pd-103 g(10 cm) falls by
  about 5 to 10 %, with little change at 5 cm.
- **C. Inversion closure.** The consensus g_P, as point-source dose D(r) = g_P(r)/r^2, is pushed forward to the job's
  line-source bins with `abelRow` / `lineForward`. The measured relative noise per bin is added, the result inverted as
  `gFromChunks` does, and g read at the G_RADII. No direction is predicted. If the inversion is unbiased, the result
  reproduces the consensus within 2 s.e. out to 10 cm for both sources; a departure at 10 cm alone would point to a
  tail artefact of the inversion.

## Results of pre-registration 2
Script `checks.mjs`, output `checks.txt` (boundIncoh on, 12e6 histories for P and H, 8 chunks, default nx 200, h 0.2 cm, dmax 18). Entries are g / consensus (TG-43U1 point-source column), with the standard error / consensus in brackets. Baseline is `d16/gen_on.json`.

Sanity check of the script's copy of lineJob/mcRadial with no air change (3e6 histories, against `gen_on.json`): the largest difference over all radii was 2.3 combined s.e. for I-125 (at 0.75 cm; next 1.7 at 5 cm) and 1.7 for Pd-103. All other radii were within 1.1 s.e. Not every radius is within 2 s.e. (one is at 2.3).

| Source and run | 2 cm | 3 cm | 5 cm | 10 cm |
|---|---|---|---|---|
| I-125 baseline | 1.025 (0.002) | 1.052 (0.003) | 1.063 (0.003) | 1.087 (0.004) |
| I-125 P (air beyond 15 cm) | 1.024 (0.004) | 1.050 (0.003) | 1.062 (0.005) | 1.075 (0.005) |
| Pd-103 baseline | 1.008 (0.003) | 1.014 (0.003) | 0.998 (0.006) | 0.753 (0.016) |
| Pd-103 P (air beyond 15 cm) | 1.007 (0.003) | 1.010 (0.003) | 0.996 (0.005) | 0.760 (0.006) |
| Pd-103 H (lines at or below 30 keV only) | 1.005 (0.001) | 1.007 (0.003) | 0.980 (0.002) | 0.614 (0.005) |

**P.** I-125 g(10 cm) fell by 1.1 % (1.087 to 1.075), not by about 2 to 6 %. Pd-103 g(10 cm) did not fall (0.753 to 0.760, within the baseline s.e. of 0.016), so the deficit did not deepen. Prediction: "g(10 cm) falls for both sources, for I-125 by about 2 to 6 %. For Pd-103 the deficit deepens." It did not hold.

**H.** Pd-103 g(10 cm) fell by 18 % (0.753 to 0.614), not by about 5 to 10 %; g(5 cm) changed by 1.8 % (0.998 to 0.980). Prediction: "Pd-103 g(10 cm) falls by about 5 to 10 %, with little change at 5 cm." The size of the fall at 10 cm did not hold; the 5 cm part held.

**C.** Inversion closure (no Monte Carlo; forward push of consensus g_P/r^2 to the default line-source bins, inverted as gFromChunks does, g = y r^2 / y(1)). Noise per bin: the relative chunk spread of the 3e6 sanity run (8 chunks) scaled by sqrt(3/12) to 12e6, 20 seeds. Recovered / consensus:

| Source | 2 cm | 3 cm | 5 cm | 10 cm |
|---|---|---|---|---|
| I-125 noise-free | 1.005 | 1.005 | 1.017 | 1.028 |
| I-125 mean ± sd, 20 seeds | 1.005 ± 0.002 | 1.005 ± 0.002 | 1.017 ± 0.001 | 1.028 ± 0.002 |
| Pd-103 noise-free | 1.013 | 1.012 | 1.038 | 0.794 |
| Pd-103 mean ± sd, 20 seeds | 1.014 ± 0.002 | 1.012 ± 0.002 | 1.037 ± 0.002 | 0.791 ± 0.017 |

Prediction: "If the inversion is unbiased, the result reproduces the consensus within 2 s.e. out to 10 cm for both sources; a departure at 10 cm alone would point to a tail artefact of the inversion." The inversion did not reproduce the consensus within 2 s.e. (the noise-free departure is 2.8 % for I-125 and 20.6 % for Pd-103 at 10 cm, many times the seed spread), and for Pd-103 the departure is also present at 4 and 5 cm (1.021, 1.038), so it is not at 10 cm alone.

## What the three checks show (coordinator's reading, after the results above)
- The inversion is not neutral. Fed the exact consensus with no noise, it returns Pd-103 at 0.794 of the consensus at
  10 cm and 1.038 at 5 cm, and I-125 at 1.005 at 2 to 3 cm and 1.028 at 10 cm. So most of the Pd-103 deficit at 10 cm
  (measured 0.753) is an artefact of the line-source inversion on a steeply falling function, not physics. That is a
  likely cause of the Pd-103 tail, and it should be fixed in `invertLine` / `gFromChunks` (the smoothing or the node
  range) before any Pd-103 table is judged.
- For I-125 the inversion accounts for about +0.5 % at 2 to 3 cm and +3 % at 10 cm. Phantom size accounts for about
  +1 % at 10 cm and nothing at 3 cm. The I-125 excess at 3 cm (+5.2 %) remains. The not-like-for-like source (bare lines
  against the 6711 with Ag K x-rays) is still a plausible contributor, untested without the seed's emergent spectrum.
- Pd-103's lines above 30 keV carry 18 % of g at 10 cm; they are in the TG-43U1 nuclide table and stay.
- D-19 stays open. Next steps: fix the inversion bias (no new data needed), then rerun the D-19 gate with the D-16 option
  on; for I-125, the 6711's emergent spectrum would be new data (ask first).

## Pre-registration 3: fixing the line-to-point inversion (written before any fix is tried)
- Acceptance limit for a fix (numerical method only; no physics or data change): the noise-free closure test of
  `checks.mjs` (consensus g_P pushed forward to the line-source bins, inverted as `gFromChunks` does) must return the
  consensus within 0.5 % at every gate distance, 2, 3 and 10 cm, for both I-125 and Pd-103. The test is run exactly as
  in pre-registration 2, except for the fix. A fix that does not meet this is not accepted.
- Then the D-19 gate is rerun exactly as pre-registered in `../d16/NOTES.md` (1a and 1b, limits unchanged), with the D-16
  option on, 12 million histories each, through `../d16/brachy_gen_on.mjs` and `../d16/compare.mjs`.
- Adoption only if the closure limit and every gate pass; otherwise the option stays off and the results are recorded.

## Correction to "What the three checks show" (the inversion does NOT explain the Pd-103 tail)
The closure test of pre-registration 2 (`checks.mjs`, test C) inverted y = g_P/r^2. The module inverts y = g: in
`gFromChunks` the point dose is y/r^2 and g = y/y(1). In the module's own convention the old inversion reads Pd-103 at
10 cm high (1.051), not low (`closure_after.txt`, supplementary section). So the reading above, that most of the Pd-103
deficit at 10 cm is an inversion artefact, was wrong and is withdrawn. The register entries carrying it are corrected.

## Results of pre-registration 3
A numerical fix of `invertLine` (`inversion_fix.patch`): nodes that include every G_RADII value and are never finer than the
bins, solving for y over a scale taken from the data, smoothing in ln r weighted by the data, lam 1e-2. Causes found:
- linear interpolation between log-spaced nodes;
- nodes finer than the bins near 1 cm, so the normalisation y(1) was set by the smoothing;
- smoothing on raw y, which spans decades.
- **Closure as pre-registered** (checks.mjs convention): within 0.28 % at 2, 3 and 10 cm for both nuclides, so the limit
  is met. In the module's convention the fix also closes (supplementary section of `closure_after.txt`). But the
  pre-registered test used the wrong convention, so meeting it shows less than intended.
- **Cost:** noisier at low statistics. `t_brachy` goes to 105 of 106: the fresh 1.2-million-history Ir-192 check fails at
  5.30 % against 5 % (old 3.79 %).
- **D-19 gate with the fix and the D-16 option on** (12 million histories each; `gen_on_invfix.json`, `compare_invfix.txt`):

| source | 2 cm | 3 cm | 5 cm | 10 cm |
|---|---|---|---|---|
| I-125 | 1.023 | 1.046 | 1.055 | 1.067 |
| Pd-103 | 0.998 | 1.001 | 0.984 | 0.721 (s.e. 0.016) |

  1a passes (I-125 within 5 % at 2 and 3 cm). 1b fails: |0.721 - 1| = 0.279 against 0.151 for Pd-103.
- **Decision:** not adopted. The option stays off. The inversion fix is not applied to `brachy.js`: it would fail a
  `t_brachy` check, and it does not change the D-19 verdict. It is kept as `inversion_fix.patch` with this evidence.
  Neither the brachy page nor its stored tables were changed.
- **What remains:**
  - Pd-103 reads about 0.70 of the consensus at 10 cm with a near-unbiased inversion. That is real in the engine and
    unexplained.
  - The high-energy lines carry 18 % of g there (check H).
  - The model 200's filtration would raise g far out, not lower it, so the not-like-for-like source does not explain it
    either.
  - I-125 now passes 1a with the option on.
