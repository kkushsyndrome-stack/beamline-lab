# Beamline Lab

A teaching simulator and study platform for medical physics trainees on the radiation oncology (ROMP), diagnostic
imaging (DIMP) and health physics pathways: Monte Carlo and analytic simulators, 3D views, guided tutorials, missions
and an exam-style question bank with worked solutions. It runs offline from a single file, and nothing a trainee does
leaves the computer.

Open source and not for profit, copyright © 2026 Marchant Van der Walt and Ariadne Brodmann; see
[Licence](#licence) and [AUTHORS.md](AUTHORS.md). Beamline Lab is not a medical device and is not for clinical use.

For users and educators: [docs/USER_GUIDE.md](docs/USER_GUIDE.md) and
[docs/EDUCATOR_GUIDE.md](docs/EDUCATOR_GUIDE.md).

## Install on Windows

Run `BeamlineLab-Setup-3.0.2.exe` (build it as below). Setup shows the licence for information, installs for the current Windows user
without administrator rights, adds Start menu and desktop shortcuts, and appears in Settings > Apps for removal.
Beamline Lab opens in its own window (Microsoft Edge app mode) and keeps the trainee's progress in its own profile;
on a computer without Edge it opens in the default browser.

## Build

Requires Node 20 or later; there are no packages to install.

```
cd lab
node build.mjs              # writes Beamline-Lab-desktop.html (opens in any modern browser) and preview.html
node tools/run_tests.mjs           # every section test, the question bank and the page check (strict cross-links): about 14 minutes
node tools/run_tests.mjs --full    # the same plus the three physics suites and the skin check: more than 21 minutes
                                   # (the runner builds first; add --no-build to skip that)
node tools/t_release.mjs           # one version everywhere, nothing loaded from the network, release checksums
node tools/t_benchmarks.mjs        # the benchmark registry behind the Validation centre
```

The Windows setup program uses the C# compiler that ships with Windows (.NET Framework 4); nothing is downloaded:

```
cd lab
powershell -NoProfile -ExecutionPolicy Bypass -File installer\make-installer.ps1
```

It writes `lab/dist/BeamlineLab-Setup-3.0.2.exe` and prints its SHA-256.

## Layout

| Folder | Contents |
|---|---|
| `lab/src` | core, design system (`ui.js`), 3D kit (`gl.js`), simulators (`mods`), lessons and tutorials (`content`), fonts |
| `lab/bank` | question bank |
| `lab/tools` | tests, the page check (`smoke.mjs`) and the browser layout audit (`ui_audit.js`) |
| `lab/installer` | Windows setup program and launcher |
| `lab/DEV.md`, `DESIGN.md`, `DESIGN_3D.md` | developer guide, design system, 3D kit |
| `research_notes` | curriculum coverage tables that the tests read |

## Licence

- The code is licensed under the MIT licence: see [LICENSE](LICENSE).
- The teaching content (lessons, tutorials and practicals in `lab/src/content`, and questions in `lab/bank`) is licensed
  under CC BY 4.0: see [LICENSE-CONTENT.md](LICENSE-CONTENT.md).
- The fonts keep their own SIL Open Font License 1.1 (`lab/src/fonts/README.txt`).
- Third-party data, such as the NIST X-ray attenuation tables, is not covered by these licences.

Beamline Lab is a teaching program. It is not a medical device and it is not for clinical use.

Third-party notices (fonts, published data, trademarks): [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
