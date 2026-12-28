param([string]$Setup)
$ErrorActionPreference='Stop'
$lab=Split-Path $PSScriptRoot -Parent
$workspace=Join-Path $lab ('local\desktop\setup\run-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $workspace | Out-Null
[IO.File]::WriteAllText((Join-Path $workspace '.studio-test-workspace'),'Beamline Lab Studio isolated test workspace v1')
$checks=0
function Assert([bool]$condition,[string]$description) { if(-not $condition) { throw "FAIL: $description" }; $script:checks++; Write-Output "PASS $description" }
function Invoke-Setup([string]$exe,[string]$root,[string]$extra='',[int]$expected=0) {
  $p=Start-Process -FilePath $exe -ArgumentList ('/quiet /test-root "'+$root+'" '+$extra) -PassThru -WindowStyle Hidden
  if(-not $p.WaitForExit(600000)) { throw 'Setup timed out after ten minutes.' }; $p.Refresh()
  Assert ($p.ExitCode -eq $expected) "exit $expected for $extra"
}
function New-Fixture([string]$name,[string]$content) {
  $source=Join-Path $workspace ('source-'+$name); New-Item -ItemType Directory -Path (Join-Path $source 'resources') -Force | Out-Null
  [IO.File]::WriteAllText((Join-Path $source 'Beamline Lab Studio.exe'),'isolated installer fixture '+$content)
  [IO.File]::WriteAllText((Join-Path $source 'resources\lesson.txt'),$content)
  $output=Join-Path $workspace ($name+'.exe')
  $build=& (Join-Path $lab 'installer\desktop\build.ps1') -Source $source -Output $output
  return $build
}
$reg='HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\BeamlineLabStudio'
$regBefore=if(Test-Path $reg) { (Get-ItemProperty $reg | Out-String) } else { 'ABSENT' }
$shortcutPaths=@((Join-Path ([Environment]::GetFolderPath('Programs')) 'Beamline Lab Studio.lnk'),(Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) 'Beamline Lab Studio.lnk'))
$shortcutBefore=@(foreach($path in $shortcutPaths) { if(Test-Path -LiteralPath $path) {(Get-FileHash -LiteralPath $path).Hash} else {'ABSENT'} })
if($Setup) {
  if(-not [IO.Path]::IsPathRooted($Setup)) { throw 'Setup must be an absolute path.' }
  $copy=Join-Path $workspace 'actual-setup.exe'; Copy-Item -LiteralPath $Setup -Destination $copy
  Assert ((Get-FileHash -LiteralPath $copy).Hash -eq (Get-FileHash -LiteralPath $Setup).Hash) 'real setup copied byte-for-byte'
  $root=Join-Path $workspace ('install-'+[guid]::NewGuid().ToString('N'))
  Invoke-Setup $copy $root
  $active=(Get-Content -LiteralPath (Join-Path $root 'active.txt') -Raw).Trim()
  Assert (Test-Path -LiteralPath (Join-Path $root "versions\$active\Beamline Lab Studio.exe")) 'real payload main executable installed'
  Invoke-Setup $copy $root
  Invoke-Setup $copy $root '/uninstall'
  Assert (-not (Test-Path -LiteralPath $root)) 'real unchanged payload uninstalled completely'
}
$a=New-Fixture 'a' 'first'; $b=New-Fixture 'b' 'second'; $c=New-Fixture 'c' 'third'
$same=New-Fixture 'same-at-another-path' 'first'
Assert ($same.PayloadId -eq $a.PayloadId) 'identical payload and installer sources have stable identity across paths'
$root=Join-Path $workspace ('install-'+[guid]::NewGuid().ToString('N'))
Invoke-Setup $a.Output $root
Assert ((Get-Content -Raw (Join-Path $root 'active.txt')).Trim() -eq $a.PayloadId) 'first version activated'
Invoke-Setup $a.Output $root
Assert ((Get-Content -Raw (Join-Path $root 'active.txt')).Trim() -eq $a.PayloadId) 'identical setup bytes reinstall without changing version'
[IO.Directory]::CreateDirectory((Join-Path $root 'profile')) | Out-Null
[IO.File]::WriteAllText((Join-Path $root 'profile\progress.json'),'keep learning progress')
Invoke-Setup $b.Output $root
Assert ((Get-Content -Raw (Join-Path $root 'active.txt')).Trim() -eq $b.PayloadId) 'upgrade activated'
Assert ((Get-Content -Raw (Join-Path $root 'previous.txt')).Trim() -eq $a.PayloadId) 'previous version recorded'
Invoke-Setup $c.Output $root '/fail-before-activate' 2
Assert ((Get-Content -Raw (Join-Path $root 'active.txt')).Trim() -eq $b.PayloadId) 'interrupted activation leaves current version unchanged'
Assert (-not (Test-Path -LiteralPath (Join-Path $root ('versions\'+$c.PayloadId)))) 'interrupted payload removed safely'
Assert (@(Get-ChildItem -LiteralPath $root -Filter 'stage-*').Count -eq 0) 'private staging removed'
Invoke-Setup $b.Output $root '/rollback'
Assert ((Get-Content -Raw (Join-Path $root 'active.txt')).Trim() -eq $a.PayloadId) 'rollback restored prior version'
$changed=Join-Path $root ('versions\'+$a.PayloadId+'\resources\lesson.txt')
[IO.File]::WriteAllText($changed,'user changed this')
Invoke-Setup $b.Output $root '/rollback'
Invoke-Setup $b.Output $root '/rollback' 2
Assert ((Get-Content -Raw (Join-Path $root 'active.txt')).Trim() -eq $b.PayloadId) 'rollback refuses changed files without changing active version'
$unknown=Join-Path $root ('versions\'+$b.PayloadId+'\user-note.txt'); [IO.File]::WriteAllText($unknown,'keep me')
Invoke-Setup $b.Output $root '/uninstall'
Assert ((Get-Content -Raw $changed) -eq 'user changed this') 'uninstall retains changed payload file'
Assert ((Get-Content -Raw $unknown) -eq 'keep me') 'uninstall retains unknown file'
Assert ((Get-Content -Raw (Join-Path $root 'profile\progress.json')) -eq 'keep learning progress') 'uninstall retains profile fixture'
Assert (-not (Test-Path -LiteralPath (Join-Path $root 'active.txt'))) 'uninstall deactivates removed application'
$existing=Join-Path $workspace ('install-'+[guid]::NewGuid().ToString('N')); New-Item -ItemType Directory -Path $existing | Out-Null
[IO.File]::WriteAllText((Join-Path $existing 'sentinel'),'untouched')
Invoke-Setup $a.Output $existing '' 2
Assert ((Get-Content -Raw (Join-Path $existing 'sentinel')) -eq 'untouched') 'pre-existing unrelated folder untouched'
$traversal=Join-Path $workspace ('install-'+[guid]::NewGuid().ToString('N')); Invoke-Setup $a.Output $traversal
$record=Join-Path $traversal ('versions\'+$a.PayloadId+'\studio-files.txt')
[IO.File]::AppendAllText($record,('0'*64)+"`t../../sentinel`n")
Invoke-Setup $a.Output $traversal '/uninstall' 2
Assert (Test-Path -LiteralPath (Join-Path $traversal ('versions\'+$a.PayloadId+'\Beamline Lab Studio.exe'))) 'traversal metadata rejected before any file deletion'
Invoke-Setup $a.Output (Join-Path $workspace '..\install-outside') '' 2
# A ZIP with a traversal entry must be rejected during extraction even when its
# overall ZIP hash matches the executable's embedded expected hash.
$maliciousZip=Join-Path $workspace 'malicious.zip'
Add-Type -AssemblyName System.IO.Compression
$zip=[IO.Compression.ZipArchive]::new([IO.File]::Create($maliciousZip),[IO.Compression.ZipArchiveMode]::Create)
try {
  foreach($name in @('../../escape.txt','Beamline Lab Studio.exe','studio-installer.identity')) {
    $entry=$zip.CreateEntry($name); $writer=[IO.StreamWriter]::new($entry.Open()); $writer.Write('fixture'); $writer.Dispose()
  }
} finally { $zip.Dispose() }
$config=Get-Content -LiteralPath (Join-Path $a.BuildScratch 'Build.cs') -Raw
$config=[regex]::Replace($config,'ZipHash="[a-f0-9]+"',('ZipHash="'+(Get-FileHash -LiteralPath $maliciousZip).Hash.ToLowerInvariant()+'"'))
$maliciousConfig=Join-Path $workspace 'MaliciousBuild.cs'; [IO.File]::WriteAllText($maliciousConfig,$config)
$maliciousExe=Join-Path $workspace 'malicious.exe'
$csc=Join-Path $env:SystemRoot 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
& $csc /nologo /target:winexe /platform:x64 ('/out:'+$maliciousExe) /reference:System.Windows.Forms.dll /reference:System.Drawing.dll /reference:System.IO.Compression.dll /reference:System.IO.Compression.FileSystem.dll ('/resource:'+$maliciousZip+',payload.zip') ('/resource:'+(Join-Path $a.BuildScratch 'payload.txt')+',payload.txt') (Join-Path $lab 'installer\desktop\StudioSetup.cs') $maliciousConfig
if($LASTEXITCODE -ne 0) { throw 'Adversarial fixture compilation failed.' }
$maliciousRoot=Join-Path $workspace ('install-'+[guid]::NewGuid().ToString('N'))
Invoke-Setup $maliciousExe $maliciousRoot '' 2
Assert (-not (Test-Path -LiteralPath (Join-Path $workspace 'escape.txt'))) 'ZIP traversal cannot write outside staging'
Assert (@(Get-ChildItem -LiteralPath $maliciousRoot -Filter 'stage-*').Count -eq 0) 'rejected ZIP staging removed'
# Junction targets are existing sentinel folders; test mode must never follow them.
$junctionTarget=Join-Path $workspace 'junction-target'; New-Item -ItemType Directory -Path $junctionTarget | Out-Null
[IO.File]::WriteAllText((Join-Path $junctionTarget 'sentinel'),'junction untouched')
$junction=Join-Path $workspace ('install-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Junction -Path $junction -Target $junctionTarget | Out-Null
Invoke-Setup $a.Output $junction '' 2
Assert ((Get-Content -Raw (Join-Path $junctionTarget 'sentinel')) -eq 'junction untouched') 'junction install target untouched'
$handoffRoot=Join-Path $workspace ('install-'+[guid]::NewGuid().ToString('N')); Invoke-Setup $a.Output $handoffRoot
$installedSetup=Join-Path $handoffRoot ('versions\'+$a.PayloadId+'\studio-setup.exe')
Invoke-Setup $installedSetup $handoffRoot '/uninstall'
Assert (-not (Test-Path -LiteralPath (Join-Path $handoffRoot 'active.txt'))) 'installed quiet uninstaller returns after deactivation'
Assert ((Get-Item -LiteralPath $installedSetup).Length -lt 65536) 'running uninstaller residue is under 64KB'
Invoke-Setup $a.Output $handoffRoot
Assert (Test-Path -LiteralPath (Join-Path $handoffRoot 'active.txt')) 'same payload reinstalls after synchronous self uninstall'
Invoke-Setup $a.Output $handoffRoot '/uninstall'
Assert (-not (Test-Path -LiteralPath $handoffRoot)) 'external setup can clean the tiny uninstaller residue'
$repairRoot=Join-Path $workspace ('install-'+[guid]::NewGuid().ToString('N')); Invoke-Setup $a.Output $repairRoot
$empty=Join-Path $repairRoot ('versions\'+$a.PayloadId+'\my-empty-folder'); New-Item -ItemType Directory -Path $empty | Out-Null
$lockedPath=Join-Path $repairRoot ('versions\'+$a.PayloadId+'\resources\lesson.txt')
$lock=[IO.File]::Open($lockedPath,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::None)
try { Invoke-Setup $a.Output $repairRoot '/uninstall' 2 } finally { $lock.Dispose() }
Assert (Test-Path -LiteralPath (Join-Path $repairRoot 'active.txt')) 'locked-file failure preserves active retry record'
Assert (Test-Path -LiteralPath ($repairRoot+'-integration\Start.lnk')) 'locked-file failure preserves uninstall integration'
$nested=Join-Path $repairRoot ('versions\'+$a.PayloadId+'\nested-junction'); New-Item -ItemType Junction -Path $nested -Target $junctionTarget | Out-Null
Invoke-Setup $a.Output $repairRoot '/uninstall' 2
Assert (Test-Path -LiteralPath $lockedPath) 'nested junction rejected before payload deletion'
[IO.Directory]::Delete($nested)
$manifestPath=Join-Path $repairRoot ('versions\'+$a.PayloadId+'\studio-files.txt'); $originalManifest=[IO.File]::ReadAllText($manifestPath)
[IO.File]::WriteAllText($manifestPath,($originalManifest -replace '(?m)^[a-f0-9]+\tBeamline Lab Studio.exe\r?\n',''))
Invoke-Setup $a.Output $repairRoot '/uninstall' 2
Assert (Test-Path -LiteralPath $lockedPath) 'truncated manifest rejected before deletion'
[IO.File]::WriteAllText($manifestPath,$originalManifest)
Invoke-Setup $a.Output $repairRoot '/uninstall'
Assert (Test-Path -LiteralPath $empty) 'untracked empty directory retained'
$notesRoot=Join-Path $workspace ('install-'+[guid]::NewGuid().ToString('N')); Invoke-Setup $a.Output $notesRoot
$notesDir=Join-Path $notesRoot ('versions\'+$a.PayloadId)
$note=Join-Path $notesDir 'personal-note.txt'; [IO.File]::WriteAllText($note,'private user note')
[IO.File]::SetAttributes($note,[IO.FileAttributes]::ReadOnly)
$changedReadOnly=Join-Path $notesDir 'resources\lesson.txt'; [IO.File]::WriteAllText($changedReadOnly,'changed lesson retained')
[IO.File]::SetAttributes($changedReadOnly,[IO.FileAttributes]::ReadOnly)
$noteLock=[IO.File]::Open($note,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::None)
try { Invoke-Setup $a.Output $notesRoot '/uninstall' } finally { $noteLock.Dispose() }
Assert ((Get-Content -Raw $note) -eq 'private user note') 'locked read-only unknown note does not block uninstall and remains unchanged'
Assert ((Get-Content -Raw $changedReadOnly) -eq 'changed lesson retained') 'changed read-only tracked file retained without write access'
Assert (-not (Test-Path -LiteralPath (Join-Path $notesRoot 'active.txt'))) 'uninstall completes despite editor-locked unknown note'
# Build from a scratch copy with a helper-source change, leaving production files alone.
$copyLab=Join-Path $workspace 'helper-change\lab'; $copyInstaller=Join-Path $copyLab 'installer\desktop'
New-Item -ItemType Directory -Path $copyInstaller -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $lab 'VERSION') -Destination (Join-Path $copyLab 'VERSION')
foreach($file in @('StudioSetup.cs','build.ps1','app.manifest')) { Copy-Item -LiteralPath (Join-Path $lab ('installer\desktop\'+$file)) -Destination (Join-Path $copyInstaller $file) }
[IO.File]::AppendAllText((Join-Path $copyInstaller 'StudioSetup.cs'),"`n// Isolated helper revision fixture.`n")
$revised=& (Join-Path $copyInstaller 'build.ps1') -Source (Join-Path $workspace 'source-a') -Output (Join-Path $workspace 'helper-revised.exe')
Assert ($revised.PayloadId -ne $a.PayloadId) 'helper-source revision changes version identity for identical application bytes'
$helperRoot=Join-Path $workspace ('install-'+[guid]::NewGuid().ToString('N')); Invoke-Setup $a.Output $helperRoot; Invoke-Setup $revised.Output $helperRoot
Assert ((Get-Content -Raw (Join-Path $helperRoot 'active.txt')).Trim() -eq $revised.PayloadId) 'same application payload activates revised helper version'
$installedHelper=Join-Path $helperRoot ('versions\'+$revised.PayloadId+'\studio-setup.exe')
Assert ((Get-FileHash -LiteralPath $installedHelper).Hash -eq (Get-FileHash -LiteralPath (Join-Path $revised.BuildScratch 'uninstall.exe')).Hash) 'active helper exactly matches revised build'
$linksRoot=Join-Path $workspace ('install-'+[guid]::NewGuid().ToString('N')); Invoke-Setup $a.Output $linksRoot
Assert (Test-Path -LiteralPath ($linksRoot+'-integration\Desktop.lnk')) 'production shortcut logic creates isolated desktop shortcut'
Invoke-Setup $b.Output $linksRoot '/no-desktop'
Assert (-not (Test-Path -LiteralPath ($linksRoot+'-integration\Desktop.lnk'))) 'unchecked desktop preference removes stale owned shortcut'
[IO.File]::WriteAllText((Join-Path $linksRoot ('versions\'+$a.PayloadId+'\studio-version.txt')),'2.9.0')
Invoke-Setup $b.Output $linksRoot '/rollback'
Assert (-not (Test-Path -LiteralPath ($linksRoot+'-integration\Desktop.lnk'))) 'rollback preserves desktop preference'
Assert ((Get-Content -Raw ($linksRoot+'-integration\registration.txt')) -eq '2.9.0') 'rollback registration uses restored version metadata'
$priorRecord=Join-Path $linksRoot ('versions\'+$b.PayloadId+'\studio-files.txt')
$priorText=[IO.File]::ReadAllText($priorRecord)
[IO.File]::WriteAllText($priorRecord,($priorText -replace '(?m)^[a-f0-9]+\tBeamline Lab Studio.exe\r?\n',''))
Invoke-Setup $b.Output $linksRoot '/rollback' 2
Assert ((Get-Content -Raw (Join-Path $linksRoot 'active.txt')).Trim() -eq $a.PayloadId) 'truncated rollback manifest cannot hide executable omission'
[IO.File]::WriteAllText($priorRecord,$priorText)
$shell=New-Object -ComObject WScript.Shell
$link=$shell.CreateShortcut($linksRoot+'-integration\Start.lnk')
Assert ($link.TargetPath -eq (Join-Path $linksRoot ('versions\'+$a.PayloadId+'\Beamline Lab Studio.exe'))) 'rollback updates shortcut to restored executable'
$link.TargetPath=Join-Path $env:SystemRoot 'notepad.exe'; $link.Save()
Invoke-Setup $b.Output $linksRoot '' 2
Assert ($shell.CreateShortcut($linksRoot+'-integration\Start.lnk').TargetPath -eq (Join-Path $env:SystemRoot 'notepad.exe')) 'unrelated shortcut preserved'
$regAfter=if(Test-Path $reg) { (Get-ItemProperty $reg | Out-String) } else { 'ABSENT' }
Assert ($regBefore -eq $regAfter) 'real uninstall registry record unchanged'
$shortcutAfter=@(foreach($path in $shortcutPaths) { if(Test-Path -LiteralPath $path) {(Get-FileHash -LiteralPath $path).Hash} else {'ABSENT'} })
Assert (($shortcutBefore -join '|') -eq ($shortcutAfter -join '|')) 'real desktop and Start menu shortcuts unchanged'
Write-Output "PASS $checks assertions. Evidence retained at $workspace"
