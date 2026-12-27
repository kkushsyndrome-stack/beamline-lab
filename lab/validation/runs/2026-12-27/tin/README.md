# Tin filter interpolation above the K edge

On 27 December 2026 the kilovoltage module switched the upper branch of its tin table to a natural cubic spline of the logarithm of the photoelectric remainder against the logarithm of energy. The comparison used revision 99c6631 as the starting point.

The [NIST table for tin](https://physics.nist.gov/PhysRefData/XrayMassCoef/ElemTab/z50.html) gives 16 rows between 10 and 500 keV. It gives two totals at 29.2001 keV, 7.760 and 43.60 cm2/g. No spline interval crosses that discontinuity. The last repeated energy starts the upper branch. Subtracting coherent and incoherent scattering from the total leaves the photoelectric component in this energy range. The two endpoint second derivatives on the log-log axes are zero. The scattering curves and lower branch retain their previous interpolation. This follows the [XCOM method for photoelectric absorption above K](https://physics.nist.gov/PhysRefData/Xcom/Text/chap3.html) with the lab's existing rounded inputs.

## Reproduce the checks

From the lab directory run these commands.

    node tools/t_mu_between.mjs
    node tools/t_kv.mjs
    node validation/runs/2026-12-26/deferred/kv_snapshot.mjs

The reference energies come from [the 23 December XCOM tables](../../2026-12-23/mu_between/xcom_between.txt), element 50. The 44 requested energies inside the tin range are separate from the table knots. At the edge, compare the two published limits directly. The printed XCOM edge energy rounds to 29.2 keV, so using that rounded value as the exact edge would select the wrong side.

| Check | Previous maximum absolute error | New maximum absolute error | Limit |
|---|---:|---:|---:|
| Attenuation at 44 energies against XCOM | 2.3312% | 0.1422% at 244.9 keV | 1% |
| Energy absorption at the same energies against the estimate | 2.3643% | 0.0934% at 346.4 keV | 1% |
| Both coefficients at all 16 published rows, relative error | 2.82e-9 | 2.82e-9 | 1e-7 |

XCOM supplies attenuation components. The energy absorption estimate uses numerical Klein-Nishina quadrature and the same NIST-based correction for fluorescence and losses used in the earlier D-20 checks. Its agreement measures consistency with that estimate. A further 10,001 points from the upper edge to 500 keV gave positive coefficients, energy absorption no greater than attenuation, and decreasing total attenuation.

The tin-filtered 250 kV lead-transmission curve appears in two views. The largest absolute change over its 41 points was 0.00004832 in transmission, and the largest relative change was 0.02851%. The plot digest changed from 41:143340f7 to 41:49586a11. The remaining stored curves were unchanged. The numerical checks and plot fingerprints serve separate purposes.
