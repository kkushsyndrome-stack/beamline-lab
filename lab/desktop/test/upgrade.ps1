param(
  [Parameter(Mandatory=$true)][string]$PreviousSetup,
  [string]$NewSetup
)
# Real installed-program regression. All installer operations use /test-root.
# Evidence and the dedicated driver-created profile are retained for inspection.
$ErrorActionPreference='Stop'
$lab=Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$workspace=Join-Path $lab ('local\desktop\setup\run-'+[guid]::NewGuid().ToString('N'))
$root=Join-Path $workspace ('install-'+[guid]::NewGuid().ToString('N'))
$checks=0
function Assert([bool]$condition,[string]$description) {
  if(-not $condition) { throw "FAIL: $description" }
  $script:checks++; Write-Output "PASS $description"
}
function Copy-Setup([string]$source,[string]$name) {
  $source=(Resolve-Path -LiteralPath $source).Path
  $target=Join-Path $workspace $name
  Copy-Item -LiteralPath $source -Destination $target
  if((Get-FileHash -LiteralPath $source).Hash -ne (Get-FileHash -LiteralPath $target).Hash) { throw 'Setup copy hash mismatch.' }
  return $target
}
function Invoke-Setup([string]$exe,[string]$extra='') {
  $p=Start-Process -FilePath $exe -ArgumentList ('/quiet /test-root "'+$root+'" '+$extra) -PassThru -WindowStyle Hidden
  if(-not $p.WaitForExit(600000)) { throw 'Setup timed out after ten minutes; workspace retained.' }
  $p.Refresh(); Assert ($p.ExitCode -eq 0) "installer exit 0: $extra"
}
function Active {
  $id=(Get-Content -LiteralPath (Join-Path $root 'active.txt') -Raw).Trim()
  if($id -notmatch '^[a-f0-9]{64}$') { throw 'Invalid active payload identity.' }
  return $id
}
function Check-App([string]$phase,[string]$action='check') {
  $env:BL_STUDIO_EXE=Join-Path $root ('versions\'+(Active)+'\Beamline Lab Studio.exe')
  & node (Join-Path $PSScriptRoot 'installed.mjs') $action $workspace $phase
  if($LASTEXITCODE -ne 0) { throw "Installed application check failed: $phase" }
  $script:checks++; Write-Output "PASS actual installed application: $phase"
}
New-Item -ItemType Directory -Path $workspace | Out-Null
[IO.File]::WriteAllText((Join-Path $workspace '.studio-test-workspace'),'Beamline Lab Studio isolated test workspace v1')
$oldExe=$env:BL_STUDIO_EXE
try {
  $previous=Copy-Setup $PreviousSetup 'previous-setup.exe'
  $next=if($NewSetup) { Copy-Setup $NewSetup 'new-setup.exe' } else { $null }
  if($next) { Assert ((Get-FileHash $previous).Hash -ne (Get-FileHash $next).Hash) 'two distinct setup builds supplied' }
  Invoke-Setup $previous
  $previousId=Active
  Check-App 'previous-seed' 'seed'
  Check-App 'previous-restart'
  if($next) {
    Invoke-Setup $next
    $newId=Active
    Assert ($newId -ne $previousId) 'new payload activated'
    Assert ((Get-Content -Raw (Join-Path $root 'previous.txt')).Trim() -eq $previousId) 'earlier payload retained for rollback'
    Check-App 'upgrade'
    Invoke-Setup $next '/rollback'
    Assert ((Active) -eq $previousId) 'rollback restored earlier executable'
    Check-App 'rollback'
    Invoke-Setup $next
    Assert ((Active) -eq $newId) 'reupgrade restored new executable'
    Check-App 'reupgrade'
    $uninstaller=$next
  } else {
    Invoke-Setup $previous
    Assert ((Active) -eq $previousId) 'same-build reinstall retained payload identity'
    Check-App 'same-build-reinstall'
    $uninstaller=$previous
  }
  Invoke-Setup $uninstaller '/uninstall'
  Assert (-not (Test-Path -LiteralPath $root)) 'unchanged installed application removed completely'
  $integration=$root+'-integration'
  Assert ((-not (Test-Path -LiteralPath $integration)) -or @(Get-ChildItem -LiteralPath $integration -Force -ErrorAction SilentlyContinue).Count -eq 0) 'isolated shortcut and registration files removed'
  $profileRecord=Get-Content -LiteralPath (Join-Path $workspace 'installed-profile.json') -Raw | ConvertFrom-Json
  Assert (Test-Path -LiteralPath (Join-Path $profileRecord.profile '.studio-installed-test-profile')) 'dedicated saved profile retained after uninstall'
  [ordered]@{mode=$(if($next){'two-build'}else{'single-build'});checks=$checks;previousPayload=$previousId;newPayload=$newId;profile=$profileRecord.profile;finished=[DateTime]::UtcNow.ToString('o')} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $workspace 'result.json') -Encoding UTF8
  Write-Output "PASS $checks assertions. Evidence retained at $workspace"
  if(-not $next) { Write-Output 'Single-build proof only; supply -NewSetup to exercise upgrade, rollback and reupgrade.' }
} finally {
  $env:BL_STUDIO_EXE=$oldExe
  Write-Output "Workspace: $workspace"
}
