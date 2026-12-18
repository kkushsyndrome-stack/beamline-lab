# Visual Engine 2.0 · particle transport pilot

The pilot is based on release 3.0.2, ee1bd5368f5777696bbd74c592645b398c0ae2da. It is an offline teaching preview and is unsuitable for clinical use.

## Using the pilot

Open the desktop build. In Physics lab → Bench choose A shower in lead, Orbits in vacuum or The electron return effect. Enable Tracks and run a measurement or let the live preview collect some traces. Select History replay. For electron return use the 1.5 T variant. The local inspection shortcut opens the lead shower directly when live sampling is available.

Press Play, drag the scrubber, or use the arrow keys to examine an exact segment. Use Home and End on the stage. The ring is the recorded endpoint. Its arrow gives the segment direction. A zero-length step has no arrow. History numbers refer to the bench count at capture. The most visually informative trace is selected initially, favouring multiple species in lead and electron segments in air for the cavity. This teaching selection favours visible effects and can bias a statistical sample. The list includes only main-thread histories with trace callbacks. No worker traces, ancestry, collision types, depth or times are inferred. Dose and the original exports remain on the bench. The underlying measurement or live preview can continue during replay.

Educational labels materials and explains the scene. Scientific draws the plane with axes and no glow. Cinematic uses a soft halo only on paths. Economy, High and Ultra change render resolution independently. Both WebGL 2 and Canvas 2D use the same recorded samples. The collector keeps up to 24 histories for the shower or orbits and 1,024 for the cavity, with a 240,000-segment budget. A history that cannot fit is discarded in full and signalled. Resetting counts, source changes, geometry edits and navigation invalidate the recording.

## Developer evidence

From `lab`, run `node build.mjs`, `node tools/t_visual_replay.mjs`, `node tools/t_visual_parity.mjs`, `node tools/t_benchmarks.mjs` and `node tools/smoke.mjs`. The separate field module supplies `t_visual_field.mjs` in the combined preview. For the paired browser tests, first copy the desktop build of the unmodified baseline to `local/visual-v2/baseline.html`. Run `node tools/visual_browser.mjs before shots`, then repeat with `after shots`, `before timing` and `after timing`. Each run uses a temporary browser profile. Keep hardware and browser version fixed. See `lab/DEV.md`, `DESIGN.md`, `DESIGN_3D.md`, `docs/PROJECT_EXCELLENCE.md` WP6, `docs/REFERENCE_RUNS.md` and the validation registry.

- Seed 9, Node 24.19.0, 12 shower, four orbits in each direction, 96 electron return histories. The 45,172 ordered segments, tallies, geometry, dose arrays, counts and four following draws agreed exactly with baseline. Original engine SHA-256 BC53329CDF408C802751B3A513CC7EABCE92C25EF0AB2BBC48F81494BDB57785. Registry SHA-256 95BBEF0EE1A8FD8273B630B68FBCF3C26F155FADDAC38E66D37ED8B849454B0D.
- The unchanged test_engine, test_lab and test_levels suites passed. The 20 MeV R50 case gave 8.521 cm against 8.451 cm. The coherent-only 2000 MeV case escaped with all 2000 MeV. No tolerances changed. The initial isolated smoke command omitted the common reference catalogue, producing 29 unresolved references. Including content/00_refs.js passed all 58 focused routes. The complete combined build opened all 789 routes with strict links. No installer was built or released.
- The independent boundary check remains red. A 3 MeV electron launched at (20,12.5) cm in vacuum has first nonzero-length dy = +0.00741352916 cm for +0.5 T and zero for −0.5 T. The first turning step then has negative dy. At y = 12.6 cm the first chords mirror. The check ran directly against the original commit. The viewer draws the reported endpoints unchanged. The companion field tests also cover the first turning chord and the analytic cases. They do not resolve this separate gate.
- In Chrome 159, the 1440 × 960 and 375 × 812 paired captures matched the deposited-energy and dose-colour buffers byte for byte. Five endpoint positions per case gave a maximum error of 0.196 CSS px rounded up, within one pixel. Tested real keyboard input, pause, filtering, independent quality, forced Canvas fallback, reduced motion and context recovery.
- For timing, two real main-thread histories per animation callback, no workers, 2.5 s warm-up and three 30 s runs per case. No screenshots during measurement. The 1920 × 1080 viewport contains a 1372 × 672 replay buffer at High. Browser callback intervals and synchronous draw submission costs are separate from GPU completion. The first version had orbit p95 intervals of 20.7, 20.6 and 17.6 ms. Removing the obscured bench composite and backdrop blur reduced the work. The following measurements use the temporary combined build. Visual smoothness under arbitrary simulation loads is unverified.

| Case | Baseline FPS | Combined preview FPS | Baseline p95 ms | Preview p95 ms |
|---|---|---|---|---|
| Shower | 79.55, 84.70, 83.70 | 143.87, 143.84, 143.74 | 14.6, 13.7, 14.3 | 7.1, 7.1, 7.1 |
| Orbits | 85.05, 78.26, 76.63 | 143.91, 143.94, 143.84 | 13.9, 18.0, 18.2 | 7.0, 7.1, 7.1 |

The inspection build pairs the independent field module with the viewer in a disposable directory. A standalone build has a simple glyph fallback. Cross-review and branch integration remain separate.
