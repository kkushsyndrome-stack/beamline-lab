# D-01: scattering-kick scheme tried, not adopted (15 December 2026)

## Decision
The scattering-kick scheme was not adopted. It was a study variant `pk` plus a cap that stops a sampled step at F_ELOSS * E / S with no kick. `src/engine.js` was reverted to HEAD 2cbda49.

## What the kicks fixed
The Fano test (gas cavity between water walls) lost its bias. Ratios with kicks, 4 million histories per gap (8 batches of 500000; `fano_gaps.txt`):

| gap | ratio |
|---|---|
| 2 mm | 1.0057 +- 0.0026 |
| 4 mm | 0.9968 +- 0.0013 |
| 6 mm | 1.0017 +- 0.0025 |
| 8 mm | 0.9991 +- 0.0017 |

## What the kicks broke
| check | gate | before | with kicks | result |
|---|---|---|---|---|
| electron R50, 5 MeV (against EGS4, Rogers and Bielajew 1986) | 2 % | +1.8 % | +2.9 % | fail |
| electron R50, 10 MeV | 2 % | +1.2 % | +2.1 % | fail |
| electron R50, 15 MeV | 2 % | +0.6 % | +1.4 % | pass |
| electron R50, 20 MeV | 2 % | +0.8 % | +0.9 % | pass |
| level "spread", outer/middle at least 60 % | 60 % | 81.4 / 81.0 % | 47.9 / 46.7 % | fail |
| level "target", electrons at most 0.3 % | 0.3 % | 0.14 % | 0.39 % | fail |

Passing with kicks: the Fano tests, `test_engine`, `t_mrl`, `t_w1_engine`, `t_particles` (run files in this folder).

Backscatter per incident electron (no gate; `before_backscatter.txt`, `backscatter.txt`):

| material | before | with kicks |
|---|---|---|
| graphite | 0.0097 | 0.0178 |
| aluminium | 0.0596 | 0.0744 |
| copper | 0.1799 | 0.1903 |
| lead | 0.3709 | 0.3797 |

## Likely cause of the failures
The unscattered fraction: about 6 % of electrons get no kick in a 0.5 cm aluminium foil. This is an estimate and was not tested.

## Open
- A fix that keeps thin-layer scattering, for example a kick spacing that is a fraction of the physics step.
- The thin-gap excess (2 mm ratio 1.0057 +- 0.0026 with kicks).

## Files in this folder
`fano_gaps.mjs`, `fano_gaps.txt`, `backscatter.mjs`, `backscatter.txt`, `before_backscatter.txt`, `test_engine.txt`, `test_lab.txt`, `test_levels.txt`, `t_mrl.txt`, `t_particles.txt`, `t_w1_engine.txt`.
