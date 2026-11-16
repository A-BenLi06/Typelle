param(
  [switch]$Json,
  [switch]$FailOnMissing
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

# Keep ARM64 inspection on the same discovery path as validation and release builds.
$planner = Join-Path $PSScriptRoot "uwp-build-plan.mjs"
$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node -or -not (Test-Path -LiteralPath $planner -PathType Leaf)) {
  $report = [pscustomobject]@{ ready = $false; missingReason = "Node.js and tools/uwp-build-plan.mjs are required for UWP toolchain inspection." }
  if ($Json) { $report | ConvertTo-Json } else { Write-Output $report.missingReason }
  if ($FailOnMissing) { exit 2 }
  exit 0
}

$previousPlatforms = $env:UWP_PLATFORMS
$previousSkip = $env:SKIP_UWP_BUILD
try {
  $env:UWP_PLATFORMS = "ARM64"
  $env:SKIP_UWP_BUILD = "0"
  & $node.Source $planner --preflight
  $preflightExitCode = $LASTEXITCODE
} finally {
  $env:UWP_PLATFORMS = $previousPlatforms
  $env:SKIP_UWP_BUILD = $previousSkip
}
if ($FailOnMissing -and $preflightExitCode -ne 0) { exit $preflightExitCode }
