<#
  Beamline Lab: builds the Windows setup program  lab\dist\BeamlineLab-Setup-<version>.exe
  Uses only what Windows and this project already have: Node (to build the page), PowerShell and the C# compiler that
  ships with the .NET Framework in Windows. Nothing is downloaded or installed. Takes about a minute.
  Run from the lab folder:
    powershell -NoProfile -ExecutionPolicy Bypass -File installer\make-installer.ps1
  Expected output: the setup file's path, size and SHA-256, then "DONE".
  Next step: run the setup file (it installs for the current user only) or hand it out.
  -NoBuild skips "node build.mjs" and packs the page already built.
#>
param([switch]$NoBuild)
$ErrorActionPreference = 'Stop'
$lab = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$repo = Split-Path -Parent $lab
$inst = Join-Path $lab 'installer'
$dist = Join-Path $lab 'dist'
$stage = Join-Path $dist 'stage'
$version = (Get-Content -Raw (Join-Path $lab 'VERSION')).Trim()   # one place: lab/VERSION
$csc = Join-Path $env:SystemRoot 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path $csc)) { $csc = Join-Path $env:SystemRoot 'Microsoft.NET\Framework\v4.0.30319\csc.exe' }
if (-not (Test-Path $csc)) { throw 'The .NET Framework 4 C# compiler (csc.exe) was not found' }
Add-Type -AssemblyName System.Drawing

# the program's icon, drawn from the brand mark at the sizes Windows uses
function New-IconPng([int]$size) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.Clear([System.Drawing.Color]::Transparent)
  $k = $size / 26.0
  $plate = New-Object System.Drawing.Drawing2D.GraphicsPath
  $x = 1 * $k; $w = 24 * $k; $d = 10 * $k
  $plate.AddArc($x, $x, $d, $d, 180, 90); $plate.AddArc($x + $w - $d, $x, $d, $d, 270, 90)
  $plate.AddArc($x + $w - $d, $x + $w - $d, $d, $d, 0, 90); $plate.AddArc($x, $x + $w - $d, $d, $d, 90, 90); $plate.CloseFigure()
  $g.FillPath((New-Object System.Drawing.SolidBrush ([System.Drawing.ColorTranslator]::FromHtml('#070b12'))), $plate)
  $beam = New-Object System.Drawing.Pen ([System.Drawing.ColorTranslator]::FromHtml('#62d2e8')), ([single](2 * $k))
  $beam.StartCap = [System.Drawing.Drawing2D.LineCap]::Round; $beam.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $g.DrawLine($beam, [single](4 * $k), [single](13 * $k), [single](11 * $k), [single](13 * $k))
  $tg = New-Object System.Drawing.Drawing2D.GraphicsPath
  $tx = 11 * $k; $ty = 8 * $k; $tw = 3 * $k; $th = 10 * $k; $td = 2 * $k
  $tg.AddArc($tx, $ty, $td, $td, 180, 90); $tg.AddArc($tx + $tw - $td, $ty, $td, $td, 270, 90)
  $tg.AddArc($tx + $tw - $td, $ty + $th - $td, $td, $td, 0, 90); $tg.AddArc($tx, $ty + $th - $td, $td, $td, 90, 90); $tg.CloseFigure()
  $g.FillPath((New-Object System.Drawing.SolidBrush ([System.Drawing.ColorTranslator]::FromHtml('#8ea0bd'))), $tg)
  $fan = New-Object System.Drawing.Pen ([System.Drawing.ColorTranslator]::FromHtml('#f2b759')), ([single](1.5 * $k))
  $fan.StartCap = [System.Drawing.Drawing2D.LineCap]::Round; $fan.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  foreach ($yEnd in 8, 13, 18) { $g.DrawLine($fan, [single](14 * $k), [single](13 * $k), [single](22 * $k), [single]($yEnd * $k)) }
  $g.Dispose()
  $ms = New-Object System.IO.MemoryStream
  $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose()
  return , $ms.ToArray()
}
function New-Ico([string]$file, [int[]]$sizes) {
  $pngs = @(foreach ($s in $sizes) { , (New-IconPng $s) })
  $fs = [System.IO.File]::Create($file); $bw = New-Object System.IO.BinaryWriter $fs
  $bw.Write([UInt16]0); $bw.Write([UInt16]1); $bw.Write([UInt16]$sizes.Count)
  $offset = 6 + 16 * $sizes.Count
  for ($i = 0; $i -lt $sizes.Count; $i++) {
    $b = $sizes[$i]; if ($b -ge 256) { $b = 0 }
    $bw.Write([byte]$b); $bw.Write([byte]$b); $bw.Write([byte]0); $bw.Write([byte]0)
    $bw.Write([UInt16]1); $bw.Write([UInt16]32); $bw.Write([UInt32]$pngs[$i].Length); $bw.Write([UInt32]$offset)
    $offset += $pngs[$i].Length
  }
  foreach ($p in $pngs) { $bw.Write([byte[]]$p) }
  $bw.Close()
}
function Invoke-Csc([string[]]$cscArgs) {
  $out = & $csc @cscArgs 2>&1
  if ($LASTEXITCODE -ne 0) { $out | ForEach-Object { Write-Output $_ }; throw 'C# compile failed' }
}

