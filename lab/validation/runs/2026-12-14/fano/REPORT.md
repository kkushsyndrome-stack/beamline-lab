# D-01: Fano 6 mm bias, step-size and boundary study (14 December 2026)

Runs: `node tools/fano_study.mjs <set> batches=8 n=500000 procs=2 sd0=25` (one Node process, two worker threads),
Node v24.19.0, seeds 25 to 32, 1 MeV, geometry as the suite's Fano test. Ratio = gas dose / mean of the two water
doses, mean of 8 batch ratios ± SE from their spread. 4M histories per variant unless marked (2M). "Chord/path" =
Σg / Σt over water steps: g is the straight distance an electron moves, t the path it is charged for. `src/engine.js`
was not edited; every variant's exact diff is in its run file. The unmodified engine and the copy with the tally line
give the same 8 batch ratios (gap.txt). Date stamps inside the run files are UTC.

| variant (6 mm unless stated) | ratio ± SE | water chord/path | wall s | hist/s/thread |
|---|---|---|---|---|
| base 2 mm | 0.9953 ± 0.0030 | 0.9801 | 98 | 20845 |
| base 4 mm | 0.9925 ± 0.0030 | 0.9801 | 100 | 20275 |
| base 6 mm | 0.9821 ± 0.0019 | 0.9801 | 117 | 17720 |
| base 8 mm | 0.9758 ± 0.0022 | 0.9801 | 118 | 17223 |
| noPLC (kq = 0) 2 / 4 / 6 / 8 mm | 1.0139 ± 0.0016 / 1.0062 ± 0.0025 / 1.0003 ± 0.0024 / 0.9989 ± 0.0027 | 1.0000 | 108 / 76 / 101 / 83 | 19688 / 26770 / 20657 / 24304 |
| F_ELOSS 0.04 | 0.9878 ± 0.0012 | 0.9812 | 133 | 16017 |
| F_ELOSS 0.02 (2M) | 0.9893 ± 0.0052 | 0.9893 | 70 | 14792 |
| TH_MAX 0.15 (2M) | 0.9972 ± 0.0052 | 0.9954 | 176 | 5857 |
| max step 0.0125 cm | 0.9821 ± 0.0026 | 0.9839 | 156 | 13688 |
| max step 0.00625 cm (2M) | 0.9845 ± 0.0025 | 0.9884 | 77 | 13343 |
| cells 0.125 mm (2M) / 0.5 mm / 1 mm | 0.9792 ± 0.0029 / 0.9815 ± 0.0034 / 0.9859 ± 0.0030 | 0.9828 / 0.9790 / 0.9784 | 73 / 91 / 66 | 14318 / 22988 / 31270 |
| PK kicks 6 mm / 2 mm | 1.0024 ± 0.0030 / 1.0144 ± 0.0030 | 1.0000 | 99 / 92 | 20897 / 22853 |
| noPLC, no range rejection, 2 mm | 1.0122 ± 0.0031 | 1.0000 | 88 | 22894 |
| noPLC, cells 0.125 mm, 2 mm (2M) | 1.0151 ± 0.0048 | 1.0000 | 48 | 21383 |

The throughput column varies with machine load (another study ran at the same time); compare it only roughly.

## Cause

**Established: the path-length correction (PLC) causes the 6 mm deficit.**
- A water step is charged for its path t but moves only the chord g = t(1 − kq t/2) (engine.js, the electron step in
  `chargedHistory`). Electrons therefore cross out of the water about 2 % less often per unit path than they should:
  water chord/path is 0.9801.
- The correction itself does scale with density: kq = (13.6/bp)² c0² / x0cm (engine.js, `chargedHistory`) and the
  radiation length x0cm goes as 1/ρ, so kq·t is a mass-thickness quantity. What does not scale is the step. Cell
  edges cut gas steps at a fixed length in cm, so gas steps are tiny in mass thickness, and the chord/path ratio
  depends on the step size. Water steps (limited by TH_MAX) have chord/path 0.9801; gas steps, almost every one cut at
  a cell edge, have g ≈ t, 0.9997 (gap.txt). The two media therefore see different corrections, which breaks Fano's
  condition.
- This is also why the kick scheme works: Poisson kick points are memoryless, so a step cut at a cell edge does no
  harm and there is no step-size dependence to correct.
