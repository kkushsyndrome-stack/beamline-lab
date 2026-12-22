# Visual Engine 2.0: timing against the contract's acceptance section (22 Dec 2026)

Candidate: branch `stage-v2`, source commit `62d2b45` (the tool commit `db6af3b` only adds a mode switch to the measuring script; the bench glyph commit `ae7237e` came after this run and is covered by its own paired draw-cost check at the end). Baseline: the unmodified release 3.0.2 (`ee1bd53`) built from a clean export, the bench without the replay.

Method, as the contract asks: the same GPU, seed 9 and paired workload (two real main-thread histories per animation callback, tracks on, no workers, no screenshots); 2.5 s warm-up then 30 s measured; each run in a fresh browser process and profile (isolated); three runs per cell, baseline and candidate alternating. Scenes: shower in lead (24 histories recorded), orbits in vacuum, electron return (1.5 T variant, 96 histories). Viewports 1440 x 900 and 1920 x 1080 at device scale 1, on WebGL 2 and on the Canvas 2D fallback (`?nogl`). The candidate runs have the replay open and playing, at the default Educational mode, High quality. Tool: `lab/tools/visual_browser.mjs` (headless Chrome 159, NVIDIA GeForce RTX 4060 Ti through ANGLE/Direct3D 11, a 144 Hz display clock). The raw per-run JSON files are not committed (they live in the ignored `lab/local/visual-v2/`); the table below is their complete summary.

Reading the numbers. The medians of three runs are given in each cell, with the three values. "Interval" is the browser's animation-callback interval. "Draw" is the synchronous time to submit one frame in the page's own code: the bench's picture for the baseline, the replay's drawing for the candidate (the bench picture is not drawn while the replay covers it). GPU completion time is not measured. The headless browser holds the interval at the 144 Hz refresh (6.9 ms) whenever the frame fits, so an interval that does not move shows headroom, and the draw cost is the number that can show cost.

## Results