if (-not $NoBuild) {
  Push-Location $lab
  node build.mjs
  $code = $LASTEXITCODE
  Pop-Location
  if ($code -ne 0) { throw 'node build.mjs failed' }
}
$desktop = Join-Path $lab 'Beamline-Lab-desktop.html'
if (-not (Test-Path $desktop)) { throw 'No built page: run node build.mjs in the lab folder first' }

if (Test-Path $stage) { Remove-Item -Recurse -Force $stage }
New-Item -ItemType Directory -Force -Path $stage | Out-Null
# the page, compressed (the setup program expands it while installing)
$in = [System.IO.File]::OpenRead($desktop)
$outFile = [System.IO.File]::Create((Join-Path $stage 'payload.gz'))
$gz = New-Object System.IO.Compression.GZipStream($outFile, [System.IO.Compression.CompressionLevel]::Optimal)
$in.CopyTo($gz); $gz.Close(); $in.Close()
# the licence file the setup shows and installs: the MIT licence for the code, then the notice for the teaching content
$licText = (Get-Content -Raw -Encoding UTF8 (Join-Path $repo 'LICENSE')) + "`r`n`r`n----------------------------------------`r`n`r`n" + (Get-Content -Raw -Encoding UTF8 (Join-Path $repo 'LICENSE-CONTENT.md'))
[System.IO.File]::WriteAllText((Join-Path $stage 'LICENSE.txt'), $licText, (New-Object System.Text.UTF8Encoding $true))
Copy-Item (Join-Path $repo 'THIRD_PARTY_NOTICES.md') (Join-Path $stage 'THIRD_PARTY_NOTICES.txt')
$ofl = Join-Path $lab 'src\fonts\OFL.txt'
if (Test-Path $ofl) {
  $notes = Join-Path $stage 'THIRD_PARTY_NOTICES.txt'
  $text = (Get-Content -Raw -Encoding UTF8 $notes) + "`r`n" + (Get-Content -Raw -Encoding UTF8 $ofl)
  [System.IO.File]::WriteAllText($notes, $text, (New-Object System.Text.UTF8Encoding $true))
}
else { Write-Output 'NOTE: src\fonts\OFL.txt is missing; add the SIL Open Font License text before handing the setup out' }
$ico = Join-Path $stage 'BeamlineLab.ico'
New-Ico $ico @(256, 48, 32, 16)
$manifest = Join-Path $inst 'app.manifest'
$common = Join-Path $inst 'Common.cs'

# Beamline Lab.exe (the launcher and uninstaller), then the setup program with everything inside it
Invoke-Csc @('/nologo', '/target:winexe', '/optimize+', ('/out:' + (Join-Path $stage 'launcher.exe')), ('/win32icon:' + $ico),
  ('/win32manifest:' + $manifest), '/reference:System.Windows.Forms.dll', $common, (Join-Path $inst 'Launcher.cs'))
$target = Join-Path $dist ('BeamlineLab-Setup-' + $version + '.exe')
if (Test-Path $target) { Remove-Item -Force $target }
$res = @()
foreach ($r in 'payload.gz', 'launcher.exe', 'LICENSE.txt', 'THIRD_PARTY_NOTICES.txt', 'BeamlineLab.ico') { $res += ('/resource:' + (Join-Path $stage $r) + ',' + $r) }
Invoke-Csc (@('/nologo', '/target:winexe', '/optimize+', ('/out:' + $target), ('/win32icon:' + $ico), ('/win32manifest:' + $manifest),
  '/reference:System.Windows.Forms.dll', '/reference:System.Drawing.dll') + $res + @($common, (Join-Path $inst 'Setup.cs')))

$f = Get-Item $target
Write-Output ('SETUP ' + $f.FullName)
Write-Output ('SIZE ' + [math]::Round($f.Length / 1MB, 2) + ' MB')
Write-Output ('SHA256 ' + (Get-FileHash -Algorithm SHA256 $target).Hash)
Write-Output 'DONE'
