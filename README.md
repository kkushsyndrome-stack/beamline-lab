# Beamline Lab

A teaching simulator and study platform for medical physics trainees on the radiation oncology (ROMP), diagnostic
imaging (DIMP) and health physics pathways: Monte Carlo and analytic simulators, 3D views, guided tutorials, missions
and an exam-style question bank with worked solutions. It runs offline from a single file, and nothing a trainee does
leaves the computer.

Proprietary software, copyright © 2026 Marchant Van der Walt and Ariadne Brodmann; see [LICENSE](LICENSE) and
[AUTHORS.md](AUTHORS.md). Educational use only; not for clinical use.

## Install on Windows

Run `BeamlineLab-Setup-2.0.exe` (build it as below). Setup shows the licence, installs for the current Windows user
without administrator rights, adds Start menu and desktop shortcuts, and appears in Settings > Apps for removal.
Beamline Lab opens in its own window (Microsoft Edge app mode) and keeps the trainee's progress in its own profile;
on a computer without Edge it opens in the default browser.

## Build

Requires Node 20 or later; there are no packages to install.

```
cd lab
node build.mjs              # writes Beamline-Lab-desktop.html (opens in any modern browser) and preview.html
node tools/run_tests.mjs    # every test, about 15 minutes
```

The Windows setup program uses the C# compiler that ships with Windows (.NET Framework 4); nothing is downloaded:

```
cd lab
powershell -NoProfile -ExecutionPolicy Bypass -File installer\make-installer.ps1
```

It writes `lab/dist/BeamlineLab-Setup-2.0.exe` and prints its SHA-256.

## Layout

| Folder | Contents |
|---|---|
| `lab/src` | core, design system (`ui.js`), 3D kit (`gl.js`), simulators (`mods`), lessons and tutorials (`content`), fonts |
| `lab/bank` | question bank |
| `lab/tools` | tests, the page check (`smoke.mjs`) and the browser layout audit (`ui_audit.js`) |
| `lab/installer` | Windows setup program and launcher |
| `lab/DEV.md`, `DESIGN.md`, `DESIGN_3D.md` | developer guide, design system, 3D kit |
| `research_notes` | curriculum coverage tables that the tests read |

Third-party notices (fonts, published data, trademarks): [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
