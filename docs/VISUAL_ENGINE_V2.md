# Visual Engine 2.0 · particle transport pilot

The pilot is based on release 3.0.2, ee1bd5368f5777696bbd74c592645b398c0ae2da. It is an offline teaching preview and is unsuitable for clinical use.

## Using the pilot

Open the desktop build. In Physics lab → Bench choose A shower in lead, Orbits in vacuum or The electron return effect. Enable Tracks and run a measurement or let the live preview collect some traces. Select History replay. For electron return use the 1.5 T variant.

Press Play, drag the scrubber, or use the arrow keys to examine an exact segment. Use Home and End on the stage. The ring is the recorded endpoint. Its arrow gives the segment direction. A zero-length step has no arrow. History numbers refer to the bench count at capture. The most visually informative trace is selected initially, favouring multiple species in lead and electron segments in air for the cavity. This teaching selection favours visible effects and can bias a statistical sample. The list includes only main-thread histories with trace callbacks. No worker traces, ancestry, collision types, depth or times are inferred. Dose and the original exports remain on the bench. The underlying measurement or live preview can continue during replay.

Educational labels materials and explains the scene. Scientific draws the plane with axes and no glow. Cinematic uses a soft halo only on paths. Economy, High and Ultra change render resolution independently. Both WebGL 2 and Canvas 2D use the same recorded samples. The collector keeps up to 24 histories for the shower or orbits and 1,024 for the cavity, with a 240,000-segment budget. A history that cannot fit is discarded in full and signalled. Resetting counts, source changes, geometry edits and navigation invalidate the recording.

## Limits

- The replay shows recorded segments in recorded order. It has no physical time, no particle ancestry and no collision types. Worker histories carry no trace and are not listed.
- It is presentation only. Dose, tallies and exports stay on the bench, and the transport callback is read only.
- Selection of the initial history favours visible effects and can bias a statistical impression. It is a teaching choice.
- The viewer draws the engine's endpoints unchanged. The analytic field arc in `BL.visualField` is an illustration for vacuum and is not drawn over recorded histories.
- Timing and the other dated measurements are in `lab/validation/runs/2026-12-22/visual-v2/`, with the commit they were taken at. Smoothness under arbitrary simulation load is not claimed.

## Commands

From `lab`: `node build.mjs`, then `node tools/t_visual_run.mjs`, `node tools/t_visual_replay.mjs`, `node tools/t_visual_parity.mjs`, `node tools/t_visual_field.mjs`, and `node tools/run_tests.mjs --full` for everything. The parity gate is equality within one run; the pinned digests in `tools/visual_parity.json` belong to one platform and runtime, and a mismatch on another is printed as a note.

For the browser checks (Chrome or Edge, a temporary profile, no network): copy the desktop build of the unmodified baseline to `local/visual-v2/baseline.html`, then run `node tools/visual_browser.mjs before|after shots|timing [seconds] [repeats]`. Keep hardware and browser fixed.

See `lab/DEV.md`, `lab/DESIGN.md` and `lab/DESIGN_3D.md`.