| View | Back end | Scene | Build | Runs | Interval median ms | Interval p95 ms (3 runs; median) | FPS (median) | Frames over 25 ms | Bench draw median / p95 ms | Replay draw median / p95 ms |
|---|---|---|---|---|---|---|---|---|---|---|
| 1440x900 | Canvas 2D | ere | Bench only (3.0.2) | 3 | 6.90, 6.90, 6.90 (6.90) | 7.10, 7.10, 7.00 (7.10) | 142.21 | 13, 5, 0 | 1.10 / 1.60 | none |
| 1440x900 | Canvas 2D | ere | Candidate with replay open | 3 | 6.90, 6.90, 6.90 (6.90) | 7.10, 7.10, 7.10 (7.10) | 143.37 | 7, 2, 0 | n/a / n/a | 0.20 / 0.30 |
| 1440x900 | Canvas 2D | orbits | Bench only (3.0.2) | 3 | 6.90, 6.90, 6.90 (6.90) | 7.00, 7.10, 7.10 (7.10) | 138.51 | 0, 21, 19 | 1.00 / 1.70 | none |
| 1440x900 | Canvas 2D | orbits | Candidate with replay open | 3 | 6.90, 6.90, 6.90 (6.90) | 7.10, 7.00, 7.10 (7.10) | 143.67 | 1, 0, 20 | n/a / n/a | 0.20 / 0.30 |
| 1440x900 | Canvas 2D | shower | Bench only (3.0.2) | 3 | 6.90, 6.90, 6.90 (6.90) | 7.00, 7.10, 7.00 (7.00) | 143.27 | 1, 0, 1 | 0.40 / 0.70 | none |
| 1440x900 | Canvas 2D | shower | Candidate with replay open | 3 | 6.90, 6.90, 6.90 (6.90) | 7.10, 7.10, 7.10 (7.10) | 142.94 | 0, 0, 0 | n/a / n/a | 0.20 / 0.40 |
| 1440x900 | WebGL 2 | ere | Bench only (3.0.2) | 3 | 6.90, 6.90, 6.90 (6.90) | 7.10, 7.10, 7.10 (7.10) | 143.14 | 29, 0, 0 | 1.20 / 2.40 | none |
| 1440x900 | WebGL 2 | ere | Candidate with replay open | 3 | 6.90, 6.90, 6.90 (6.90) | 7.10, 7.10, 7.00 (7.10) | 143.57 | 0, 0, 1 | n/a / n/a | 0.20 / 0.40 |
| 1440x900 | WebGL 2 | orbits | Bench only (3.0.2) | 3 | 6.90, 6.90, 6.90 (6.90) | 7.10, 7.10, 7.10 (7.10) | 143.87 | 0, 1, 0 | 1.00 / 1.80 | none |
| 1440x900 | WebGL 2 | orbits | Candidate with replay open | 3 | 6.90, 6.90, 6.90 (6.90) | 7.10, 7.10, 7.20 (7.10) | 143.84 | 0, 0, 26 | n/a / n/a | 0.20 / 0.30 |
| 1440x900 | WebGL 2 | shower | Bench only (3.0.2) | 3 | 6.90, 6.90, 6.90 (6.90) | 7.10, 7.10, 7.10 (7.10) | 143.07 | 19, 1, 0 | 0.40 / 0.90 | none |
| 1440x900 | WebGL 2 | shower | Candidate with replay open | 3 | 7.00, 6.90, 6.90 (6.90) | 9.30, 7.10, 7.10 (7.10) | 141.91 | 28, 0, 0 | n/a / n/a | 0.10 / 0.30 |
| 1920x1080 | Canvas 2D | ere | Bench only (3.0.2) | 3 | 6.90, 6.90, 6.90 (6.90) | 7.00, 7.00, 7.10 (7.00) | 143.84 | 0, 1, 1 | 1.10 / 1.80 | none |
| 1920x1080 | Canvas 2D | ere | Candidate with replay open | 3 | 6.90, 6.90, 6.90 (6.90) | 7.00, 7.10, 7.10 (7.10) | 143.81 | 0, 0, 0 | n/a / n/a | 0.20 / 0.30 |
| 1920x1080 | Canvas 2D | orbits | Bench only (3.0.2) | 3 | 9.00, 7.90, 6.90 (7.90) | 13.60, 10.60, 7.10 (10.60) | 120.77 | 0, 0, 1 | 1.10 / 2.10 | none |
| 1920x1080 | Canvas 2D | orbits | Candidate with replay open | 3 | 7.30, 6.90, 6.90 (6.90) | 10.70, 7.10, 7.10 (7.10) | 143.14 | 1, 2, 0 | n/a / n/a | 0.20 / 0.50 |
| 1920x1080 | Canvas 2D | shower | Bench only (3.0.2) | 3 | 6.90, 6.90, 7.00 (6.90) | 7.00, 7.00, 13.90 (7.00) | 143.97 | 0, 0, 5 | 0.30 / 0.60 | none |
| 1920x1080 | Canvas 2D | shower | Candidate with replay open | 3 | 6.90, 6.90, 7.00 (6.90) | 7.00, 7.00, 20.60 (7.00) | 143.64 | 0, 0, 4 | n/a / n/a | 0.20 / 0.30 |
| 1920x1080 | WebGL 2 | ere | Bench only (3.0.2) | 3 | 6.90, 6.90, 6.90 (6.90) | 7.00, 7.00, 7.00 (7.00) | 143.97 | 0, 0, 0 | 1.00 / 1.20 | none |
| 1920x1080 | WebGL 2 | ere | Candidate with replay open | 3 | 6.90, 6.90, 6.90 (6.90) | 7.00, 7.00, 7.00 (7.00) | 143.94 | 0, 0, 0 | n/a / n/a | 0.10 / 0.20 |
| 1920x1080 | WebGL 2 | orbits | Bench only (3.0.2) | 3 | 6.90, 6.90, 6.90 (6.90) | 7.00, 7.00, 7.00 (7.00) | 143.94 | 0, 0, 0 | 0.90 / 1.10 | none |
| 1920x1080 | WebGL 2 | orbits | Candidate with replay open | 3 | 6.90, 6.90, 6.90 (6.90) | 7.00, 7.00, 7.00 (7.00) | 143.97 | 0, 0, 0 | n/a / n/a | 0.10 / 0.20 |
| 1920x1080 | WebGL 2 | shower | Bench only (3.0.2) | 3 | 6.90, 6.90, 6.90 (6.90) | 7.10, 7.10, 7.00 (7.10) | 143.51 | 1, 0, 0 | 0.40 / 0.80 | none |
| 1920x1080 | WebGL 2 | shower | Candidate with replay open | 3 | 6.90, 6.90, 6.90 (6.90) | 7.00, 7.10, 7.00 (7.00) | 143.34 | 1, 0, 0 | n/a / n/a | 0.10 / 0.20 |


