# Visual Engine 2.0: timing against the contract's acceptance section (22 Dec 2026)

## Re-timing of the tip (main-thread work per frame)

Builds. Baseline: release 3.0.2 (`ee1bd53`) built from a clean export, the bench without the replay (page sha256 `1da3e899f1fea27d1415f448614f82d77cd86bf16ea09372b84b8acda2ee839a`). Candidate: branch `stage-v2` at `96ff8bb` (page sha256 `27df4927ed62c850b5bf31a2d6e6eabaeb1b35581a04c31ffd8ec4ba7fe6e13d`), measured with the replay closed (the recorder hook and the new field glyphs only) and with it open and playing. Browser: Edge 159 headless, shared `findBrowser()`; hardware GPU NVIDIA GeForce RTX 4060 Ti through ANGLE/Direct3D 11, a 144 Hz display clock; the other condition uses SwiftShader software GL.

Method. 3 scenes (shower in lead, orbits in vacuum, electron return 1.5 T), 1440 x 900 at device scale 1, two conditions (CPU throttled 4x with the hardware GPU; SwiftShader unthrottled), three isolated runs of 30 s per cell (a fresh browser process each), three builds alternating in a rotating order: 54 runs. Each run: 2.5 s warm-up, then the browser's own `Performance.getMetrics` (`TaskDuration`, `ScriptDuration`) read before and after the 30 s window and divided by the number of animation frames in it. Paired workload as before (two real histories per frame, tracks on, no workers, seed 9). "Frames that draw" counts frames in which the bench picture (baseline, replay closed) or the replay drawing (replay open) was produced. At the start of each run the number of node and browser processes using more than 5 % of a CPU was recorded: it was 0 to 5 (other sessions share this machine), so the cells are indicative and each carries its three values. Software GL runs on the GPU process, so its task time is the main thread only. Scripts: `run_timing_matrix.sh` and `aggregate_timing.mjs` in this folder; raw JSON is in the ignored `lab/local/visual-v2/`.

### Results

| Condition | Scene | Build | Runs | Task ms per frame (3 runs; median) | Script ms per frame (median) | Frames in 30 s (median) | Frames that draw (median) | Interval p95 ms (median) | Draw median / p95 ms | Busy processes at start |
|---|---|---|---|---|---|---|---|---|---|---|
| CPU 4x slower, hardware GPU | shower | Baseline (release, no replay) | 3 | 13.55, 13.36, 13.39 (13.39) | 11.99 | 2227 | 2227 | 20.9 | 1.4 / 4.3 | 1, 2, 2 |
| CPU 4x slower, hardware GPU | shower | Candidate, replay closed | 3 | 13.47, 13.55, 13.36 (13.47) | 12.06 | 2215 | 2215 | 20.9 | 1.5 / 4.4 | 3, 1, 0 |
| CPU 4x slower, hardware GPU | shower | Candidate, replay open | 3 | 17.00, 16.84, 17.14 (17.00) | 11.18 | 1747 | 1748 | 27.7 | 0.4 / 0.7 | 4, 2, 4 |
| CPU 4x slower, hardware GPU | orbits | Baseline (release, no replay) | 3 | 6.50, 6.51, 6.56 (6.51) | 4.71 | 4234 | 4234 | 7.1 | 2.7 / 4.1 | 4, 4, 0 |
| CPU 4x slower, hardware GPU | orbits | Candidate, replay closed | 3 | 4.38, 4.39, 4.42 (4.39) | 3.23 | 4307 | 4307 | 7.0 | 1.2 / 2.0 | 2, 2, 1 |
| CPU 4x slower, hardware GPU | orbits | Candidate, replay open | 3 | 6.96, 7.10, 7.05 (7.05) | 2.41 | 4051 | 3391 | 13.8 | 0.4 / 0.7 | 3, 2, 3 |
| CPU 4x slower, hardware GPU | ere | Baseline (release, no replay) | 3 | 6.50, 6.49, 6.37 (6.49) | 4.34 | 3982 | 3982 | 7.1 | 3.1 / 4.2 | 1, 1, 0 |
| CPU 4x slower, hardware GPU | ere | Candidate, replay closed | 3 | 4.13, 4.11, 4.12 (4.12) | 2.72 | 4028 | 4028 | 7.1 | 1.4 / 2.3 | 5, 1, 4 |
| CPU 4x slower, hardware GPU | ere | Candidate, replay open | 3 | 2.50, 2.49, 2.50 (2.50) | 1.23 | 4043 | 347 | 7.1 | 0.5 / 0.7 | 3, 1, 1 |
| SwiftShader | shower | Baseline (release, no replay) | 3 | 6.13, 6.09, 6.03 (6.09) | 4.77 | 202 | 202 | 222.2 | 0.7 / 1.5 | 3, 2, 3 |
| SwiftShader | shower | Candidate, replay closed | 3 | 5.94, 5.91, 5.99 (5.94) | 4.75 | 203 | 203 | 215.3 | 0.7 / 1.5 | 2, 2, 2 |
| SwiftShader | shower | Candidate, replay open | 3 | 7.35, 7.30, 7.42 (7.35) | 5.14 | 230 | 231 | 194.5 | 0.2 / 0.3 | 2, 3, 3 |
| SwiftShader | orbits | Baseline (release, no replay) | 3 | 4.00, 3.89, 3.94 (3.94) | 2.42 | 224 | 224 | 139.0 | 1.8 / 3.0 | 2, 2, 4 |
| SwiftShader | orbits | Candidate, replay closed | 3 | 2.64, 2.64, 2.60 (2.64) | 1.39 | 311 | 311 | 104.2 | 0.5 / 1.4 | 2, 3, 3 |
| SwiftShader | orbits | Candidate, replay open | 3 | 4.05, 4.02, 4.07 (4.05) | 1.29 | 442 | 440 | 76.5 | 0.2 / 0.3 | 2, 2, 3 |
| SwiftShader | ere | Baseline (release, no replay) | 3 | 4.46, 4.46, 4.43 (4.46) | 2.70 | 300 | 300 | 111.1 | 1.3 / 3.2 | 1, 2, 0 |
| SwiftShader | ere | Candidate, replay closed | 3 | 2.92, 3.02, 2.93 (2.93) | 1.55 | 491 | 491 | 69.5 | 0.5 / 0.7 | 3, 3, 1 |
| SwiftShader | ere | Candidate, replay open | 3 | 0.91, 0.90, 0.93 (0.91) | 0.40 | 2479 | 348 | 41.7 | 0.1 / 0.2 | 2, 2, 3 |

