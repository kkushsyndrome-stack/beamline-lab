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
  inference from those numbers, not a label in the source; it should be checked on the page images when they are next
  opened.
- Pd-103: `G103P`, Table III, named in the code as the Theragenics model 200 (palladium on graphite pellets with a lead
  marker, titanium capsule).

### Finding (no run needed)
The comparison is not like-for-like (the D-10 pattern). A bare-nuclide source is compared with the consensus data of
two encapsulated seed designs whose emergent spectra differ from the bare lines:
- the 6711's silver rod adds Ag K x-rays below the I-125 lines, which softens the spectrum, so the seed's g(r) falls
  faster than a bare source's;
- the model 200's titanium wall filters the Pd K lines, and its lead marker adds Pb K x-rays well above them, which
  hardens the spectrum, so its g(r) falls more slowly than a bare source's.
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
(weak and directional: an average over 22 models, not the 6711). Pd-103 bare lines: 20.74 keV against the 20.55 keV
average over 17 models; no prediction was made.

## Status
D-19 stays open. Its cause is now most likely a comparison that is not like-for-like: a bare nuclide against two
encapsulated seed designs, with the signs as predicted above. That is not yet tested quantitatively. The decisive test
needs the emergent spectra of the 6711 and of the model 200 (new published data), or a seed model in the engine, which
its two-dimensional slice cannot represent. Until then, the D-16 option stays off and the fallback tables stay.
