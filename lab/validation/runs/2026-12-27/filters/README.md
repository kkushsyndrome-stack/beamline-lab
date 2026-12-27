# Eight x-ray elements: D-20 interpolation validation

The investigation used 25a2325 on 27 December 2026. Integration and review used fd76415. The X-ray sources were identical at those revisions. `xray_data.js` now supplies coherent and incoherent mass-scattering tables for Rh, Ag, Se, Br, I, Cs, Ba and F. `xray.js` reads them through the existing `tableMaterial` path. All original total and energy-absorption rows remain unchanged. Mo retains its original log-log interpolation. The engine, spline settings, stored curve fingerprints and tolerances are unchanged.

## Sources and reproducibility

The scattering data and reference calculation use the [NIST XCOM 3.1 official download](https://physics.nist.gov/PhysRefData/Xcom/Text/download.html), archive [XCOM.tar.gz](https://physics.nist.gov/PhysRefData/Xcom/XCOM.tar.gz), retrieved 27 December 2026 during the tin investigation. Original filenames and SHA-256 hashes are in `raw-hashes.json`. The nine third-party raw files are deliberately not stored here. Obtain the original archive, extract its `MDATX3.009`, `.034`, `.035`, `.042`, `.045`, `.047`, `.053`, `.055` and `.056` files to a local directory, then run from the repository root.

```powershell
node lab/validation/runs/2026-12-27/filters/generate-reference.mjs <raw-file-directory>
node lab/tools/t_xray.mjs
node lab/validation/runs/2026-12-27/filters/measure.mjs
node lab/validation/runs/2026-12-27/filters/negative-control.mjs
```

Normal tests only read the checked-in compact fixture and require neither internet nor original raw files. The generator rejects any original file whose hash differs. Regeneration reproduced `reference.json` byte-for-byte: SHA-256 `c9a10cf4d5b0827a5962345e1188e01bff512a6bba4c7c59515a33834205eaba`. The frozen original NIST total and mu_en rows and the 77-energy grid are in `anchors.json`; its source-file hash identifies the pre-change `xray_data.js`. The Windows working copy uses CRLF line endings. The SHA-256 of the same Git blob with LF line endings is `eb33900d740d7c91efa98d980e64138884f2791adad144a91dfaf67a71dd8803`. Regenerating these anchors requires separate source review. `reference.json` rows are energy in MeV, total attenuation in cm²/g, and modeled energy absorption in cm²/g.

The held grid is the union of 41 in-domain energies from `validation/runs/2026-12-23/mu_between/energies.txt` and 36 from that folder's pre-existing `xcom_blind.txt` energy grid. All 77 positions differ from published table knots. None enters the production interpolation construction. The edge grid has 14 positions per K-edge element: relative offsets ±1e-5 and ±1e-8, exact edge, and nine logarithmically spaced interior positions from K to the next substantial standard knot (30 keV for Mo). F has no edge in the 8–200 keV domain. These are deterministic comparison positions, with no assumption of statistical independence.

## Reference method and limits

`generate-reference.mjs` implements the [documented XCOM interpolation](https://physics.nist.gov/PhysRefData/Xcom/Text/chap3.html), independently of application engine routines: natural log-log splines for coherent/incoherent scattering and combined photoelectric absorption above K; separate log-linear lower-shell branches below K. It removes lower edge members for scattering, converts barns/atom with the file atomic masses and the supplied FORTRAN constant `AVOG=0.60221367`, and has no pair contribution below 200 keV. Canonical decimal energies are retained. Production scattering coefficients are rounded to eight significant figures, rather than storing binary-arithmetic tails.

This is a JavaScript evaluation of the original data, not a run of the original FORTRAN or an experimental validation. NIST warns that its downloadable package and online database can differ. The offline reference agrees with the eight adopted elements' original total anchors within 0.058638%. The [NIST mass-attenuation compilation](https://physics.nist.gov/PhysRefData/XrayMassCoef/chap2.html) and XCOM also use different photoelectric interpolants.

[XCOM does not supply mu_en](https://pml.nist.gov/PhysRefData/Xcom/Text/intro.html). The absorption reference here uses photoelectric plus incoherent times a numerically integrated Klein-Nishina mean energy-transfer share, multiplied by a published-knot ratio interpolated linearly in 1/E. Its components come from the raw XCOM spline calculation. Its ratio model is shared with the application, so this checks interpolation consistency, not independent physical energy-absorption accuracy. No universal numerical physical uncertainty is claimed.

## Observed checks

`t_xray.txt` records 254 passing assertions, including the unchanged 152 existing x-ray behavior checks. The new public-entry-point checks in `tools/xray_filter_checks.mjs` make:

- 616 held-position comparisons for total and another 616 for modeled energy absorption, each below the unchanged D-20 1% criterion for the eight adopted elements.
- 98 added edge-position comparisons for total and another 98 for modeled energy absorption, also below 1%, explicitly including both sides of each K edge.
- All 124 original total/mu_en anchor branches, with exact upper branches at 1e-12 relative and lower-limit probes at 1e-6 (the finite probe is E×(1−1e-8)); maximum lower-probe error in the isolated investigation was 2.82e-8 relative.
- Both domain clamps (below 8 and above 200 keV) for all nine elements, and 90,009 finite-positive/monotonicity points with mu_en ≤ total.
- 91 Mo legacy-path comparisons (77 held + 14 edge positions), with no new scattering data or spline flag for Mo.

Across the complete held union, the adopted elements' worst total difference is −0.613965% (Br, 24.49 keV), and worst modeled mu_en difference is −0.604060% at the same position. Per-element observed maxima, source hashes and actual application outputs are in `results.json`. The repeatable in-memory negative control restored the original d.comp-only material selection: 19 new assertions failed (`negative-control.json`). Production files were not mutated by that check.

## Caller changes

`measure.mjs` exercises `BL.xray` through the normal Node DOM harness. Its six mammography presets use their actual kVp, default 4.5 cm thickness and 50% glandularity. `caller-before.json` holds the measured pre-change output from the isolated investigation; `results.json` includes integrated values and percent differences. Mo/Mo and W/Al controls are exactly unchanged. The largest measured mammography HVL change is −0.084145% (Rh/Rh), kerma per mAs +0.150637% (W/Rh), and MGD +0.115684% (W/Rh). Among six fixed detector energies, the largest absolute efficiency changes are −0.000911823 for CR, −0.001955126 for CsI, and −0.002568492 for Se; the largest relative change is −3.031629% for Se at 122.5 keV. These are model-to-model effects, not measurements of clinical devices.

Affected paths in `xray.js`: elemental `mat`; CsI/BaFBr mass mixtures; Rh/Ag target self-absorption; filtering/beam construction; detector absorption, efficiency and image-noise chains; mammography spectra, HVL, kerma, DgN and MGD. Existing caller tests pass unchanged.

## Mo remains unresolved

The current Mo path is −15.371342% at 23.18 keV against this offline XCOM curve (modeled mu_en −18.897409%). Simply splitting the components does not fix that. Blindly enabling the tin spline worsens the total discrepancy to −27.754796%, because the upper-K and 20 keV knots are nearly coincident. In addition, the original offline file gives 79.546624 cm²/g at both 19.9995 and 20 keV against the stored compilation's 80.55 and 80.54, a 1.245656% upper-edge source mismatch. The published anchors remain intact.

Historical `validation/runs/2026-12-23/mu_between/mo_edge.txt` reports CXRO values closer to the program and 13–15% below XCOM at 22.1–24.5 keV after its coherent-scattering adjustment. That convention and output were not freshly re-certified: a new raw Mo download timed out. [CXRO's service](https://henke.lbl.gov/optical_constants/atten2.html) covers up to 30 keV; its absorption/scattering definitions must be matched before comparison ([LBNL Data Booklet, Section 1.7](https://xdb.lbl.gov/xdb.pdf)). The evidence establishes a disagreement, not that XCOM is physically wrong. [NIST's database comparison note](https://www.nist.gov/pml/note-nist-x-ray-attenuation-databases) cautions that disagreements near edges and experimental scatter can prevent choosing between theoretical methods. No Mo-specific experimental uncertainty interval was established. Fresh matched-source or measured attenuation is needed before changing Mo or closing the ninth table's discrepancy.

## Molybdenum

An experimental check supports keeping the existing molybdenum interpolation separate. We compared total attenuation against [de Jonge and colleagues, Physical Review A 71, 032702 (2005), Table I](https://doi.org/10.1103/PhysRevA.71.032702). For each measured energy we calculated 100 times the difference between model and measurement divided by the measured value. The table gives the signed value with the largest absolute discrepancy in each interval. The comparison uses measured totals, including scattering. The reference values and audit are separate from the component calculation used above.

| Energy interval | Measurements | Existing model | FFAST | Offline XCOM 3.1 calculation |
|---|---:|---:|---:|---:|
| 21 to below 30 keV | 38 | -3.385% | -2.751% | +16.172% |
| 30 to 41.563 keV | 23 | -0.197% | -0.948% | -2.518% |

The [NIST molybdenum compilation](https://physics.nist.gov/PhysRefData/XrayMassCoef/ElemTab/z42.html) includes an upper K-edge row at 19.9995 keV and a nearby 20 keV entry. Omitting the rounded 20 keV point from the raw XCOM spline as a diagnostic reduces the large excursion but gives a worst error of -4.141% in the first interval. We kept both published entries. The eight-element interpolation check does not establish 1% accuracy for molybdenum.
