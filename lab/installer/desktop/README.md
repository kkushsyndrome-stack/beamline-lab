# Beamline Lab Studio desktop setup

Private Windows x64 desktop build; no publishing steps. Uses the Windows .NET Framework compiler, WinForms and ZIP support already on the machine. It never requests administrator rights or downloads dependencies.

Build with absolute paths (the output must not exist):

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File lab/installer/desktop/build.ps1 -Source "C:\absolute\portable-folder" -Output "C:\absolute\BeamlineLabStudio-Setup.exe" -Icon "C:\absolute\studio.ico" -Artwork "C:\absolute\room.png"
```

The portable folder must contain `Beamline Lab Studio.exe`. Icon and artwork are optional. Artwork occupies a cropped 330 × 260 region; use a landscape PNG without embedded text. Runtime imagery and profile configuration belong to the portable application. The installer does not read or alter the older Beamline Lab application or profile.

The spacious graphical wizard installs into `%LOCALAPPDATA%\Programs\Beamline Lab Studio`, creates a Start menu shortcut and an optional desktop shortcut, and adds a per-user Settings → Apps uninstall entry. The app starts directly, without a command window. The application retains its separate `%APPDATA%\Beamline Lab Studio` learning profile. Setup does not inspect, migrate or remove that profile.

Each payload is stored in `versions\<SHA256 of payload manifest>`. The manifest includes `studio-installer.identity`, a stable fingerprint of the installer/helper sources, build script, application manifest and teaching version. Helper fixes therefore create a new version even when application bytes are unchanged; identical sources and payload remain the same identity across build paths. Setup validates its embedded ZIP hash, every payload file hash, relative paths and duplicate entries. It rejects links. New payloads are extracted into private staging folders before the active pointer changes atomically. Earlier payloads remain for rollback. Running Studio must be closed before changing the installation. `/rollback` opens a restore wizard; `/quiet /rollback` performs the same operation without UI. Rollback verifies the previous payload before activation. The teaching version comes from `lab/VERSION`; the label explicitly calls it a desktop build.

Uninstall removes only matching tracked files and its own shortcut/registry entries. Changed and untracked files remain. A malformed manifest or unrelated existing installation folder is refused. Unknown directories are never recursively removed. Settings uses a small resource-free uninstaller (under 64KB). Uninstall completes synchronously, including quiet mode. Windows keeps the running uninstaller mapped, so only that tiny executable and its verification metadata remain; running the original setup with /uninstall cleans those remnants, and a subsequent installation safely removes them before reinstalling. No full-size setup is copied to temporary storage. Retained modified files can require manual review before installing the same payload again.

For isolated regression checks:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File lab/tools/t_desktop_setup.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File lab/tools/t_desktop_setup.ps1 -Setup "C:\absolute\BeamlineLabStudio-Setup.exe"
```

The second form verifies a byte-identical copy of the actual setup through install, repeat install and uninstall, followed by fixture tests. Neither form runs the app or changes real shortcuts, registry entries or profiles. Isolated tests exercise the production shortcut implementation inside scratch and record registration values in a scratch text file instead of the Windows registry. They preserve evidence in a fresh ignored `lab/local/desktop/setup/run-<GUID>` directory. No cleanup is performed on earlier test workspaces.

Manual test setup must be copied directly into a fresh `lab/local/desktop/setup/run-<32 lowercase hex>` folder. Create `.studio-test-workspace` containing exactly `Beamline Lab Studio isolated test workspace v1` (no trailing newline). Invoke the copied setup with `/quiet /test-root "<workspace>\install-<32 lowercase hex>"`. The root must initially be absent; later operations require the installer's exact ownership marker. Test roots outside this structure, network paths, linked paths and pre-existing unrelated folders are refused. `/fail-before-activate` is available only in this mode. Test mode creates shortcuts only in a sibling scratch integration directory, and creates no real registry entries. The executable embeds no local workspace path.

Checksums detect accidental corruption; they do not establish publisher authenticity. This local build is unsigned and Windows may display its usual unknown-publisher warning. Signing and public distribution are separate actions. The installer can roll back package activation and restore known integration, but cannot promise filesystem recovery after power loss or external interference; version folders are intentionally retained.
