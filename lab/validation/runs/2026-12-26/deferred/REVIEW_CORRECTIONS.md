# Mechanism review corrections

Follow-up to da7e4f0; scope is A1/A2 and accidental result dates only. No hpdose changes.

A2: the electron aperture integral now uses (SSD + depth)/100, the same magnification as the profile. A single axial function combines broad-field depth dose, the squared aperture ratio and inverse-square scaling. Both absolute dose and peak/PDD use it; peak caches include SSD. `dmax(field, SSD)` supports the actual SSD, defaulting to the existing 100 cm calibration. Scp and cut-out factors retain their standard 100 cm calibration definitions. PDD normalises at its own actual maximum, including an entrance-boundary maximum for very narrow fields.

The checks use 12 MeV, a 1 cm square, SSD 80/100/150 cm, depths 1/3/5 cm. Independent midpoint Gaussian quadrature (40,000 intervals, no shared erf code) checks the small/broad axis ratio to 0.1%. Normalised absolute dose and PDD agree within 1e-8 percentage points; each peak is stationary to relative slope 1e-4 per cm, or is the entrance maximum with nonpositive outward slope. These test functional consistency, not measured small-field accuracy.

A1: replace a single sharp effective range by a uniform mixture of effective ranges R from 2.5 to 3.5 cm, keeping the previous 3 cm mean. The response is the derived expectation E[min(z,R)]: z below 2.5 cm; z - (z-2.5)^2/2 between 2.5 and 3.5 cm; 3 cm above. Its derivative is 1, then 3.5-z, then 0, continuous at both boundaries. This is an idealised finite-range mixture, not a measured secondary-electron range distribution. Its spread was chosen as a simple finite interval around the existing scale, without fitting dose points. It removes the discontinuous slope while preserving the earlier/deeper response outside that interval. No stronger accuracy claim follows from smoothing it.

Public PDD checks for x6/tb6x/vhd6x, 1 cm squares, compare left/right differences at 2.5, 3 and 3.5 cm with h=1e-5 cm. All are below the fixed 0.001 percentage-point/cm difference criterion (largest about 0.00012). This exercises the former kink and both new boundaries.

Restored 18 existing benchmark result dates to b13c460 values (including electron cavity, proton and beam results). No result quantity, run or evidence was changed by this restoration.

Observed passes: 46 mechanism assertions; t_beams 454; t_set5 297; t_set7 nomc 307; t_tpsown 32; t_benchmarks; actual build. Logs with `_review` names are beside this note. The original report describes the preceding revision; this note supersedes its hard-cutoff description. No full suite or new Monte Carlo run was needed for these deterministic corrections. All previously stated scientific limits remain.