- Switching it off moves the ratio by −0.0186 ± 0.0034, −0.0137 ± 0.0039, −0.0182 ± 0.0031 and −0.0231 ± 0.0035 at
  2, 4, 6 and 8 mm (summary.txt), each consistent with the 0.0199 chord shortfall.
- noPLC at 6 mm gives 1.0003 ± 0.0024, and so do scattering kicks (PK, 1.0024 ± 0.0030).
- Most water steps are limited by TH_MAX, where kq·t ≈ TH_MAX²·c0² whatever the energy. So the shortfall is set by
  TH_MAX, not by the step length or the cells. TH_MAX 0.15 cuts it to 0.0046 (ratio 0.9972 ± 0.0052); a step cap,
  F_ELOSS 0.02 and cell size move it far less.
- Not the cause: multiple scattering as such, range rejection and the 30 keV delta split (the earlier study's
  `tools/en_results.jsonl`: noScat-nodelta 0.98077 ± 0.00198 against noScat 0.98035 ± 0.00119; noRR 0.984).

**Found but not explained: a second, thin-gap excess.**
- With the PLC off the gas reads high: +0.0139 ± 0.0016 at 2 mm, +0.0062 ± 0.0025 at 4 mm, about 0 at 6 and 8 mm.
- It is unchanged with PK kicks, without range rejection, and with 0.125 mm cells.
- The suite's 2 mm "pass" is these two errors cancelling (−0.0186 and +0.0139). That is why only the large cavity
  showed a bias.

One outlying point: F_ELOSS 0.04 sits 0.0057 above the baseline (0.9878 against 0.9821) with almost no change in
chord/path. Its SE (0.0012, from 8 batches, 7 degrees of freedom) is about half its siblings'. With a pooled SE of
about 0.0025 for it and the baseline's 0.0019, the combined SE is sqrt(0.0025² + 0.0019²) = 0.0031 and the gap is
about 1.8 SE, against 2.6 SE (combined SE 0.0022) with its own small SE. A two-sided p of 0.009 at 2.6 SE, over about
20 variants, gives 1 − 0.991^20 = 0.17: one such result is not unusual by chance. All variants share seeds 25 to 32,
so their errors are correlated and the quadrature-combined SEs are conservative. It is not treated as a step-size
effect.

## Proposed engine change (not applied; an engine change needs the owner's approval)

Replace the end-of-step Gaussian deflection and the PLC in `chargedHistory` with scattering as kicks at
Poisson-distributed points along the path: the mean spacing is the physics step and each kick carries that spacing's
Highland width. A step cut at a cell edge gets no kick, and there is no chord correction. The exact diff is the `pk`
variant in fix.txt.

Risks to check before adopting the kicks:
- Exponential step lengths (tl = −ln(rand)/stK) put about 5 % of steps beyond 3 mean spacings (exp(−3) = 0.050),
  which breaks the 8 % energy-loss cap (F_ELOSS).
- In a thin layer there is an unscattered spike of weight exp(−t/λ), where λ is the mean kick spacing.
- Compounded Highland kicks do not reproduce Highland's whole-path width.

Checks to rerun first: electron R50, BM-MAG-001 (its field branch resets `kind`), the electron depth doses, and a
high-Z backscatter check.

Cost: none measurable here (20897 and 22853 hist/s/thread against 17223 to 20845 for the baseline). The alternative,
TH_MAX 0.15, only shrinks the bias and is about 3.5 times slower.

The kicks do not make the 2 mm case agree: it would read +1.4 % (1.0144 ± 0.0030), inside the coded gate
(max(0.025, 3 SE)) but outside the registry's 1 % rule.

## Still needed

1. Find the thin-gap excess: tally the noPLC gas dose by distance from the wall and by direction; test the long
   along-z gas steps, which no cell edge cuts; test the 30 keV electron cut-off and delta split at 2 mm, and the
   width of the water scoring region.
2. Before adopting the kicks, rerun the suite's electron R50 checks and the other electron benchmarks.
3. Repeat the study at 0.3 and 3 MeV.
4. Left out for time: TH_MAX 0.075 (about 15 times the steps) and steps that run on through same-material cell
   edges, which needs the step loop restructured (the cell-size runs stand in for that in part).