| View | Back end | Scene | Baseline p95 ms | Candidate p95 ms | Change | Candidate worst run p95 ms | 10 % ceiling |
|---|---|---|---|---|---|---|---|
| 1440x900 | Canvas 2D | ere | 7.10 | 7.10 | +0.0 % | 7.10 | within |
| 1440x900 | Canvas 2D | orbits | 7.10 | 7.10 | +0.0 % | 7.10 | within |
| 1440x900 | Canvas 2D | shower | 7.00 | 7.10 | +1.4 % | 7.10 | within |
| 1440x900 | WebGL 2 | ere | 7.10 | 7.10 | +0.0 % | 7.10 | within |
| 1440x900 | WebGL 2 | orbits | 7.10 | 7.10 | +0.0 % | 7.20 | within |
| 1440x900 | WebGL 2 | shower | 7.10 | 7.10 | +0.0 % | 9.30 | within |
| 1920x1080 | Canvas 2D | ere | 7.00 | 7.10 | +1.4 % | 7.10 | within |
| 1920x1080 | Canvas 2D | orbits | 10.60 | 7.10 | -33.0 % | 10.70 | within |
| 1920x1080 | Canvas 2D | shower | 7.00 | 7.00 | +0.0 % | 20.60 | within |
| 1920x1080 | WebGL 2 | ere | 7.00 | 7.00 | +0.0 % | 7.00 | within |
| 1920x1080 | WebGL 2 | orbits | 7.00 | 7.00 | +0.0 % | 7.00 | within |
| 1920x1080 | WebGL 2 | shower | 7.10 | 7.00 | -1.4 % | 7.10 | within |

## Presentation modes

Cinematic mode (soft halo; `shadowBlur` on the Canvas 2D fallback) at 1920 x 1080, candidate only, three runs per cell:

| View | Back end and scene | Interval median ms (3 runs) | Interval p95 ms (3 runs; median) | Frames over 25 ms | Replay draw median / p95 ms |
|---|---|---|---|---|---|
| 1920x1080 | Canvas 2D ere | 6.9, 6.9, 6.9 | 7, 7, 7 (7) | 0, 0, 0 | 0.2 / 0.3 |
| 1920x1080 | Canvas 2D orbits | 6.9, 6.9, 6.9 | 7, 7, 7 (7) | 0, 1, 1 | 0.2 / 0.3 |
| 1920x1080 | Canvas 2D shower | 6.9, 6.9, 6.9 | 7.1, 7.1, 7.1 (7.1) | 0, 0, 0 | 0.2 / 0.4 |
| 1920x1080 | WebGL 2 ere | 6.9, 6.9, 6.9 | 7.1, 7, 7 (7) | 0, 0, 0 | 0.1 / 0.2 |
| 1920x1080 | WebGL 2 orbits | 6.9, 6.9, 6.9 | 7.1, 7.1, 7.1 (7.1) | 0, 0, 0 | 0.1 / 0.2 |
| 1920x1080 | WebGL 2 shower | 6.9, 6.9, 6.9 | 7.1, 7.1, 7 (7.1) | 1, 0, 0 | 0.1 / 0.2 |

## Judgement against the contract

- Contract limit: a p95 regression of at most 10 % against the paired baseline, and no dropped selected-history samples. In all 12 cells (3 scenes x 2 viewports x 2 back ends) the candidate's median p95 interval is within 1.4 % of the baseline (largest rise +1.4 %; one cell is 33 % lower because the baseline had two slow runs). All 12 meet the limit.
- Cinematic on the Canvas 2D fallback, the case the review singled out, is also at the 144 Hz clock with a replay draw median of 0.2 ms.
- Dropped samples: none by construction. The viewer keeps every recorded segment of the selected history at every quality and mode (`t_visual_replay`, `t_visual_run`); quality changes the render resolution only.
- Some runs show isolated slow frames (for example 1920 x 1080 Canvas 2D shower, third run: p95 13.9 ms baseline and 20.6 ms candidate; 1440 x 900 WebGL shower, first candidate run p95 9.3 ms, 28 frames over 25 ms). Slow frames of the same kind occur in the baseline runs (for example 29 over 25 ms for WebGL electron return, first run). With three runs per cell they are not separable from machine noise; they are reported, not excluded.
- Not measured: GPU completion time, other GPUs, display rates other than 144 Hz, and smoothness under heavier workloads. These limits stand.

## Bench glyph adapter (optional item), paired draw cost

After the run above, the bench stage's field glyphs were switched to `BL.visualField` (commit `ae7237e`). Check: Chrome 159, 1440 x 900, 500 calls of the bench's `drawNow` per round, three alternating rounds, orbits and electron return (both have a field). Median of one bench draw: before 0.5 to 0.8 ms, after 0.1 to 0.2 ms; p95 before 0.8 to 1.0 ms, after 0.2 to 0.3 ms. The change lowers the cost (the old glyph pattern was denser), so it is within the 0.2 ms limit.
