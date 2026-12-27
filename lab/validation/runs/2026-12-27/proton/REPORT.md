# Proton range interpolation

Measured on 27 December 2026 against base revision `55852212fcfd32468cd5bc5a33af4db7de7c44d1`.

The inverse range interpolation now matches the forward interpolation in log energy. Range tables are unchanged. The previous inverse added 23.647 keV at 228.7 MeV even for a zero-length step. Repeated cell boundaries reduced mean energy loss and inflated the stopping distance.

The upper energy anchor is 329.99999999999994 MeV. The forward interpolation now handles that anchor, nominal 330 MeV and adjacent floating-point values without an array overrun. Nonpositive residual range returns zero energy. Below the 1 MeV transport cutoff, the existing linear terminal-range approximation is retained. Forward values below the cutoff still clamp to the first table entry.

## Numerical checks

[Dedicated checks](test_proton_range.txt) cover every material, every table anchor and four positions per interpolation interval. The relative roundtrip tolerance is 2 × 10⁻¹³. Observed maximum relative errors were 1.10 × 10⁻¹⁵ for energy and 1.70 × 10⁻¹⁵ for range. Checks include four floating-point neighbors on each side of the upper energy, exact range exhaustion and one-unit oversteps.

Partitions of 10, 100 and 1,000 residual-range steps conserve path length within 10⁻¹⁰ × max(1 cm, R) and finish within 10⁻⁸ MeV of the cutoff. Water, bone, lung, aluminium and lead were checked from 1.000001 MeV to the upper endpoint.

[The engine suite](test_engine.txt), [all 162 particle-module checks](test_particles.txt) and the dedicated proton checks passed. The [ordinary bench run](truth_proton.txt) gives R80 values of 4.07, 15.74 and 32.92 cm at 70, 150 and 230 MeV.

## Cell-size comparison

[The comparison script](compare.mjs) uses the usual bench loader and depth instruments. Water has density 1 g/cm³ and I = 75 eV. The domain is 40 × 25 cm, with a parallel 5 cm monoenergetic beam starting at 0.01 cm depth and a central 4 cm scoring band. Each result averages 50,000 histories at each of seeds 5, 17 and 29. Only the square cell size changes.

| Energy, MeV | Before, 0.25 cm cells | Before, 0.05 cm cells | After, 0.25 cm cells | After, 0.05 cm cells |
|---:|---:|---:|---:|---:|
| 70.2 | 4.12888 | 4.12256 | 4.12118 | 4.09950 |
| 150.2 | 15.85506 | 16.12845 | 15.77046 | 15.79773 |
| 228.7 | 32.87951 | 34.01598 | 32.61173 | 32.61044 |

All depths are R80 in centimetres. The large cell-size bias is removed. Remaining differences include binning and instrument smoothing. [Before](before.json), [after](after.json) and individual [coarse](comparison.json) and [fine](comparison-fine.json) runs preserve the numerical results.

[A deterministic check](inverse-check.mjs) isolates interpolation without scattering, straggling or nuclear interactions. At 228.7 MeV, maximum steps of 0.25, 0.05 and 0.01 cm previously gave paths of 32.89587, 34.02003 and 42.52999 cm. Corrected paths are 32.63480, 32.63457 and 32.63347 cm. Each is within the 0.00222509 cm terminal-cutoff residual of the unchanged 32.63536 cm CSDA range. [Before](inverse-before.json) and [after](inverse-check.json) retain full precision.

## Official PSTAR reference

The [official NIST text form](https://physics.nist.gov/PhysRefData/Star/Text/PSTAR-t.html) returned all six registry CSDA values directly through its POST endpoint. The [request record](fetch-provenance.json) includes the payload, retrieval time and response SHA256. [Selected data](references.json) and a [retrieval script](fetch_sources.py) make this reproducible. Full external HTML is excluded from the evidence committed here.

| Energy, MeV | NIST CSDA range, g/cm² | Engine range, g/cm² | Difference, % |
|---:|---:|---:|---:|
| 10 | 0.1230 | 0.12140511 | −1.29666 |
| 50 | 2.227 | 2.22259207 | −0.19793 |
| 100 | 7.718 | 7.71108768 | −0.08956 |
| 150 | 15.77 | 15.76817503 | −0.01157 |
| 200 | 25.96 | 25.95571121 | −0.01652 |
| 250 | 37.94 | 37.94170136 | +0.00448 |

All six pass the existing 1.5% implementation gate. The [official composition page](https://physics.nist.gov/cgi-bin/Star/compos.pl?matno=276) confirms density 1 g/cm³ and I = 75 eV. [NISTIR 5330](https://nvlpubs.nist.gov/nistpubs/Legacy/IR/nistir5330.pdf), Table 1 on printed page 17, also confirms four values. It uses PSTAR and adds provenance rather than independent physical evidence. The remaining PSTAR provenance component of D-07 is satisfied.

## Independent measured depths

[Yeap et al. (2024)](https://journals.sagepub.com/doi/10.1177/15330338241262610), Table 1, reports direct PTW water-tank measurements. Only the measured depth columns are used. The calibrated multilayer Faraday collector column depends on PSTAR and is excluded.

| Energy, MeV | Measured R80, cm | Corrected R80 with 0.25 cm cells | Difference, mm |
|---:|---:|---:|---:|
| 70.2 | 4.040 | 4.12118 | +0.812 |
| 150.2 | 15.943 | 15.77046 | −1.725 |
| 228.7 | 33.099 | 32.61173 | −4.873 |

The full ten-energy comparison and seed repeatability are in [after.json](after.json). These are independent physical depth measurements, but the paper does not provide an independently calibrated absolute incident energy, source phase space and water-tank uncertainty sufficient for a matched absolute test. No pass/fail gate or I-value validation is claimed. Its ±1 mm quality-assurance limit concerns constancy against a baseline. Correcting the numerical bias worsens apparent high-energy agreement. D-04 remains open for independent validation.

[NIST describes](https://physics.nist.gov/PhysRefData/Star/Text/programs.html) correction terms and empirical low-energy fits absent in the engine. Both share Bethe theory and I. NIST's stated stopping-power uncertainty is not substituted for a water-range uncertainty or an experimental acceptance tolerance.

## Reproduction

Run from the lab directory using Node 24.19.0 and Python with `requests`.

```text
node tools/t_proton_range.mjs
node test_engine.mjs
node tools/t_particles.mjs
node tools/truth.mjs proton
node validation/runs/2026-12-27/proton/compare.mjs
node validation/runs/2026-12-27/proton/compare.mjs --h=0.05
node validation/runs/2026-12-27/proton/inverse-check.mjs
python validation/runs/2026-12-27/proton/summarize.py
```

The forward CSDA reference table does not change. [The tutorial calibration](TUTORIAL.md) records the updated teaching answers and their initial page state.
