param(
  [switch]$Json,
  [switch]$FailOnMissing
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$projectRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot "..")).Path
$msbuild14 = "C:\Program Files (x86)\MSBuild\14.0\Bin\MSBuild.exe"
$installerPath = "C:\Program Files (x86)\Microsoft Visual Studio\Installer\vs_installer.exe"
$candidateMsbuilds = @(
  "C:\Program Files (x86)\Microsoft Visual Studio\18\BuildTools\MSBuild\Current\Bin\MSBuild.exe",
  "C:\Program Files (x86)\Microsoft Visual Studio\17\BuildTools\MSBuild\Current\Bin\MSBuild.exe",
  "C:\Program Files\Microsoft Visual Studio\18\BuildTools\MSBuild\Current\Bin\MSBuild.exe",
  "C:\Program Files\Microsoft Visual Studio\17\BuildTools\MSBuild\Current\Bin\MSBuild.exe"
)

function Get-WindowsXamlTarget {
  param([string]$MSBuildPath)

  $normalized = $MSBuildPath -replace "\\", "/"
  $match = [regex]::Match($normalized, "^(.*?Microsoft Visual Studio/(\d+)/[^/]+)/MSBuild/Current/Bin/MSBuild\.exe$", "IgnoreCase")
  if (-not $match.Success) {
    return ""
  }

  return Join-Path ($match.Groups[1].Value -replace "/", "\") ("MSBuild\Microsoft\WindowsXaml\v{0}.0\Microsoft.Windows.UI.Xaml.CSharp.targets" -f $match.Groups[2].Value)
}

function Test-File {
  param([string]$Path)
  return [bool]($Path -and (Test-Path -LiteralPath $Path -PathType Leaf))
}

$explicitMsbuild = [Environment]::GetEnvironmentVariable("UWP_ARM64_MSBUILD")
$explicitTarget = if ($explicitMsbuild) { Get-WindowsXamlTarget -MSBuildPath $explicitMsbuild } else { "" }
$explicitFound = Test-File -Path $explicitMsbuild
$explicitTargetFound = Test-File -Path $explicitTarget

$candidates = @($candidateMsbuilds | ForEach-Object {
  $target = Get-WindowsXamlTarget -MSBuildPath $_
  [pscustomobject]@{
    path = $_
    found = Test-File -Path $_
    windowsXamlTarget = $target
    windowsXamlTargetFound = Test-File -Path $target
  }
})

$supportedCandidate = @($candidates | Where-Object { $_.found -and $_.windowsXamlTargetFound } | Select-Object -First 1)
$ready = $explicitFound -or ($supportedCandidate.Count -gt 0)
$recommendedMsbuild = if ($explicitFound) {
  $explicitMsbuild
} elseif ($supportedCandidate.Count) {
  $supportedCandidate[0].path
} else {
  ""
}

$installPath = "C:\Program Files (x86)\Microsoft Visual Studio\18\BuildTools"
$installCommand = if ((Test-File -Path $installerPath) -and (Test-Path -LiteralPath $installPath -PathType Container)) {
  '"{0}" modify --installPath "{1}" --add Microsoft.VisualStudio.Workload.UniversalBuildTools --includeRecommended --passive --norestart' -f $installerPath, $installPath
} else {
  ""
}

$report = [pscustomobject]@{
  product = "Typora Markdown Studio"
  checkedAt = (Get-Date).ToUniversalTime().ToString("o")
  ready = [bool]$ready
  projectRoot = $projectRoot
  msbuild14 = [pscustomobject]@{
    path = $msbuild14
    found = Test-File -Path $msbuild14
    arm64Supported = $false
    reason = "MSBuild 14's C# compiler does not accept /platform:ARM64."
  }
  explicitArm64Msbuild = [pscustomobject]@{
    path = if ($explicitMsbuild) { $explicitMsbuild } else { "" }
    found = [bool]$explicitFound
    windowsXamlTarget = $explicitTarget
    windowsXamlTargetFound = [bool]$explicitTargetFound
  }
  modernMsbuildCandidates = $candidates
  recommendedMsbuild = $recommendedMsbuild
  validationCommand = if ($recommendedMsbuild) {
    '$env:UWP_ARM64_MSBUILD="{0}"; node tests\run-validation.mjs' -f $recommendedMsbuild
  } else {
    'node tests\run-validation.mjs'
  }
  visualStudioInstaller = [pscustomobject]@{
    path = $installerPath
    found = Test-File -Path $installerPath
    suggestedInstallCommand = $installCommand
    suggestedInstallRequiresElevation = [bool]$installCommand
  }
  missingReason = if ($ready) {
    ""
  } else {
    "No newer MSBuild with UWP WindowsXaml targets was found. Install the UWP Build Tools workload from an elevated PowerShell prompt, then rerun validation."
  }
}

if ($Json) {
  $report | ConvertTo-Json -Depth 6
} else {
  Write-Host "Typora Markdown Studio UWP ARM64 toolchain preflight"
  Write-Host ("Ready: {0}" -f $report.ready)
  Write-Host ("MSBuild 14: {0}" -f $report.msbuild14.path)
  Write-Host ("MSBuild 14 found: {0}" -f $report.msbuild14.found)
  Write-Host ""
  Write-Host "Modern MSBuild candidates:"
  foreach ($candidate in $report.modernMsbuildCandidates) {
    Write-Host ("- {0}" -f $candidate.path)
    Write-Host ("  Found: {0}" -f $candidate.found)
    Write-Host ("  WindowsXaml target: {0}" -f $candidate.windowsXamlTarget)
    Write-Host ("  WindowsXaml target found: {0}" -f $candidate.windowsXamlTargetFound)
  }
  Write-Host ""
  if ($report.ready) {
    Write-Host ("Recommended MSBuild: {0}" -f $report.recommendedMsbuild)
    Write-Host ("Validation command: {0}" -f $report.validationCommand)
  } else {
    Write-Host $report.missingReason
    if ($report.visualStudioInstaller.suggestedInstallCommand) {
      Write-Host ""
      Write-Host "Suggested install command:"
      Write-Host $report.visualStudioInstaller.suggestedInstallCommand
      Write-Host "Run the suggested command from an elevated PowerShell prompt."
    }
  }
}

if ($FailOnMissing -and -not $ready) {
  exit 2
}
