# B1: a particle on a cell edge in a magnetic field (22 December 2026)

Two changes to the field-step chord search in `lab/src/engine.js`, in both the electron/positron history and the proton
history. All numbers below were measured for this note, with node v24.19.0, on three engines: the release (`ee1bd53`, 3.0.2,
"before"), the on-edge branch alone (commit 1, "branch") and the branch plus the grazing third pass (commit 2, "branch + pass").

## What changed

1. **On-edge branch.** A particle that sits on the edge its chord leaves by used to get L = 0 in pass 0. Pass 1 then took the
   tangent, which is parallel to that edge, so the full step went straight while the direction still turned. Now such a particle
   crosses at once if its tangent is parallel to the edge or points out of the cell. If the tangent points into the cell, the arc
   stays inside for s = 2 th / |kappa| and returns to the same edge; that stretch is taken as one chord along the edge and the
   particle then crosses. A counter (`zc`) ends any run of zero-length steps after two. A second counter (`bn`) counts the steps in a row that took the branch
   and is reset by any ordinary step; after 16 the step takes the old path. Without it, fields that push towards each other along an
   interface (a snake orbit of many tiny arcs) made the branch repeat with steps of positive length: 3 MeV electrons from (20, 12.5) at
   angles of 1e-12 to 1e-7 rad took 400000 steps and were booked as lost. With it: 200, 200 and 202 chords, nothing lost (release: 184);
   the mirror case (uniform -0.5 T, `mirrorY`, start y = 0, angle 1e-9) takes 200 chords (release 184).
2. **Grazing third pass.** If pass 1 leaves L > 0 and the edge found is more than 1.5 L away, L is replaced by the geometric mean of
   L and the nearer of the edge and the field step, and the search runs once more. This reduces the errors at grazing incidence and
   leaves residuals (next section); it does not remove them.

## Residuals after both changes

Measured with `measure_residuals.mjs` (below), release against branch + pass; seeds in the script.

| quantity | before | after |
|---|---|---|
| steps more than 1e-3 cm off the exact helix, 1000 vacuum histories of a 3 MeV electron at 0.5 T (seed 4, about 1.15 million steps) | 168 | 31 |
| worst step | 7.41e-3 cm | 7.36e-3 cm |
| grazing entry at 0.003 rad: crossing positions (of 200) off the exact exit angle by more than 0.005 rad | 200 | 4 |
| grazing entry at 0.01 rad | 200 | 14 (worst 0.069 rad) |
| grazing entry at 0.03 rad | 200 | 47 |
| grazing exit from d = 1e-5 cm | 187 | 5 |
| grazing exit from d = 1e-4 cm | 186 | 39 |
| grazing exit from d = 1e-3 cm | 189 | 56 (worst 0.0115 rad) |

The bound on a step error is unchanged. The 31 remaining steps start on one edge and nearly parallel to a second edge a short
distance away; most are a full step with a direction found for a shorter arc.

**Follow-up.** An exact arc-edge intersection for axis-aligned edges (a closed form) would replace the passes.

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

Checks 1 to 4 are single histories in vacuum (160 x 100 cells of 0.25 cm, 3 MeV electron), seed 9, command
`cd lab && node tools/t_chord_edge.mjs`.

Further checks, each added to catch a particular kind of fault (all pass on the final engine):

- Check 5: the first chord from a start on each of the four edges (uniform field, and a field on one side of the line only), for
  electrons, positrons and protons, both field signs, w = 0 and 0.6, mid-edge and 0.0005 cm from the end of the edge: 960 cases, the
  direction within 1e-5 cm of the exact helix (worst 1.7e-6 cm, an old error of steps that end on another edge; the release gives
  6e-3 cm), and the chord ends inside its cell.
- Check 6: converging fields and the mirror case above: at most 201 chords, nothing lost (the version of 067147e and 665b666 without the
  `bn` guard gives 400000 chords and 3 MeV lost).
- Checks 7 and 8: checks 2 and 4 from 200 start positions across a cell. Measured: 185 and 144 of 200 within 0.005 rad (release 3.0.2:
  0 and 11). The thresholds, 180 and 140, are a guard against regression and not a claim of accuracy.

Mutants of the final engine (not committed), each run with `ENGINE=<mutant>`:

| mutant | caught by |
|---|---|
| no `bn` guard (the version before this follow-up) | check 6 |
| nIn sign flipped on vertical edges | check 5 |
| forced crossing flipped on vertical edges | check 5 |
| vertical-edge branch takes a zero step | check 5 (one-sided field cases) |
| `L = tp; continue` replaced by the full step | check 5 (chord leaves its cell) |
| branch removed from the proton history | check 5 |
| s multiplied by 1.1 | checks 2 and 5 |
| third-pass threshold 1.5 changed to 3 | check 8 |
| third pass removed | checks 4, 7 and 8 |
| third-pass threshold 1.5 changed to 1.1 | not caught: a tuning choice, not a fault; on 800 grazing cases it is as accurate (722 against 712 within 0.005 rad) |
| `zc < 2` removed | not caught: the `bn` guard now bounds any loop, so `zc` only changes rare chains (106 of 1.25 million chords in checkerboard fields; the escape tallies of 1500 MeV shift by 3 MeV); no right answer to test against |

## Scripts

Run from `lab`; each takes the path of an engine.js as an optional argument (default `src/engine.js`; the release engine is
`git show ee1bd53:lab/src/engine.js` saved to a file):

- `validation/runs/2026-12-22/b1/measure_orbits.mjs`: orbit diameters, proton sag, 90 degree bend, field-free hashes;
- `validation/runs/2026-12-22/b1/measure_frequency.mjs`: entries to the on-edge branch (needs an engine that has the branch);
- `validation/runs/2026-12-22/b1/measure_residuals.mjs`: the residual table above;
- `validation/runs/2026-12-22/b1/load_engine.mjs`: the loader they share (patches hooks in memory, writes nothing).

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
