# Visual Engine 2.0 pilot: earlier measurements (22 Dec 2026)

These figures were recorded by the pilot's authors from a temporary combined build, not from a committed revision, on a
machine that is not recorded here, before the review fixes. They are kept for history only and are superseded for any
decision by `timing.md` in this folder, which names the commit it measured. Two statements here were found wrong or
unsupported on review: the "about 80 FPS" baseline compares the bench with a modal viewer that skips the bench picture,
and the boundary check named in the third bullet is not a committed file.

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
