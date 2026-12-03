[CmdletBinding()]
param(
  [switch]$InstallDeps,
  [switch]$VerboseBuild,
  [string]$Proxy = "http://127.0.0.1:7897"
)

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
Set-Location $RepoRoot

$vpEnv = Join-Path $env:APPDATA "vite-plus\env.ps1"
if (Test-Path $vpEnv) {
  . $vpEnv
}
$cargoBin = Join-Path $env:USERPROFILE ".cargo\bin"
if (Test-Path $cargoBin) {
  $env:PATH = "$cargoBin;$env:PATH"
}

# Domestic mirrors for Electron & electron-builder binaries; local proxy for anything else.
$env:ELECTRON_MIRROR = "https://npmmirror.com/mirrors/electron/"
$env:ELECTRON_BUILDER_BINARIES_MIRROR = "https://npmmirror.com/mirrors/electron-builder-binaries/"
$env:NO_PROXY = "localhost,127.0.0.1,npmmirror.com,cdn.npmmirror.com"
$env:NODE_USE_ENV_PROXY = "1"
if (-not $env:HTTPS_PROXY -and -not $env:https_proxy -and $Proxy) {
  try {
    $uri = [Uri]$Proxy
    $client = New-Object System.Net.Sockets.TcpClient
    $ar = $client.BeginConnect($uri.Host, $uri.Port, $null, $null)
    if ($ar.AsyncWaitHandle.WaitOne(300, $false) -and $client.Connected) {
      $env:HTTP_PROXY = $Proxy
      $env:HTTPS_PROXY = $Proxy
    }
    $client.Close()
  } catch {}
}

# Ensure no upstream GitHub auto-updater feed is baked into the fork installer.
Remove-Item Env:T3CODE_DESKTOP_UPDATE_REPOSITORY -ErrorAction SilentlyContinue
Remove-Item Env:GITHUB_REPOSITORY -ErrorAction SilentlyContinue

# Skip optional pre-warmed V8 compile-cache files so upstream's 80-file payload check passes.
$env:T3CODE_DESKTOP_UNTRUSTED_BUNDLE = "true"

Write-Host "[build] Running telemetry guard check..."
node scripts/check-no-telemetry.mjs
if ($LASTEXITCODE -ne 0) { throw "Telemetry guard check failed." }

if ($InstallDeps) {
  Write-Host "[build] Installing dependencies (vp i --frozen-lockfile)..."
  vp i --frozen-lockfile
  if ($LASTEXITCODE -ne 0) { throw "vp i failed." }
}

Write-Host "[build] Building Windows NSIS installer..."
$buildArgs = @("scripts/build-desktop-artifact.ts", "--platform", "win", "--target", "nsis")
if ($VerboseBuild) { $buildArgs += "--verbose" }
& node @buildArgs
if ($LASTEXITCODE -ne 0) { throw "Desktop build failed." }

Write-Host "[build] Done! Artifacts in release\:"
Get-ChildItem (Join-Path $RepoRoot "release\*.exe") |
  Sort-Object LastWriteTime -Descending |
  Select-Object FullName, @{n='MB';e={[math]::Round($_.Length/1MB,1)}}, LastWriteTime |
  Format-Table -AutoSize
