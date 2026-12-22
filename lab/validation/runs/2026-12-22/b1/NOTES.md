# B1: a particle on a cell edge in a magnetic field (22 December 2026)

Two changes to the field-step chord search in `lab/src/engine.js`, in both the electron/positron history and the proton
history. All numbers below were measured for this note, with node v24.19.0, on three engines: the release (`ee1bd53`, 3.0.2,
"before"), the on-edge branch alone (commit 1, "branch") and the branch plus the grazing third pass (commit 2, "branch + pass").

## What changed

1. **On-edge branch.** A particle that sits on the edge its chord leaves by used to get L = 0 in pass 0. Pass 1 then took the
   tangent, which is parallel to that edge, so the full step went straight while the direction still turned. Now such a particle
   crosses at once if its tangent is parallel to the edge or points out of the cell. If the tangent points into the cell, the arc
   stays inside for s = 2 th / |kappa| and returns to the same edge; that stretch is taken as one chord along the edge and the
   particle then crosses. A counter (`zc`) ends any run of zero-length steps after two.
2. **Grazing third pass.** If pass 1 leaves L > 0 and the edge found is more than 1.5 L away, L is replaced by the geometric mean of
   L and the nearer of the edge and the field step, and the search runs once more. This stops the two passes swinging at grazing
   incidence.

## Test `lab/tools/t_chord_edge.mjs`

Run on the release engine (`ENGINE=<path to the release engine.js>`):

```
FAIL on a cell edge: the first chord at -0.5 T mirrors +0.5 T  dx 0.185239371 / 0.185387662  dy 0.00741352916 / 0.00000000
FAIL grazing entry at 0.01 rad leaves at minus 0.01 rad (within 1e-4)  exit angle -0.080873 rad
ok   no loop: fewer than 2000 chords and nothing booked as lost  chords 1175 / 1175 / 168, lost 0.00 MeV
FAIL grazing exit at d = 1e-4 cm lands within 0.002 rad of the exact angle  exit -0.064856 rad, exact -0.0092901 rad
```

With the branch only (checks 1 to 3 pass; check 4 fails with exit -0.064856 rad, unchanged). With the branch and the pass:

```
ok   on a cell edge: the first chord at -0.5 T mirrors +0.5 T  dx 0.185239371 / 0.185239371  dy 0.00741352916 / -0.00741352916
ok   grazing entry at 0.01 rad leaves at minus 0.01 rad (within 1e-4)  exit angle -0.010000 rad
ok   no loop: fewer than 2000 chords and nothing booked as lost  chords 1180 / 1181 / 159, lost 0.00 MeV
ok   grazing exit at d = 1e-4 cm lands within 0.002 rad of the exact angle  exit -0.010327 rad, exact -0.0092901 rad
```

All four cases are single histories in vacuum (160 x 100 cells of 0.25 cm, 3 MeV electron), seed 9, command
`cd lab && node tools/t_chord_edge.mjs`.

## Orbits and sag (uniform field, vacuum)

The `test_engine.mjs` set-up: 160 x 120 cells of 0.25 cm, one history from (20, 15), 6 MeV electron and positron at 1.5 T,
150 MeV proton at 3 T. Seeds 6 and 7 gave identical numbers (no random draw is used in vacuum). Lengths in cm.

| quantity | before | branch | branch + pass | reference |
|---|---|---|---|---|
| e- diameter x | 2.886171 | 2.886171 | 2.886197 | 2r = 2.886849 |
| e- diameter y | 2.892079 | 2.892079 | 2.887514 | 2r = 2.886849 |
| e+ diameter x | 2.886142 | 2.886171 | 2.886197 | 2r = 2.886849 |
| e+ diameter y | 2.887472 | 2.892079 | 2.887514 | 2r = 2.886849 |
| proton sag over 20 cm | 3.353576 | 3.354068 | 3.354068 | 3.354249 (analytic) |
| 90 degree bend, fraction (seed 7, 2000 histories) | 1.00000000 | 1.00000000 | 1.00000000 | 1 |

The positron now equals the electron exactly, as symmetry requires. The y diameter of the electron is a 0.2 % drift over 9.5
turns before; the pass brings it to +0.02 % of 2r.

## BM-MAG-001

Command `cd lab && node test_engine.mjs`, seed 6, one history; run file `validation/runs/2026-12-22/b1/test_engine.txt`. The
whole `test_engine.mjs` output was compared line by line with the release engine's output, rates removed: the only line that
differs is the BM-MAG-001 line, y 2.892 before and 2.888 after (x 2.886 in both, expected 2.887). The registry records the new y
value, the new run file, the evidence line, the date and the summary; no reference, tolerance or cutoff is changed. Every other
benchmark in the registry reads field-free runs, and `node tools/t_benchmarks.mjs` passes.

## How often the on-edge branch is entered

A scratch copy of each engine counted entries to the branch; the engines were otherwise unchanged. "Into the cell" is the case that
the release got wrong (a tangent pointing into the cell, no parallel case occurred); "plain crossing" is a tangent pointing out of
the cell, where the release and the new engine agree. Charged chords are all charged-particle steps traced.

| scene (seed, histories) | charged chords | into the cell (branch) | histories with one | plain crossings (branch) |
|---|---|---|---|---|
| Orbits: iso 3 MeV e- from the corner (20, 12.5), vacuum, 0.5 T (seed 1, 2000) | 2082775 | 331 | 110 (5.50 %) | 2061 |
| ERE, 1.5 T: 2 MeV photons, point source SSD 100, width 6, water with a 5 cm air gap (seed 2, 20000) | 1379891 | 38 | 37 (0.185 %) | 355 |
| ERE, 0.35 T, same scene (seed 2, 20000) | 1347393 | 17 | 16 (0.080 %) | 377 |

With the third pass added: Orbits 444 into the cell in 120 histories (6.00 %); ERE 1.5 T 42 in 42 (0.210 %); ERE 0.35 T 15 in 14
(0.070 %). The counts differ from the adjudication's (134, 43 and 12 events) because the definition differs (that note counted
steps of non-zero length that missed the arc); the ERE counts are close and the Orbits count is higher.

## Field-free tallies

Hashes (SHA-256, first 16 hex digits) of the energy-deposition and current arrays are the same on all three engines:

- water with a 5 cm air gap, 160 x 100 cells, three sources (2 MeV photons, 6 MeV electrons, 3 MeV positrons from the corner),
  seed 5, 20000 histories each: `edep 115b7bb76ce313a5`, `cur 5a312281df4bd8df`, lost 0;
- water, 10 MeV electrons and 100 MeV protons, seed 8, 3000 histories each: `edep b7f2ef7af6c3bebb`, lost 0.

Chords in a field region in matter now differ slightly, so tallies of field scenes are not expected to match the release bit for bit.
