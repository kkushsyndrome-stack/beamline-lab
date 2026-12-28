# Third-party notices

## Windows desktop runtime

The Windows x64 distribution bundles [Electron](https://github.com/electron/electron) 45.8.2.
The runtime's MIT licence is supplied as `LICENSE` beside the executable. See
`LICENSES.chromium.html` in that folder for Chromium and included third-party software.
The `licenses` folder contains the Beamline Lab code and content licences, font licences and
Studio renderer notices. The browser edition does not distribute Electron.

The optional desktop voice connection uses the client from [ws](https://github.com/websockets/ws)
8.23.4. Its [MIT licence](lab/desktop/LICENSE.ws.txt) is included in the client and as
`licenses/LICENSE.ws.txt` in the Windows distribution.

## Treatment room materials

The Windows treatment room uses four [CC0 assets from Poly Haven](https://polyhaven.com/license).
Each is stored locally. The room also appears in the launcher and installer artwork.

| Asset | Author | Use |
|---|---|---|
| [Terrazzo Tiles](https://polyhaven.com/a/terrazzo_tiles) | Amal Kumar | Floor colour, normals and surface response |
| [White Oak Veneer](https://polyhaven.com/a/white_oak_veneer) | Jenelle van Heerden | Wall slats |
| [Studio Small 09](https://polyhaven.com/a/studio_small_09) | Sergej Majboroda | Reflections on the equipment |
| [Qwantani Dusk 1](https://polyhaven.com/a/qwantani_dusk_1) | Greg Zaal and Jarod Guest | Framed panorama |

The two environments are resized WebP copies. The floor and wood maps are tiled and
tinted in the scene. The panorama is cropped in the wall material.

## Studio renderer

Studio uses a selective browser bundle of [Babylon.js](https://github.com/BabylonJS/Babylon.js)
(`@babylonjs/core` 9.40.0), copyright 2023 The Babylon.js team.
The [Apache License 2.0](lab/vendor/studio/LICENSE.babylon.txt) and
[upstream notices](lab/vendor/studio/NOTICE.babylon.txt) accompany the bundle.
The page includes both texts and the [esbuild licence](lab/vendor/studio/LICENSE.esbuild.txt).
Open **About** in the program to read them offline.

The [bundle recipe](lab/vendor/studio/README.md) lists the selected modules and build tool.
The upstream source is bundled and minified. Beamline Lab supplies its own scenes and controls.

## Fonts

The fonts below are embedded in the program by the build (files in `lab/src/fonts`, unchanged WOFF2 subsets as served
by Google Fonts). They are licensed under the SIL Open Font License, Version 1.1 (https://openfontlicense.org), not
under this repository's licences.

| Font | Copyright |
|---|---|
| Barlow Semi Condensed | Copyright 2017 The Barlow Project Authors (https://github.com/jpt/barlow) |
| IBM Plex Sans | Copyright 2019 IBM Corp. |
| IBM Plex Mono | Copyright 2017 IBM Corp. |

The full text of the SIL Open Font License 1.1, with each font's copyright notice, is in `lab/src/fonts/OFL.txt` and is installed with the program.

## NIST X-ray attenuation data

The X-ray mass attenuation and mass energy-absorption coefficients that the program uses come from NIST: J. H. Hubbell
and S. M. Seltzer, X-Ray Mass Attenuation Coefficients, NIST Standard Reference Database 126.

NIST asserts copyright in its Standard Reference Data and reserves the right to charge for it. Permission to
redistribute these data has not been sought. The data are therefore not covered by this repository's licences (MIT for the
code, CC BY 4.0 for the teaching content), and anyone who reuses or redistributes them must check NIST's terms
themselves.

## NIST XCOM photon cross-section data

The coherent (Rayleigh) and incoherent cross-sections per element that the engine embeds (`lab/src/engine.js`, tables
COH and INCOH) come from the NIST XCOM element tables (physics.nist.gov/cgi-bin/Xcom/xcom3_1), read on 14 December 2026
(run file `lab/validation/runs/2026-12-14/xcom/xcom_elements.txt`; the result page printed no version).

Read on 23 December 2026 from the same pages: one total for copper at 12.25 keV (`lab/src/engine.js`, `muMore`) and the
coherent and incoherent cross-sections of tin and beryllium (`lab/src/mods/kv.js`). Two run files hold further XCOM values
that only the tests and checks use: `lab/validation/runs/2026-12-23/mu_between/xcom_between.txt` (22 elements, read on
23 December 2026) and `xcom_blind.txt` in the same folder (read on 24 December 2026).

As for the X-ray attenuation data above, NIST asserts copyright in its Standard Reference Data and permission to
redistribute these data has not been sought. The data are therefore not covered by this repository's licences, and
anyone who reuses or redistributes them must check NIST's terms themselves.

## Other published data

Beam data and other physical constants come from published, cited sources, such as peer-reviewed commissioning papers.
Each value is cited where it is used and in the program's reading list. Those sources keep their own terms.

## Trademarks

Varian, TrueBeam, Halcyon and Clinac are trademarks of Varian Medical Systems; Elekta, Versa HD and Unity are trademarks
of Elekta AB. They are used only to identify the machines whose published data the teaching models are matched to. The
program is not affiliated with, endorsed by or sponsored by these companies, and its numbers are not the
manufacturers' data.
