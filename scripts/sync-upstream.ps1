[CmdletBinding()]
param(
  [switch]$NoPush,
  [string]$Proxy = "http://127.0.0.1:7897",
  [string]$WorkBranch = "no-telemetry"
)

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
Set-Location $RepoRoot

# Auto-enable local proxy for GitHub when not already configured and port is listening.
if (-not $env:HTTPS_PROXY -and -not $env:https_proxy -and $Proxy) {
  try {
    $uri = [Uri]$Proxy
    $client = New-Object System.Net.Sockets.TcpClient
    $ar = $client.BeginConnect($uri.Host, $uri.Port, $null, $null)
    if ($ar.AsyncWaitHandle.WaitOne(300, $false) -and $client.Connected) {
      $env:HTTP_PROXY = $Proxy
      $env:HTTPS_PROXY = $Proxy
      $env:NO_PROXY = "localhost,127.0.0.1"
      Write-Host "[sync] Using local proxy $Proxy"
    }
    $client.Close()
  } catch {
    # Proxy not reachable; continue direct.
  }
}

$dirty = git status --porcelain
if ($dirty) {
  throw "Working tree is not clean. Commit or stash your changes before syncing."
}

Write-Host "[sync] Fetching upstream/main..."
git fetch upstream main
if ($LASTEXITCODE -ne 0) { throw "git fetch upstream main failed." }

$behindCount = (git rev-list --count main..upstream/main).Trim()
if ($behindCount -eq "0") {
  Write-Host "[sync] Already up to date with upstream/main."
} else {
  Write-Host "[sync] Upstream has $behindCount new commit(s):"
  git log --oneline --max-count=20 main..upstream/main
}

# Fast-forward local main to upstream/main
$currentBranch = (git rev-parse --abbrev-ref HEAD).Trim()
if ($currentBranch -eq "main") {
  git merge --ff-only upstream/main
  if ($LASTEXITCODE -ne 0) { throw "Failed to fast-forward main." }
} else {
  git branch -f main upstream/main
  if ($LASTEXITCODE -ne 0) { throw "Failed to update main ref to upstream/main." }
}

if ($currentBranch -ne $WorkBranch) {
  git checkout $WorkBranch
  if ($LASTEXITCODE -ne 0) { throw "Failed to checkout $WorkBranch." }
}

Write-Host "[sync] Rebasing $WorkBranch onto upstream/main..."
git rebase upstream/main
if ($LASTEXITCODE -ne 0) {
  Write-Warning "Rebase paused with conflicts. Resolve them, run 'git rebase --continue', then verify with 'node scripts/check-no-telemetry.mjs'."
  exit 1
}

Write-Host "[sync] Running telemetry guard check..."
node scripts/check-no-telemetry.mjs
if ($LASTEXITCODE -ne 0) {
  throw "Telemetry check FAILED after upstream sync! Inspect the flagged files before pushing."
}

if (-not $NoPush) {
  Write-Host "[sync] Pushing main and $WorkBranch to origin..."
  git push origin main
  if ($LASTEXITCODE -ne 0) { throw "git push origin main failed." }
  git push --force-with-lease origin $WorkBranch
  if ($LASTEXITCODE -ne 0) { throw "git push origin $WorkBranch failed." }
}

Write-Host "[sync] Done! Current HEAD:"
git log -n 5 --oneline
