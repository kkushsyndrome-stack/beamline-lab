# Beamline Lab Studio on Windows

Studio is the standalone Windows x64 edition. The installer and the portable
folder include an Electron runtime, the pinned Babylon.js renderer, local fonts,
the teaching engine, the complete question bank and the lesson material. A
learner needs neither a separate browser nor a development environment.

## Open Studio

Run `Beamline-Lab-Studio-Setup.exe` to install for the current Windows account.
The Start menu entry runs the application directly. To use the portable build,
keep the entire `win-unpacked` folder together and open `Beamline Lab Studio.exe`.
This build is unsigned. Keep a trusted copy of the installer and compare its
SHA-256 with the build output.

Home lets you preview eight scenes before opening one. Labs searches sections
and set-ups. Study and Practice open the syllabus and question bank. Use
**Settings and help → Save or load progress** to bring in a file exported by the
browser edition. Back up the current profile before replacing it.

Both desktop launch methods use the Windows user's Studio profile. The older
launcher and a browser have separate storage. Uninstalling Studio keeps this
profile. See [setup and rollback](../installer/desktop/README.md) and
[the user guide](../../docs/USER_GUIDE.md) for details.

### Explore the treatment room

Select **Explain** for the beam, moving leaves and field comparison. The angle and margin
controls change a preview. The three **Listen** recordings, captions, room surfaces and models
are included in the application. [Live voice](VOICE.md) is a separate, optional paid service
that requires a dedicated key and confirmation. The installed guide is `Voice guide.txt`.

## Build the application

Run from this directory on Windows x64 with Node.js 24, npm and Windows PowerShell.
The setup builder uses the Windows .NET Framework compiler. The development
machine needs to fetch the packages and runtime once, or have them cached.

```powershell
npm ci
node node_modules/electron/install.js
node assemble.mjs
node package.mjs
```

The application and installer are written to `../dist/studio` with
`build.json` and `SHA256SUMS.txt`. Use `node package.mjs --portable` for the
application alone. The packaging command refuses to replace an existing build.
Choose a new empty folder for each subsequent build.

```powershell
$env:BL_STUDIO_OUT = Join-Path (Get-Location) '..\local\desktop\build-2'
node package.mjs
```

The teaching version comes from `../VERSION`. The installer identifies each
build separately by its payload manifest. No command above publishes a release.

## How the desktop edition works

- `assemble.mjs` builds the same teaching sources used by the single-file
  edition, verifies the renderer against its pinned checksum and separates
  scripts, styles, fonts and artwork. The worker receives the original teaching
  engine source. The desktop interface loads before application startup.
- `main.cjs` serves the verified local files through `beamline://studio/`.
  The isolated, sandboxed renderer has no Node API. A small preload bridge
  requests exports through the Windows save dialog. Only confirmed HTTPS
  references may be opened outside the program.
- `package.mjs` checks the contents of the ASAR archive, records its header
  hash in the executable, sets the runtime fuses, includes licence notices
  and invokes the [setup builder](../installer/desktop/README.md).
- Babylon.js supplies lighting, equipment surfaces and scene context. The
  shared renderer keeps the camera, model coordinates, image values and
  quantitative overlays. The geometry surface pass reads the existing depth,
  part and cut arrays. X-ray and slice views retain their analytical display.
- `test/art.mjs --save` captures launcher artwork directly from the running
  scenes. `node test/icon.mjs` builds the Windows icon from the vector mark.
  These are deliberate asset updates. Routine builds use the checked-in files.
- `art/room_detail.py` builds the local fittings in Blender. `art/cart.mjs` converts
  the fixed source model into a static mesh and texture. The decorative parts are
  excluded from picking, beam projection and clearance calculations. The room keeps
  its original floor and wall geometry for the laser intersections. See the
  [material credits](../../THIRD_PARTY_NOTICES.md#treatment-room-materials).
- The optional tutor connects from the host after consent and a held Talk press.
  `node build-voice-client.mjs --check` verifies the bundled transport against the
  lockfile dependencies. No Node modules are loaded from a learner's computer.

## Run the checks

`node ../tools/t_desktop_bundle.mjs` rebuilds and checks the offline resources
without installing Electron. `node ../tools/t_desktop_geometry.mjs` compares
96 combinations against the original analytical buffers with zero tolerance.
For the browser regression group, build the browser edition with
`node ../build.mjs` and run `node ../tools/browser_tests.mjs studio`.

After building Studio, the following checks launch the actual packaged
application offscreen in fresh, isolated profiles. The progress test also
needs Edge or Chrome to create an earlier-edition progress file. Recording
checks use FFmpeg and ffprobe to decode frames and check motion.

```powershell
$env:BL_STUDIO_EXE = (Resolve-Path '../dist/studio/win-unpacked/Beamline Lab Studio.exe').Path
node test/navigation.mjs
node test/catalogue.mjs
node test/controls.mjs
node test/scenes.mjs
node test/scenes.mjs --off
node test/geometry.mjs
node test/geometry.mjs --off
node test/study.mjs
node test/progress.mjs
node test/recordings.mjs
node test/recordings.mjs --software
node test/exports.mjs
node test/room-detail.mjs
node test/room-detail.mjs --software
node test/leaves.mjs
node test/leaves.mjs --off
node test/explain.mjs
node test/explain.mjs --small --off
node test/tutor.mjs
node test/voice-device.mjs
```

The `--off` tests explicitly deny WebGL context creation before the program
starts. The exports test uses an instrumented copy of the assembled app,
substituting a chooser to exercise real saves, cancellations and write failures
without opening a system dialog. The progress test uses synthetic data and
intercepts the clipboard. Evidence goes under `../local/desktop`.
The tutor tests use isolated copies with simulated consent, audio devices
and service responses. The device test exercises the packaged WebSocket
client against a loopback server with a silent test input. The checks
do not use a live API account or a physical microphone.

```powershell
$setup = (Resolve-Path '../dist/studio/Beamline-Lab-Studio-Setup.exe').Path
.\test\wizard.ps1 -Setup $setup
..\tools\t_desktop_setup.ps1 -Setup $setup
.\test\upgrade.ps1 -PreviousSetup $setup
```

For a two-build check, pass the earlier base installer to `-PreviousSetup` and
the newer installer to `-NewSetup`. The isolated test verifies the active
program, profile persistence, rollback, reinstallation and removal. It uses
a marked test root and substitutes local integration files for real Windows
registration and shortcuts. The wizard test renders the actual compiled form
at several display scales without changing the desktop settings.
