param(
  [Parameter(Mandatory=$true)][string]$Source,
  [Parameter(Mandatory=$true)][string]$Output,
  [string]$Icon,
  [string]$Artwork
)
$ErrorActionPreference = 'Stop'
$here = $PSScriptRoot
$lab = Split-Path (Split-Path $here -Parent) -Parent
foreach ($p in @($Source,$Output)) { if (-not [IO.Path]::IsPathRooted($p)) { throw 'Source and Output must be absolute paths.' } }
$Source = [IO.Path]::GetFullPath($Source).TrimEnd('\')
$Output = [IO.Path]::GetFullPath($Output)
if (-not (Test-Path -LiteralPath (Join-Path $Source 'Beamline Lab Studio.exe') -PathType Leaf)) { throw 'Source must contain Beamline Lab Studio.exe.' }
if (Test-Path -LiteralPath $Output) { throw 'Output exists; choose a new output path.' }
if ($Output.StartsWith($Source + '\',[StringComparison]::OrdinalIgnoreCase)) { throw 'Output must be outside the payload.' }
$version = (Get-Content -LiteralPath (Join-Path $lab 'VERSION') -Raw).Trim()
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Invalid lab/VERSION.' }
$scratch = Join-Path $lab ('local\desktop\setup\build-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $scratch -Force | Out-Null
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$files = @(Get-ChildItem -LiteralPath $Source -Recurse -Force)
foreach ($item in @((Get-Item -LiteralPath $Source)) + $files) {
  if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "Payload contains a link: $($item.FullName)" }
}
$lines = New-Object 'System.Collections.Generic.List[string]'
$zipPath = Join-Path $scratch 'payload.zip'
$zip = [IO.Compression.ZipFile]::Open($zipPath,[IO.Compression.ZipArchiveMode]::Create)
try {
  foreach ($file in @($files | Where-Object { -not $_.PSIsContainer } | Sort-Object FullName)) {
    $relative = $file.FullName.Substring($Source.Length + 1).Replace('\','/')
    if ($relative -match '[\t\r\n:]' -or $relative -match '(^|/)\.\.?(/|$)' -or $relative -match '(^|/)(studio-files.txt|studio-setup.exe|studio-installer.identity|studio-version.txt)$') { throw "Unsafe or reserved payload name: $relative" }
    $hash = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    $lines.Add($hash + "`t" + $relative)
    [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,$file.FullName,$relative,[IO.Compression.CompressionLevel]::Optimal) | Out-Null
  }
  # A stable source fingerprint makes helper fixes part of the content identity.
  # It excludes absolute paths, compiler timestamps and output filenames.
  $identity='Beamline Lab Studio installer schema 2' + "`n" + $version + "`n"
  foreach($name in @('StudioSetup.cs','build.ps1','app.manifest')) {
    $identity += $name + ':' + (Get-FileHash -LiteralPath (Join-Path $here $name) -Algorithm SHA256).Hash.ToLowerInvariant() + "`n"
  }
  $identityPath=Join-Path $scratch 'studio-installer.identity'
  [IO.File]::WriteAllText($identityPath,$identity,(New-Object Text.UTF8Encoding $false))
  $lines.Add((Get-FileHash -LiteralPath $identityPath -Algorithm SHA256).Hash.ToLowerInvariant()+"`tstudio-installer.identity")
  [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,$identityPath,'studio-installer.identity',[IO.Compression.CompressionLevel]::Optimal) | Out-Null
} finally { $zip.Dispose() }
$manifest = Join-Path $scratch 'payload.txt'
[IO.File]::WriteAllLines($manifest,$lines,(New-Object Text.UTF8Encoding $false))
$id = (Get-FileHash -LiteralPath $manifest -Algorithm SHA256).Hash.ToLowerInvariant()
$zipHash = (Get-FileHash -LiteralPath $zipPath -Algorithm SHA256).Hash.ToLowerInvariant()
$config = '[assembly: System.Reflection.AssemblyVersion("'+$version+'.0")] [assembly: System.Reflection.AssemblyFileVersion("'+$version+'.0")] static class Build { public const string Version="' + $version + '"; public const string Id="' + $id + '"; public const string ZipHash="' + $zipHash + '"; }'
[IO.File]::WriteAllText((Join-Path $scratch 'Build.cs'),$config)
$appManifest=Join-Path $scratch 'app.manifest'
[IO.File]::WriteAllText($appManifest,([IO.File]::ReadAllText((Join-Path $here 'app.manifest')).Replace('3.0.2.0',($version+'.0'))))
$csc = Join-Path $env:SystemRoot 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path -LiteralPath $csc)) { throw '.NET Framework 4.x x64 compiler is required.' }
$argsCsc = @('/nologo','/target:winexe','/platform:x64','/optimize+',('/out:'+$Output),
 '/reference:System.Windows.Forms.dll','/reference:System.Drawing.dll','/reference:System.IO.Compression.dll','/reference:System.IO.Compression.FileSystem.dll',
 ('/win32manifest:'+$appManifest),('/resource:'+$zipPath+',payload.zip'),('/resource:'+$manifest+',payload.txt'))
$helper=Join-Path $scratch 'uninstall.exe'
& $csc /nologo /target:winexe /platform:x64 /optimize+ /define:UNINSTALL_HELPER ('/out:'+$helper) /reference:System.Windows.Forms.dll /reference:System.Drawing.dll /reference:System.IO.Compression.dll /reference:System.IO.Compression.FileSystem.dll ('/win32manifest:'+$appManifest) (Join-Path $here 'StudioSetup.cs') (Join-Path $scratch 'Build.cs')
if($LASTEXITCODE -ne 0) { throw 'Uninstaller compilation failed.' }
$argsCsc += '/resource:'+$helper+',uninstall.exe'
if ($Icon) { $argsCsc += '/win32icon:'+[IO.Path]::GetFullPath($Icon) }
if ($Artwork) { $argsCsc += '/resource:'+[IO.Path]::GetFullPath($Artwork)+',artwork.png' }
$argsCsc += @((Join-Path $here 'StudioSetup.cs'),(Join-Path $scratch 'Build.cs'))
New-Item -ItemType Directory -Path (Split-Path $Output -Parent) -Force | Out-Null
& $csc @argsCsc
if ($LASTEXITCODE -ne 0) { throw 'Setup compilation failed.' }
[pscustomobject]@{ Output=$Output; Version=$version; PayloadId=$id; Files=$lines.Count; Bytes=(Get-Item -LiteralPath $Output).Length; SHA256=(Get-FileHash -LiteralPath $Output -Algorithm SHA256).Hash; BuildScratch=$scratch }
