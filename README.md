# Beamline Lab

A teaching simulator and study platform for medical physics trainees on the radiation oncology (ROMP), diagnostic
imaging (DIMP) and health physics pathways: Monte Carlo and analytic simulators on one workbench frame, 3D views,
lessons with 170 lit figures that the program computes from its own models, guided tutorials, missions and an exam-style
question bank with worked solutions. It runs offline from a single file, and nothing a trainee does leaves the computer.
The changelog lists the numbers and facts that were corrected since 3.0.2.

Open source and not for profit, copyright © 2026 Marchant Van der Walt and Ariadne Brodmann; see
[Licence](#licence) and [AUTHORS.md](AUTHORS.md). Beamline Lab is not a medical device and is not for clinical use.

For users and educators: [docs/USER_GUIDE.md](docs/USER_GUIDE.md) and
[docs/EDUCATOR_GUIDE.md](docs/EDUCATOR_GUIDE.md).

## Studio views

Press **Ctrl+K** and search for **Studio** to jump straight to any of the four views.
Turn the treatment gantry, look through a CT scanner or follow particles into water with Studio lighting.
The **Studio** button switches back to Classic in place. In the water tank, open **Detector** and select
**Explore the sensitive volume** to see exactly where the detector samples. All four views work from the
offline page. See the [view controls](docs/USER_GUIDE.md#studio-views).

## Install on Windows

Run the setup file, `BeamlineLab-Setup-` followed by the version number and `.exe` (build it as below). Setup shows the licence for information, installs for the current Windows user
without administrator rights, adds Start menu and desktop shortcuts, and appears in Settings > Apps for removal.
Beamline Lab opens in its own window (Microsoft Edge app mode) and keeps the trainee's progress in its own profile;
on a computer without Edge it opens in the default browser.

## Build

The application build needs Node 20 or later. It uses the pinned Studio bundle already in the repository.

```
cd lab
node build.mjs              # writes Beamline-Lab-desktop.html (opens in any modern browser) and preview.html
node tools/run_tests.mjs           # every test, the question bank and the page check (strict cross-links)
node tools/run_tests.mjs --full    # the same plus the three physics suites
                                   # (the runner builds first; add --no-build to skip that)
                                   # the browser tests need Edge or Chrome and are skipped with a note without one
node tools/t_v4_pages.mjs --all    # the page test: every section and a sample of set-ups, at five window sizes in a real
                                   # browser (without --all, 12 routes)
node tools/t_release.mjs           # one version everywhere, nothing loaded from the network, release checksums
node tools/t_studio_assets.mjs     # verify the offline renderer and its notices in both pages
node tools/browser_tests.mjs studio # exercise all four Studio views in Edge or Chrome
node tools/t_benchmarks.mjs        # the benchmark registry behind the Validation centre
```

The Windows setup program uses the C# compiler that ships with Windows (.NET Framework 4); nothing is downloaded:

```
cd lab
powershell -NoProfile -ExecutionPolicy Bypass -File installer\make-installer.ps1
```

It writes the setup file to `lab/dist/` and prints its SHA-256.

## Layout

| Folder | Contents |
|---|---|
| `lab/src` | core, design system (`ui.js`), 3D kit (`gl.js`), simulators and shell parts (`mods`), lessons and tutorials (`content`), fonts |
| `lab/vendor/studio` | selective Babylon.js bundle, licences and instructions for rebuilding the bundle |
| `lab/src/styles` | the style sheets, joined in name order; `00-tokens.css` holds every design token |
| `lab/bank` | question bank |
| `lab/tools` | tests, the page check (`smoke.mjs`), the browser page test (`t_v4_pages.mjs`) and the layout audit (`ui_audit.js`) |
| `lab/installer` | Windows setup program and launcher |
| `lab/DEV.md`, `DESIGN.md`, `DESIGN_3D.md` | developer guide, design system, 3D kit |
| `research_notes` | curriculum coverage tables that the tests read |

## Licence

- The code is licensed under the MIT licence: see [LICENSE](LICENSE).
- The teaching content (lessons, tutorials and practicals in `lab/src/content`, and questions in `lab/bank`) is licensed
  under CC BY 4.0: see [LICENSE-CONTENT.md](LICENSE-CONTENT.md).
- The fonts keep their own SIL Open Font License 1.1 (`lab/src/fonts/README.txt`).
- The bundled Babylon.js renderer keeps its Apache License 2.0. See [its licence and notices](THIRD_PARTY_NOTICES.md#studio-renderer).
- Third-party data, such as the NIST X-ray attenuation tables, is not covered by these licences.

Beamline Lab is a teaching program. It is not a medical device and it is not for clinical use.

See [third-party notices](THIRD_PARTY_NOTICES.md) for the renderer, fonts, published data and trademarks.
