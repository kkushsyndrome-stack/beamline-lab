# Visual Engine 2.0: re-timing of the open replay after the bench rests and the replay's writes were cut (22 Dec 2026)

Why. The first timing (`../visual-v2/timing.md`) found that with the replay open at 4x CPU slowdown the shower frame p95 rose from 20.9 to 27.7 ms and the orbits frame p95 from 7.1 to 13.8 ms, both over the contract's 10 % ceiling, with layout plus style rising from about 0.2 to 1.7 ms a frame. This file records what was changed and the same measurement taken again.

## What was changed

1. The bench loop rests (`src/bench.js`, commit `86c2321`). It asks for no frames when idle and unwatched, and a run is a computation that draws only when watched. The timing script drives the bench with its own frame loop and calls `b.tick(t)` directly, so this change does not enter the numbers below; they measure fix B alone.
2. The replay's per-frame page writes (`src/mods/visual_transport.js`):
   - the numbers beside the picture (endpoint, X, Y, Bz, medium, status line, segment count and the scrubber's value) are written about ten times a second while playing, from the segment on show, and exactly at every stop, seek and choice;
   - every text write, the previous and next buttons' `aria-disabled`, and the marker's colour, visibility and transform are written only when the value differs from the last one written (a write that changes nothing still costs style and layout in the next frame);
   - the picture and the marker still move on every frame.

## How the cause was found

Single 10 to 12 s runs, shower, CPU 4x slower, replay open, each with one group of writes switched off from the page (`BL_JS` in `tools/visual_browser.mjs`). These are diagnostic, one run each, not part of the matrix:

| Switched off | Layout ms/frame | Style ms/frame |
|---|---|---|
| nothing | 1.34 | 0.41 |
| the seven text readouts | 0.78 | 0.31 |
| text readouts and the marker's style writes | 0.85 | 0.09 |
| text readouts and the scrubber's value | 0.16 | 0.33 |
| readouts and scrubber each written at most every 100 ms | 0.52 | 0.37 |

So the layout cost was text and the range slider's value written on every frame (about 0.4 and 0.6 ms at 4x), and most of the style cost was the marker's inline style. Containment (`contain: layout style paint` on the readout, the readout cells and the slider, `contain: strict` on the stage and the timeline) was tried on its own in the same runs and changed nothing beyond the run-to-run spread (layout 1.1 to 1.3 ms in every variant), so none was kept.

## Method

The same as the first timing: `tools/visual_browser.mjs`, Edge 159 headless, hardware GPU through ANGLE/Direct3D 11, 1440 x 900 at device scale 1, CPU throttled 4x, 3 scenes (shower in lead, orbits in vacuum, electron return 1.5 T), three isolated 30 s runs per cell (a fresh browser process each) after a 2.5 s warm-up, the three builds alternating in a rotating order, two real histories per frame, tracks on, no workers, seed 9. Baseline: release 3.0.2 (page sha256 `1da3e899f1fea27d1415f448614f82d77cd86bf16ea09372b84b8acda2ee839a`, unchanged from the first run). Candidate: the page built from the sources of this commit (sha256 `a0fdefa5a608494f0caa16a778bfdea9b2aed9c502817d26f72a1835df80a177`; the first run's candidate was `27df4927...`). Only the 4x condition was re-run; the SwiftShader condition and the 144 Hz tables were not. Script: `run_retime_matrix.sh`; summary: `aggregate_retime.mjs`; raw JSON in the ignored `lab/local/visual-v2/` (tag `t3`; the first run is tag `t2`). The number of node and browser processes using more than 5 % of a CPU at the start of each run was 0 to 14 (other sessions share this machine; it was higher than in the first run), so each cell carries its three values and should be read as indicative.

## Results

| Scene | Build | Run | Task ms/frame (3 runs; median) | Script ms/frame | Layout ms/frame | Style ms/frame | Interval p95 ms (3 runs; median) | Frames in 30 s | Frames that draw | Draw median / p95 ms | Busy processes at start |
|---|---|---|---|---|---|---|---|---|---|---|---|
| shower | Baseline (release, no replay) | first | 13.55, 13.36, 13.39 (13.39) | 11.99 | 0.13 | 0.06 | 20.9, 20.9, 20.9 (20.9) | 2227 | 2227 | 1.4 / 4.3 | 1, 2, 2 |
| shower | Baseline (release, no replay) | re-run | 14.18, 13.94, 14.47 (14.18) | 12.68 | 0.15 | 0.07 | 20.9, 20.9, 20.9 (20.9) | 2105 | 2105 | 1.5 / 4.3 | 4, 6, 3 |
| shower | Candidate, replay closed | first | 13.47, 13.55, 13.36 (13.47) | 12.06 | 0.13 | 0.06 | 20.9, 20.9, 20.9 (20.9) | 2215 | 2215 | 1.5 / 4.4 | 3, 1, 0 |
| shower | Candidate, replay closed | re-run | 14.05, 14.84, 14.69 (14.69) | 13.10 | 0.16 | 0.07 | 20.9, 27.6, 27.7 (27.6) | 2030 | 2030 | 1.6 / 4.5 | 5, 2, 5 |
| shower | Candidate, replay open | first | 17.00, 16.84, 17.14 (17.00) | 11.18 | 1.33 | 0.41 | 27.7, 27.7, 27.8 (27.7) | 1747 | 1748 | 0.4 / 0.7 | 4, 2, 4 |
| shower | Candidate, replay open | re-run | 14.53, 15.12, 14.84 (14.84) | 11.63 | 0.32 | 0.36 | 21.0, 27.7, 27.7 (27.7) | 1993 | 1994 | 0.2 / 0.6 | 5, 0, 3 |
| orbits | Baseline (release, no replay) | first | 6.50, 6.51, 6.56 (6.51) | 4.71 | 0.07 | 0.03 | 7.1, 7.1, 7.1 (7.1) | 4234 | 4234 | 2.7 / 4.1 | 4, 4, 0 |
| orbits | Baseline (release, no replay) | re-run | 6.85, 6.71, 7.90 (6.85) | 4.97 | 0.07 | 0.03 | 7.2, 7.1, 13.9 (7.2) | 4112 | 4112 | 2.7 / 4.6 | 7, 1, 1 |
| orbits | Candidate, replay closed | first | 4.38, 4.39, 4.42 (4.39) | 3.23 | 0.07 | 0.03 | 7.0, 7.0, 7.0 (7.0) | 4307 | 4307 | 1.2 / 2.0 | 2, 2, 1 |
| orbits | Candidate, replay closed | re-run | 4.74, 4.88, 4.82 (4.82) | 3.52 | 0.07 | 0.03 | 7.0, 7.1, 7.0 (7.0) | 4272 | 4272 | 1.2 / 2.5 | 4, 3, 7 |
| orbits | Candidate, replay open | first | 6.96, 7.10, 7.05 (7.05) | 2.41 | 1.03 | 0.28 | 13.8, 13.8, 13.8 (13.8) | 4051 | 3391 | 0.4 / 0.7 | 3, 2, 3 |
| orbits | Candidate, replay open | re-run | 4.42, 4.37, 4.93 (4.42) | 2.23 | 0.14 | 0.23 | 7.1, 7.1, 7.1 (7.1) | 4292 | 3480 | 0.2 / 0.4 | 3, 0, 4 |
| ere | Baseline (release, no replay) | first | 6.50, 6.49, 6.37 (6.49) | 4.34 | 0.15 | 0.07 | 7.1, 7.1, 7.1 (7.1) | 3982 | 3982 | 3.1 / 4.2 | 1, 1, 0 |
| ere | Baseline (release, no replay) | re-run | 6.80, 6.50, 6.45 (6.50) | 4.39 | 0.15 | 0.08 | 13.8, 7.1, 7.1 (7.1) | 3960 | 3960 | 3.1 / 4.5 | 14, 4, 3 |
| ere | Candidate, replay closed | first | 4.13, 4.11, 4.12 (4.12) | 2.72 | 0.14 | 0.07 | 7.1, 7.1, 7.1 (7.1) | 4028 | 4028 | 1.4 / 2.3 | 5, 1, 4 |
| ere | Candidate, replay closed | re-run | 5.04, 4.15, 4.29 (4.29) | 2.80 | 0.15 | 0.08 | 7.1, 7.1, 7.1 (7.1) | 4003 | 4003 | 1.5 / 2.5 | 9, 4, 3 |
| ere | Candidate, replay open | first | 2.50, 2.49, 2.50 (2.50) | 1.23 | 0.25 | 0.10 | 7.1, 7.1, 7.1 (7.1) | 4043 | 347 | 0.5 / 0.7 | 3, 1, 1 |
| ere | Candidate, replay open | re-run | 2.88, 2.43, 2.28 (2.43) | 1.24 | 0.21 | 0.10 | 7.1, 7.1, 7.1 (7.1) | 4027 | 347 | 0.4 / 0.7 | 10, 1, 4 |

| Scene | First: baseline / open task ms (change) | Re-run: baseline / open task ms (change) | First: baseline / open p95 ms (change) | Re-run: baseline / open p95 ms (change) | First: layout + style ms/frame, open | Re-run: layout + style ms/frame, open |
|---|---|---|---|---|---|---|
| shower | 13.39 / 17.00 (26.9 %) | 14.18 / 14.84 (4.7 %) | 20.9 / 27.7 (32.5 %) | 20.9 / 27.7 (32.5 %) | 1.74 | 0.67 |
| orbits | 6.51 / 7.05 (8.4 %) | 6.85 / 4.42 (-35.5 %) | 7.1 / 13.8 (94.4 %) | 7.2 / 7.1 (-1.4 %) | 1.31 | 0.36 |
| ere | 6.49 / 2.50 (-61.5 %) | 6.50 / 2.43 (-62.6 %) | 7.1 / 7.1 (0.0 %) | 7.1 / 7.1 (0.0 %) | 0.36 | 0.31 |

(Task time is the browser main thread per frame, in ms. Change columns are against the baseline measured in the same run.)

## Judgement against the contract

The limit is a p95 regression of at most 10 % against the baseline.

- **Orbits: meets it now.** Replay open: task 4.42 ms against a baseline of 6.85 (-35 %), p95 7.1 ms against 7.2. In the first run it was 13.8 ms against 7.1.
- **Electron return: met it before and still does** (p95 7.1 ms in both; task 2.43 ms against 6.50). Its replay still draws on only about 8 % of frames, because playback of that short history ends quickly.
- **Shower: work meets it, the p95 interval does not.** Replay open: task 14.84 ms against 14.18 (+4.7 %; it was +27 %). Layout plus style fell from 1.74 to 0.67 ms a frame. The p95 interval is still 27.7 ms against 20.9 (+32 %, the same as before). But in this run the candidate with the replay closed shows the same p95 (27.6 ms, runs 20.9, 27.6, 27.7) with 14.69 ms of task per frame against 14.18 for the baseline, so the p95 is not caused by the open replay. The frame intervals in these runs come in whole periods of the display's 144 Hz refresh (6.94 ms: 7.1, 13.8, 20.9 and 27.7 ms are one, two, three and four periods), so a p95 interval can only move in steps, and at the shower's size one step is about a third. The shower at 4x slowdown sits at about 14 ms of main-thread work a frame, so most frames take three periods; a frame that takes 14.5 ms instead of 14.0 ms most likely tips more of the slowest 5 % over into a fourth (20.9 to 27.7 ms). This run did not test that directly. The first run's closed candidate measured 13.47 ms and sat on 20.9. The open replay costs the same as the closed one here (14.84 against 14.69 ms; 27.7 against 27.6 ms).
  Whether the shower's p95 meets the ceiling therefore cannot be decided from this run. It needs a re-run on a quiet machine, where the closed candidate and the baseline can be told apart. What this run does show is that the cost the replay added (layout and style) has been cut by about two thirds, and that open and closed are now the same within the noise.
- What remains in the open replay's frame: layout 0.14 to 0.32 ms and style 0.23 to 0.36 ms a frame (the marker's transform, the readouts written ten times a second). They could be cut further by drawing the marker into the replay canvas, but the test that places the marker by its element (`verifyMarker`) and the screen-reader summary rely on it as an element, so that was not done.
- Not measured: the SwiftShader condition, other GPUs and displays, Chrome (this run used Edge), and the time of the bench behind the replay under the new rest rule (the timing script calls the bench's tick itself, so it never rests). Its behaviour was checked; see the next section.

## The rest rule in a real browser (checked after the re-timing)

Edge 159 headless, 1440 x 900, `bench-orbits`, no throttling, the page built from commit `906d851`. The bench's frames, its picture draws (`drawNow`) and the engine's frame slices (`BL.sim.frame`) were counted for 1.5 s in each state, after 0.4 s to settle. This browser ran at 144 frames a second.

| State | Bench frames | Picture draws | Engine slices | Histories added |
|---|---|---|---|---|
| Idle, in view (the live trickle) | 217 | 217 | 0 | 4,930 |
| Idle, out of view | 0 | 0 | 0 | 0 |
| Idle, motion paused | 0 | 0 | 0 | 0 |
| Idle, behind the replay | 0 | 0 | 0 | 0 |
| Run, watched | 214 | 214 | 214 | 100,294 |
| Run, behind the replay | 215 | 0 | 215 | 113,792 |
| Run, out of view | 211 | 0 | 211 | 108,712 |
| Run, motion paused | 210 | 0 | 210 | 97,296 |

- Every idle state woke again when its cause ended: 216, 216 and 217 frames.
- A run stopped while motion was paused drew exactly once.
- The page logged no errors.
- The same check now runs with the tests: `tools/t_visual_rest_page.mjs`.