| Condition | Scene | Baseline task ms/frame | Candidate closed (change) | Candidate open (change) | Baseline p95 ms | Closed p95 ms | Open p95 ms |
|---|---|---|---|---|---|---|---|
| CPU 4x slower | shower | 13.39 | 13.47 (0.6 %) | 17.00 (26.9 %) | 20.9 | 20.9 | 27.7 |
| CPU 4x slower | orbits | 6.51 | 4.39 (-32.6 %) | 7.05 (8.4 %) | 7.1 | 7.0 | 13.8 |
| CPU 4x slower | ere | 6.49 | 4.12 (-36.6 %) | 2.50 (-61.5 %) | 7.1 | 7.1 | 7.1 |
| SwiftShader | shower | 6.09 | 5.94 (-2.5 %) | 7.35 (20.6 %) | 222.2 | 215.3 | 194.5 |
| SwiftShader | orbits | 3.94 | 2.64 (-33.1 %) | 4.05 (2.6 %) | 139.0 | 104.2 | 76.5 |
| SwiftShader | ere | 4.46 | 2.93 (-34.2 %) | 0.91 (-79.6 %) | 111.1 | 69.5 | 41.7 |


(Task time is the browser main thread per frame, in ms. The change columns are against the baseline. Under SwiftShader the interval is dominated by software rendering and is not a main-thread measure; the task time is.)

### Judgement against the contract

What the method supports:

- The contract's limit is a p95 regression of at most 10 % with no dropped selected-history samples. With the **replay closed** the candidate does less work per frame than the baseline in both orbits and electron return (the field glyphs are cheaper) and the same in the shower; its p95 interval equals the baseline's. That meets the limit.
- With the **replay open**, at 4x CPU slowdown the shower costs 17.0 ms of main-thread work per frame against 13.4 ms (+27 %) and its p95 interval is 27.7 ms against 20.9 ms (+33 %); orbits costs +8 % work and its p95 interval is 13.8 ms against 7.1 ms. **These miss the 10 % ceiling.** The breakdown of the open shower run shows script time unchanged or lower and layout plus style rising from about 0.2 to 1.7 ms per frame: the cost is the viewer's page layout (readouts, marker, scrubber), not its drawing, whose JavaScript cost is 0.4 ms median. Writing text only when it changes and containing the panels were tried and did not reduce it, so they were not kept. Electron return meets the limit (work and interval below the baseline), but its replay drew on only about 8 % of frames, because playback of that short history ends quickly.
- Under SwiftShader the open replay costs +21 % (shower) and +3 % (orbits) main-thread work and its interval is lower than the baseline's in all three scenes; the shower task rise is above 10 % in work but the p95 interval does not rise.
- Dropped selected-history samples: none by construction (every recorded segment of the selected history is retained at every quality and mode; tests `t_visual_replay`, `t_visual_run`).
- Not measured: GPU completion time on the hardware GPU, other GPUs and displays, Chrome (this run used Edge), and arbitrary workloads. A viewer that costs 1.7 ms of layout per frame on a machine 4x slower than this one is a fault to fix before release; nothing here weakens the limit.

## Earlier run: frame intervals at the 144 Hz cap (superseded)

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

### What the earlier run does and does not show

It shows no frame overrun at the 144 Hz display clock on one desktop GPU, with the replay open. It does not show more: the interval cannot rise above the 6.9 ms clock until the work per frame passes about 6 ms, so a 10 % ceiling on the p95 interval is not tested by it, and in the electron return scene the replay drew on only about 8 % of the frames (the history is short and playback ends). The comparison also pairs a replay that covers the bench with a bench that draws its picture. The run is kept for the record; the section above replaces it as the evidence.

## Bench glyph adapter (optional item), paired draw cost

After the run above, the bench stage's field glyphs were switched to `BL.visualField` (commit `ae7237e`). Check: Chrome 159, 1440 x 900, 500 calls of the bench's `drawNow` per round, three alternating rounds, orbits and electron return (both have a field). Median of one bench draw: before 0.5 to 0.8 ms, after 0.1 to 0.2 ms; p95 before 0.8 to 1.0 ms, after 0.2 to 0.3 ms. The change lowers the cost (the old glyph pattern was denser), so it is within the 0.2 ms limit.
