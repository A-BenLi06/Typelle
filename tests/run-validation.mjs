import childProcess from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";
import { assertBuildAvailability, discoverMsbuildCandidates, getBuildRequest, isRequestedPackageArtifact, requireSigningConfiguration, resolveBuildPlan } from "../tools/uwp-build-plan.mjs";
import { toPackageVersion } from "../tools/release-metadata.mjs";

const workspaceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const arm64PreflightScript = path.join(workspaceRoot, "tools", "check-uwp-arm64-toolchain.ps1");
const product = JSON.parse(fs.readFileSync(path.join(workspaceRoot, "product.json"), "utf8"));
const productVersion = product.version;
const packageVersion = toPackageVersion(productVersion);
const releaseMetadataPath = path.join(workspaceRoot, "release-metadata.json");
const releaseMetadata = () => JSON.parse(fs.readFileSync(releaseMetadataPath, "utf8"));
const validationRunId = new Date().toISOString().replace(/[:.]/g, "-") + "-" + process.pid;
const escapeRegExp = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function runStep(label, command, args, environment = {}) {
  return new Promise((resolve, reject) => {
    console.log(`\n== ${label} ==`);
    const child = childProcess.spawn(command, args, {
      cwd: workspaceRoot,
      stdio: "inherit",
      windowsHide: true,
      env: { ...process.env, ...environment },
    });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`${label} failed with exit code ${code}`));
      }
    });
  });
}

export function getPackageFolder(configuration, releaseProduct = product) {
  const nativeVersion = toPackageVersion(releaseProduct.version);
  return `${releaseProduct.packageIdentity}_${nativeVersion}${configuration === "Debug" ? "_Debug" : ""}_Test`;
}

export function getDistributionZipName(configuration, releaseProduct = product) {
  return `${releaseProduct.distributionName}-${releaseProduct.version}-${releaseProduct.channel}-uwp-${configuration.toLowerCase()}`;
}

function archiveUwpPackage(configuration, platform, buildOutputRoot) {
  const packageFolder = getPackageFolder(configuration);
  const packageRoot = path.join(buildOutputRoot, packageFolder);
  const artifactRoot = path.join(workspaceRoot, "artifacts", `uwp-${configuration.toLowerCase()}`);
  fs.mkdirSync(artifactRoot, { recursive: true });
  const normalized = platform.toLowerCase();
  const files = fs.existsSync(packageRoot) ? fs.readdirSync(packageRoot) : [];
  const packageFiles = files.filter((name) => isRequestedPackageArtifact(name, configuration, [platform]));

  if (!packageFiles.length) {
    throw new Error(`No UWP ${configuration} package artifacts found for ${platform}`);
  }

  const dependencySource = path.join(packageRoot, "Dependencies", platform);
  let selectedArmDependencies;
  if (configuration === "Release" && platform === "ARM") {
    const bundle = packageFiles.find((name) => /\.appxbundle$/i.test(name));
    if (!bundle) throw new Error("Missing Release|ARM app bundle.");
    const appx = readBundledApplication(configuration, platform, path.join(packageRoot, bundle));
    const dependencies = listFilesRecursive(dependencySource).filter((name) => /\.appx$/i.test(name));
    selectedArmDependencies = selectReleaseArmFrameworks(
      appx.readEntryText("AppxManifest.xml"), dependencies, armVisualCppCandidates,
    );
  }

  const staleToken = configuration === "Debug" ? `_${normalized}_debug.` : `_${normalized}.`;
  for (const name of fs.readdirSync(artifactRoot)) {
    if (name.toLowerCase().includes(staleToken)) {
      fs.rmSync(path.join(artifactRoot, name), { force: true });
    }
  }

  for (const name of packageFiles) {
    fs.copyFileSync(path.join(packageRoot, name), path.join(artifactRoot, name));
    console.log(`Archived ${name} to ${path.relative(workspaceRoot, artifactRoot)}`);
  }

  const dependencyTarget = path.join(artifactRoot, "Dependencies", platform);
  if (selectedArmDependencies || fs.existsSync(dependencySource)) {
    fs.rmSync(dependencyTarget, { recursive: true, force: true });
    fs.mkdirSync(dependencyTarget, { recursive: true });
    if (selectedArmDependencies) {
      for (const frameworkPath of selectedArmDependencies) {
        fs.copyFileSync(frameworkPath, path.join(dependencyTarget, path.basename(frameworkPath)));
      }
    } else {
      fs.cpSync(dependencySource, dependencyTarget, { recursive: true });
    }
    console.log(`Archived ${configuration}|${platform} dependencies to ${path.relative(workspaceRoot, dependencyTarget)}`);
  }
}

function sha256(filePath) {
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(filePath));
  return hash.digest("hex").toUpperCase();
}

function sha256Buffer(buffer) {
  const hash = crypto.createHash("sha256");
  hash.update(buffer);
  return hash.digest("hex").toUpperCase();
}

function listFilesRecursive(root) {
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(root, entry.name);
    if (entry.isDirectory()) return listFilesRecursive(fullPath);
    if (entry.isFile()) return [fullPath];
    return [];
  });
}

function writeZipFile(zipPath, entries) {
  fs.mkdirSync(path.dirname(zipPath), { recursive: true });
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const name = entry.name.replace(/\\/g, "/");
    const nameBuffer = Buffer.from(name, "utf8");
    const data = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data);
    const crc = crc32(data);
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt16LE(0, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(33, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(data.length, 18);
    localHeader.writeUInt32LE(data.length, 22);
    localHeader.writeUInt16LE(nameBuffer.length, 26);
    localHeader.writeUInt16LE(0, 28);
    localParts.push(localHeader, nameBuffer, data);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(0, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(33, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(data.length, 20);
    centralHeader.writeUInt32LE(data.length, 24);
    centralHeader.writeUInt16LE(nameBuffer.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);
    centralParts.push(centralHeader, nameBuffer);

    offset += localHeader.length + nameBuffer.length + data.length;
  }

  const centralDirectoryOffset = offset;
  const centralDirectory = Buffer.concat(centralParts);
  const endRecord = Buffer.alloc(22);
  endRecord.writeUInt32LE(0x06054b50, 0);
  endRecord.writeUInt16LE(0, 4);
  endRecord.writeUInt16LE(0, 6);
  endRecord.writeUInt16LE(entries.length, 8);
  endRecord.writeUInt16LE(entries.length, 10);
  endRecord.writeUInt32LE(centralDirectory.length, 12);
  endRecord.writeUInt32LE(centralDirectoryOffset, 16);
  endRecord.writeUInt16LE(0, 20);
  fs.writeFileSync(zipPath, Buffer.concat(localParts.concat([centralDirectory, endRecord])));
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

const crcTable = Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) {
    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  }
  return value >>> 0;
});

function writeArtifactMetadata(configuration, platforms) {
  const artifactRoot = path.join(workspaceRoot, "artifacts", `uwp-${configuration.toLowerCase()}`);
  if (!fs.existsSync(artifactRoot)) return;

  for (const generatedName of ["Install.ps1", "Uninstall.ps1", "INSTALL.md", "VERIFY.md", "RELEASE.md", "manifest.json"]) {
    fs.rmSync(path.join(artifactRoot, generatedName), { force: true });
  }

  const packageFiles = listFilesRecursive(artifactRoot)
    .filter((filePath) => isRequestedPackageArtifact(path.relative(artifactRoot, filePath), configuration, platforms))
    .sort();
  const packageEntries = packageFiles.map((filePath) => {
    const stats = fs.statSync(filePath);
    return {
      path: path.relative(artifactRoot, filePath).replace(/\\/g, "/"),
      bytes: stats.size,
      sha256: sha256(filePath),
    };
  });
  const packagePlatforms = getPackagePlatforms(packageEntries, configuration);

  fs.writeFileSync(path.join(artifactRoot, "Install.ps1"), renderInstallScript(configuration, packagePlatforms), "utf8");
  fs.writeFileSync(path.join(artifactRoot, "Uninstall.ps1"), renderUninstallScript(configuration), "utf8");

  const files = packageFiles.concat(["Install.ps1", "Uninstall.ps1"].map((name) => path.join(artifactRoot, name))).sort();
  const entries = files.map((filePath) => {
    const stats = fs.statSync(filePath);
    return {
      path: path.relative(artifactRoot, filePath).replace(/\\/g, "/"),
      bytes: stats.size,
      sha256: sha256(filePath),
    };
  });

  fs.writeFileSync(path.join(artifactRoot, "INSTALL.md"), renderInstallGuide(configuration, artifactRoot, entries), "utf8");
  fs.writeFileSync(path.join(artifactRoot, "VERIFY.md"), renderVerificationGuide(configuration, packagePlatforms), "utf8");
  fs.writeFileSync(path.join(artifactRoot, "RELEASE.md"), renderReleaseNotes(configuration, packageEntries, packagePlatforms), "utf8");

  const manifestFiles = packageFiles.concat(["Install.ps1", "Uninstall.ps1", "INSTALL.md", "VERIFY.md", "RELEASE.md"].map((name) => path.join(artifactRoot, name))).sort();
  const manifestEntries = manifestFiles.map((filePath) => {
    const stats = fs.statSync(filePath);
    return {
      path: path.relative(artifactRoot, filePath).replace(/\\/g, "/"),
      bytes: stats.size,
      sha256: sha256(filePath),
    };
  });

  fs.writeFileSync(path.join(artifactRoot, "manifest.json"), JSON.stringify({
    product: product.name,
    release: releaseMetadata(),
    packageIdentity: product.packageIdentity,
    version: productVersion,
    packageVersion,
    configuration,
    generatedAt: new Date().toISOString(),
    files: manifestEntries,
  }, null, 2) + "\n", "utf8");
}

function getPackagePlatforms(entries, configuration) {
  return entries
    .filter((entry) => /\.appxbundle$/i.test(entry.path) && !/Dependencies\//i.test(entry.path))
    .map((entry) => getPlatformFromPackageName(entry.path, configuration))
    .filter(Boolean)
    .sort(comparePlatforms);
}

function comparePlatforms(left, right) {
  const order = ["x86", "x64", "ARM", "ARM64"];
  return order.indexOf(left) - order.indexOf(right);
}

function renderInstallGuide(configuration, artifactRoot, entries) {
  const bundleEntries = entries.filter((entry) => /\.appxbundle$/i.test(entry.path) && !/Dependencies\//i.test(entry.path));
  const platforms = bundleEntries
    .map((entry) => getPlatformFromPackageName(entry.path, configuration))
    .filter(Boolean);
  const recommendedPlatform = platforms.includes("x64") ? "x64" : platforms[0] || "x64";
  const lines = [
    `# ${product.name} ${configuration} Packages`,
    "",
    "These packages are signed with the explicitly configured publisher certificate. Verify its identity before trusting it. Use the installer script from an elevated PowerShell prompt, or the manual commands below.",
    "",
    "## Safe verification",
    "",
    "Verify the selected package, certificate, and dependency hashes without trusting certificates or installing the app:",
    "",
    "```powershell",
    `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass -Force`,
    `.\\Install.ps1 -VerifyOnly -Platform ${recommendedPlatform}`,
    "```",
    "",
    "## Quick install",
    "",
    "```powershell",
    `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass -Force`,
    `.\\Install.ps1 -Platform ${recommendedPlatform}`,
    "```",
    "",
    "Use `-Platform x86`, `-Platform x64`, or `-Platform ARM` to select a specific package. The installer verifies selected files against `manifest.json` before installing. Add `-VerifyOnly` to stop after verification, add `-SkipCertificate` only after the test certificate is already trusted on the target machine, and use `-SkipHashCheck` only for a deliberately modified local package.",
    "",
    "## Uninstall",
    "",
    "```powershell",
    ".\\Uninstall.ps1",
    "```",
    "",
  ];

  for (const bundle of bundleEntries) {
    const platform = getPlatformFromPackageName(bundle.path, configuration);
    if (!platform) continue;
    const cert = entries.find((entry) => entry.path.toLowerCase().endsWith(".cer") && getPlatformFromPackageName(entry.path, configuration) === platform);
    const dependencies = entries
      .filter((entry) => entry.path.startsWith(`Dependencies/${platform}/`) && /\.appx$/i.test(entry.path))
      .map((entry) => entry.path)
      .sort();

    lines.push(`## ${platform}`);
    lines.push("");
    if (cert) {
      lines.push("Trust the test certificate from an elevated PowerShell prompt:");
      lines.push("");
      lines.push("```powershell");
      lines.push(`Import-Certificate -FilePath '.\\${cert.path.replace(/\//g, "\\")}' -CertStoreLocation Cert:\\LocalMachine\\TrustedPeople`);
      lines.push("```");
      lines.push("");
    }
    lines.push("Install the package:");
    lines.push("");
    lines.push("```powershell");
    if (dependencies.length) {
      lines.push("$deps = @(");
      dependencies.forEach((dependency, index) => {
        lines.push(`  '.\\${dependency.replace(/\//g, "\\")}'${index === dependencies.length - 1 ? "" : ","}`);
      });
      lines.push(")");
      lines.push(`Add-AppxPackage -Path '.\\${bundle.path.replace(/\//g, "\\")}' -DependencyPath $deps`);
    } else {
      lines.push(`Add-AppxPackage -Path '.\\${bundle.path.replace(/\//g, "\\")}'`);
    }
    lines.push("```");
    lines.push("");
    lines.push(`SHA256: \`${bundle.sha256}\``);
    lines.push("");
  }

  return lines.join("\n");
}

function renderVerificationGuide(configuration, platforms) {
  const recommendedPlatform = platforms.includes("x64") ? "x64" : platforms[0] || "x64";
  return [
    `# ${product.name} ${configuration} Verification`,
    "",
    "Use this checklist after extracting the distribution ZIP. The verification command below only reads files and checks hashes; it does not install the app or trust a certificate.",
    "",
    "## Package integrity",
    "",
    "```powershell",
    "Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass -Force",
    `.\\Install.ps1 -VerifyOnly -Platform ${recommendedPlatform}`,
    "```",
    "",
    "For another package target, pass `-Platform x86`, `-Platform x64`, or `-Platform ARM` when that bundle exists in the folder.",
    "",
    "## Install",
    "",
    "Run from an elevated PowerShell prompt when you are ready to sideload the app:",
    "",
    "```powershell",
    `.\\Install.ps1 -Platform ${recommendedPlatform}`,
    "```",
    "",
    "## Remove",
    "",
    "```powershell",
    ".\\Uninstall.ps1",
    "```",
    "",
    "Use `.\\Uninstall.ps1 -WhatIf` to preview removal without uninstalling.",
    "",
    "## Release evidence",
    "",
    "- `manifest.json` records SHA256 hashes for the deliverable files in this folder.",
    "- `INSTALL.md` contains platform-specific manual sideload commands.",
    "- `toolchain-report.json` records built and skipped UWP package targets when this folder is packed into the distribution ZIP.",
    "- `tools/check-uwp-arm64-toolchain.ps1` in the distribution ZIP reports whether the current machine can build ARM64 UWP packages.",
    "- ARM64 is audited but only appears as an installable package when a newer UWP toolchain with ARM64 support was available during validation.",
    "",
  ].join("\n");
}

export function renderReleaseNotes(configuration, packageEntries, platforms) {
  const bundleEntries = packageEntries
    .filter((entry) => /\.appxbundle$/i.test(entry.path) && !/Dependencies\//i.test(entry.path))
    .sort((left, right) => comparePlatforms(
      getPlatformFromPackageName(left.path, configuration) || "",
      getPlatformFromPackageName(right.path, configuration) || ""));
  const builtPlatforms = platforms.length ? platforms.join(", ") : "none";
  const arm64Line = platforms.includes("ARM64")
    ? "- ARM64 package is present in this artifact folder."
    : "- ARM64 is audited by validation but is not present in this artifact folder unless a newer UWP toolchain with WindowsXaml targets was available.";
  const lines = [
    `# ${product.name} ${configuration} Build`,
    "",
    `Version: ${productVersion}`,
    `UWP package version: ${packageVersion}`,
    `Channel: ${product.channel}`,
    `Source commit: ${releaseMetadata().sourceRevision}${releaseMetadata().sourceDirty ? " + working changes" : ""}`,
    `Build time (UTC): ${releaseMetadata().builtAt}`,
    `Resource identity: ${releaseMetadata().resourceDigest}`,
    `Package identity: ${product.packageIdentity}`,
    `Configuration: ${configuration}`,
    `Built package platforms: ${builtPlatforms}`,
    "",
    "## Deliverable Contents",
    "",
    "- Signed UWP `.appxbundle` packages for the built platforms.",
    "- Matching `.appxsym` symbols, `.cer` test certificates, and platform dependency packages.",
    "- `Install.ps1`, `Uninstall.ps1`, `INSTALL.md`, `VERIFY.md`, this `RELEASE.md`, and `manifest.json`.",
    "- The distribution ZIP also includes `toolchain-report.json` and `tools/check-uwp-arm64-toolchain.ps1` for ARM64 toolchain evidence.",
    "- `manifest.json` records file sizes and SHA256 hashes for every deliverable file in this folder.",
    "",
    "## Product Surface",
    "",
    "- Local Markdown editing with write/source/read modes, Typora-style menu bar, command palette, and visual editing surfaces.",
    "- Markdown import/save/export, clipboard copy, native system share, Windows share-target receive for Markdown/text/images, self-contained HTML export, workspace backup import/export, local workspace reset, and Print/PDF requests.",
    "- UWP native file pickers, current-file save protection, recent-file token cleanup, and `.md`, `.markdown`, `.txt` file activation.",
    "",
    "## Install And Verify",
    "",
    "Run this no-install verification first:",
    "",
    "```powershell",
    "Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass -Force",
    ".\\Install.ps1 -VerifyOnly -Platform x64",
    "```",
    "",
    "Install from an elevated PowerShell prompt after verification:",
    "",
    "```powershell",
    ".\\Install.ps1 -Platform x64",
    "```",
    "",
    "Use `-Platform x86`, `-Platform x64`, `-Platform ARM`, or `-Platform ARM64` only when the matching package exists in this folder.",
    "",
    "## Platform Packages",
    "",
  ];

  if (!bundleEntries.length) {
    lines.push("- No `.appxbundle` packages were generated.");
  }

  for (const bundle of bundleEntries) {
    const platform = getPlatformFromPackageName(bundle.path, configuration) || "unknown";
    lines.push(`- ${platform}: \`${bundle.path}\` (${bundle.bytes} bytes, SHA256 \`${bundle.sha256}\`)`);
  }

  lines.push("");
  lines.push("## ARM64 Status");
  lines.push("");
  lines.push(arm64Line);
  lines.push("- The full validation run writes `toolchain-report.json` into the distribution ZIP with the built/skipped target audit.");
  lines.push("");
  return lines.join("\n");
}

export function renderInstallScript(configuration, platforms) {
  const availablePlatforms = (platforms && platforms.length ? platforms : ["x86", "x64", "ARM"])
    .map((platform) => `'${platform}'`)
    .join(", ");
  return [
    `# ${product.name} ${configuration} sideload installer`,
    "[CmdletBinding()]",
    "param(",
    "  [ValidateSet('Auto', 'x86', 'x64', 'ARM', 'ARM64')]",
    "  [string]$Platform = 'Auto',",
    "  [switch]$SkipCertificate,",
    "  [switch]$SkipHashCheck,",
    "  [switch]$VerifyOnly,",
    "  [switch]$Force",
    ")",
    "",
    "Set-StrictMode -Version Latest",
    "$ErrorActionPreference = 'Stop'",
    "$scriptRoot = Split-Path -Parent $MyInvocation.MyCommand.Path",
    `$productName = '${product.name.replace(/'/g, "''")}'`,
    `$productVersion = '${productVersion}'`,
    `$packageVersion = '${packageVersion}'`,
    `$availablePlatforms = @(${availablePlatforms})`,
    "",
    "function Test-IsAdministrator {",
    "  $identity = [Security.Principal.WindowsIdentity]::GetCurrent()",
    "  $principal = New-Object Security.Principal.WindowsPrincipal $identity",
    "  return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)",
    "}",
    "",
    "function Resolve-InstallPlatform {",
    "  param([string]$Requested)",
    "  if ($Requested -ne 'Auto') {",
    "    if ($availablePlatforms -contains $Requested) { return $Requested }",
    "    throw \"No $Requested package is present in this artifact folder.\"",
    "  }",
    "  $architecture = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }",
    "  switch ($architecture) {",
    "    'AMD64' { return 'x64' }",
    "    'x86' { return 'x86' }",
    "    'ARM' { return 'ARM' }",
    "    'ARM64' {",
    "      if ($availablePlatforms -contains 'ARM64') { return 'ARM64' }",
    "      throw 'No ARM64 package is present in this artifact folder. Build with a newer UWP toolchain for ARM64, or pass -Platform ARM only on devices that support ARM32 UWP packages.'",
    "    }",
    "    default { throw \"Unsupported processor architecture '$architecture'. Pass -Platform x86, x64, or ARM explicitly.\" }",
    "  }",
    "}",
    "",
    "function Get-SinglePackageFile {",
    "  param(",
    "    [string]$Kind,",
    "    [string]$Extension,",
    "    [string]$ResolvedPlatform",
    "  )",
    "  $pattern = '_' + [regex]::Escape($packageVersion) + '_' + [regex]::Escape($ResolvedPlatform) + '(_Debug)?\\.' + [regex]::Escape($Extension) + '$'",
    "  $matches = @(Get-ChildItem -LiteralPath $scriptRoot -File | Where-Object { $_.Name -match $pattern } | Sort-Object Name)",
    "  if ($matches.Count -eq 0) { throw \"Missing $Kind for platform $ResolvedPlatform in $scriptRoot.\" }",
    "  if ($matches.Count -gt 1) { throw \"Found multiple $Kind files for platform $ResolvedPlatform in $scriptRoot.\" }",
    "  return $matches[0]",
    "}",
    "",
    "function Convert-ToManifestPath {",
    "  param([string]$FilePath)",
    "  $fullPath = [System.IO.Path]::GetFullPath($FilePath)",
    "  $rootPath = [System.IO.Path]::GetFullPath($scriptRoot).TrimEnd([System.IO.Path]::DirectorySeparatorChar) + [System.IO.Path]::DirectorySeparatorChar",
    "  if (-not $fullPath.StartsWith($rootPath, [System.StringComparison]::OrdinalIgnoreCase)) {",
    "    throw \"Cannot verify a file outside the artifact folder: $fullPath\"",
    "  }",
    "  return ($fullPath.Substring($rootPath.Length) -replace '\\\\', '/')",
    "}",
    "",
    "function Get-Sha256Hash {",
    "  param([string]$FilePath)",
    "  if (Get-Command Get-FileHash -ErrorAction SilentlyContinue) {",
    "    return (Get-FileHash -LiteralPath $FilePath -Algorithm SHA256).Hash.ToUpperInvariant()",
    "  }",
    "  $stream = [System.IO.File]::OpenRead($FilePath)",
    "  try {",
    "    $sha256 = [System.Security.Cryptography.SHA256]::Create()",
    "    try {",
    "      $bytes = $sha256.ComputeHash($stream)",
    "      return ([System.BitConverter]::ToString($bytes) -replace '-', '').ToUpperInvariant()",
    "    } finally {",
    "      $sha256.Dispose()",
    "    }",
    "  } finally {",
    "    $stream.Dispose()",
    "  }",
    "}",
    "",
    "function Test-ManifestHashes {",
    "  param([string[]]$FilePaths)",
    "  $manifestPath = Join-Path $scriptRoot 'manifest.json'",
    "  if (-not (Test-Path -LiteralPath $manifestPath)) { throw 'Missing manifest.json; cannot verify package hashes before install.' }",
    "  $manifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json",
    "  if ([string]$manifest.version -ne $productVersion -or [string]$manifest.packageVersion -ne $packageVersion) { throw 'Distribution manifest product/package version mismatch.' }",
    "  if ($SkipHashCheck) { return }",
    "  foreach ($filePath in $FilePaths) {",
    "    $relativePath = Convert-ToManifestPath -FilePath $filePath",
    "    $entry = @($manifest.files | Where-Object { $_.path -eq $relativePath })",
    "    if ($entry.Count -eq 0) { throw \"manifest.json does not list $relativePath.\" }",
    "    if ($entry.Count -gt 1) { throw \"manifest.json lists $relativePath more than once.\" }",
    "    $actualHash = Get-Sha256Hash -FilePath $filePath",
    "    $expectedHash = [string]$entry[0].sha256",
    "    if ($actualHash -ne $expectedHash.ToUpperInvariant()) {",
    "      throw \"SHA256 mismatch for $relativePath. Expected $expectedHash but found $actualHash.\"",
    "    }",
    "    $actualBytes = (Get-Item -LiteralPath $filePath).Length",
    "    if ($actualBytes -ne [int64]$entry[0].bytes) {",
    "      throw \"Size mismatch for $relativePath. Expected $($entry[0].bytes) bytes but found $actualBytes.\"",
    "    }",
    "  }",
    "  Write-Host 'Verified package hashes from manifest.json'",
    "}",
    "",
    "function Test-CertificateTrusted {",
    "  param([string]$CertificatePath)",
    "  $certificate = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2 $CertificatePath",
    "  $thumbprint = $certificate.Thumbprint",
    "  return (Test-Path -LiteralPath \"Cert:\\LocalMachine\\TrustedPeople\\$thumbprint\") -or (Test-Path -LiteralPath \"Cert:\\CurrentUser\\TrustedPeople\\$thumbprint\")",
    "}",
    "",
    "$resolvedPlatform = Resolve-InstallPlatform -Requested $Platform",
    "$bundle = Get-SinglePackageFile -Kind 'app bundle' -Extension 'appxbundle' -ResolvedPlatform $resolvedPlatform",
    "$certificate = Get-SinglePackageFile -Kind 'test certificate' -Extension 'cer' -ResolvedPlatform $resolvedPlatform",
    "$dependencyRoot = Join-Path $scriptRoot (Join-Path 'Dependencies' $resolvedPlatform)",
    "$dependencies = @()",
    "if (Test-Path -LiteralPath $dependencyRoot) {",
    "  $dependencies = @(Get-ChildItem -LiteralPath $dependencyRoot -File -Filter '*.appx' | Sort-Object Name | ForEach-Object { $_.FullName })",
    "}",
    "",
    "$filesToVerify = @($bundle.FullName, $certificate.FullName) + $dependencies",
    "Test-ManifestHashes -FilePaths $filesToVerify",
    "",
    "if ($VerifyOnly) {",
    "  Write-Host \"Verified $productName $productVersion ($resolvedPlatform, UWP package $packageVersion) without installing: $($bundle.Name)\"",
    "  Write-Host \"Verified certificate file: $($certificate.Name)\"",
    "  Write-Host \"Verified dependency packages: $($dependencies.Count)\"",
    "  return",
    "}",
    "",
    "if (-not (Get-Command Add-AppxPackage -ErrorAction SilentlyContinue)) {",
    "  throw 'Add-AppxPackage is not available in this PowerShell session.'",
    "}",
    "if ((-not $SkipCertificate) -and (-not (Get-Command Import-Certificate -ErrorAction SilentlyContinue))) {",
    "  throw 'Import-Certificate is not available in this PowerShell session. Import the certificate manually and then use -SkipCertificate.'",
    "}",
    "",
    "if (-not $SkipCertificate) {",
    "  if (Test-CertificateTrusted -CertificatePath $certificate.FullName) {",
    "    Write-Host \"Certificate already trusted: $($certificate.Name)\"",
    "  } else {",
    "    if (-not (Test-IsAdministrator)) {",
    "      throw 'Trusting the test certificate requires an elevated PowerShell prompt. Re-run as Administrator, or import the certificate manually and then use -SkipCertificate.'",
    "    }",
    "    Import-Certificate -FilePath $certificate.FullName -CertStoreLocation Cert:\\LocalMachine\\TrustedPeople | Out-Null",
    "    Write-Host \"Trusted certificate: $($certificate.Name)\"",
    "  }",
    "}",
    "",
    "$addAppxParams = @{ Path = $bundle.FullName }",
    "if ($dependencies.Count -gt 0) { $addAppxParams.DependencyPath = $dependencies }",
    "if ($Force) { $addAppxParams.ForceApplicationShutdown = $true }",
    "Add-AppxPackage @addAppxParams",
    "Write-Host \"Installed $productName $productVersion ($resolvedPlatform, UWP package $packageVersion): $($bundle.Name)\"",
    "",
  ].join("\n");
}

function renderUninstallScript(configuration) {
  return [
    `# ${product.name} ${configuration} sideload uninstaller`,
    "[CmdletBinding(SupportsShouldProcess=$true)]",
    "param(",
    "  [string]$PackageName = 'MarkdownStudio.Uwp',",
    "  [switch]$AllUsers",
    ")",
    "",
    "Set-StrictMode -Version Latest",
    "$ErrorActionPreference = 'Stop'",
    `$productName = '${product.name.replace(/'/g, "''")}'`,
    "",
    "function Test-IsAdministrator {",
    "  $identity = [Security.Principal.WindowsIdentity]::GetCurrent()",
    "  $principal = New-Object Security.Principal.WindowsPrincipal $identity",
    "  return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)",
    "}",
    "",
    "if (-not (Get-Command Get-AppxPackage -ErrorAction SilentlyContinue)) {",
    "  throw 'Get-AppxPackage is not available in this PowerShell session.'",
    "}",
    "if (-not (Get-Command Remove-AppxPackage -ErrorAction SilentlyContinue)) {",
    "  throw 'Remove-AppxPackage is not available in this PowerShell session.'",
    "}",
    "if ($AllUsers -and -not (Test-IsAdministrator)) {",
    "  throw 'Removing the package for all users requires an elevated PowerShell prompt.'",
    "}",
    "",
    "$packages = if ($AllUsers) {",
    "  @(Get-AppxPackage -AllUsers -Name $PackageName)",
    "} else {",
    "  @(Get-AppxPackage -Name $PackageName)",
    "}",
    "",
    "if ($packages.Count -eq 0) {",
    "  Write-Host \"$productName is not installed for the selected scope.\"",
    "  return",
    "}",
    "",
    "foreach ($package in $packages) {",
    "  if ($PSCmdlet.ShouldProcess($package.PackageFullName, \"Remove $productName package\")) {",
    "    if ($AllUsers) {",
    "      Remove-AppxPackage -Package $package.PackageFullName -AllUsers",
    "    } else {",
    "      Remove-AppxPackage -Package $package.PackageFullName",
    "    }",
    "    Write-Host \"Removed $($package.PackageFullName)\"",
    "  }",
    "}",
    "",
  ].join("\n");
}

function getPlatformFromPackageName(fileName, configuration) {
  const escaped = configuration === "Debug" ? "_Debug" : "";
  const match = fileName.match(new RegExp("_((?:ARM64)|(?:x86)|(?:x64)|(?:ARM))" + escaped.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\.", "i"));
  return match ? match[1] : "";
}

function readZip(source, label) {
  const buffer = Buffer.isBuffer(source) ? source : fs.readFileSync(source);
  const eocdOffset = findEndOfCentralDirectory(buffer, label);
  let entryCount = buffer.readUInt16LE(eocdOffset + 10);
  let centralDirectoryOffset = buffer.readUInt32LE(eocdOffset + 16);
  if (entryCount === 0xffff || centralDirectoryOffset === 0xffffffff) {
    const zip64 = readZip64EndOfCentralDirectory(buffer, eocdOffset, label);
    entryCount = zip64.entryCount;
    centralDirectoryOffset = zip64.centralDirectoryOffset;
  }
  const entries = new Map();
  let offset = centralDirectoryOffset;

  for (let index = 0; index < entryCount; index += 1) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) {
      throw new Error(`Invalid ZIP central directory entry in ${label}`);
    }
    const method = buffer.readUInt16LE(offset + 10);
    let compressedSize = buffer.readUInt32LE(offset + 20);
    let uncompressedSize = buffer.readUInt32LE(offset + 24);
    const fileNameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    let localHeaderOffset = buffer.readUInt32LE(offset + 42);
    const name = buffer
      .toString("utf8", offset + 46, offset + 46 + fileNameLength)
      .replace(/\\/g, "/");
    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || localHeaderOffset === 0xffffffff) {
      const zip64 = readZip64Extra(
        buffer,
        offset + 46 + fileNameLength,
        extraLength,
        { compressedSize, uncompressedSize, localHeaderOffset },
        `${label}:${name}`,
      );
      compressedSize = zip64.compressedSize;
      uncompressedSize = zip64.uncompressedSize;
      localHeaderOffset = zip64.localHeaderOffset;
    }
    entries.set(name, {
      name,
      method,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
    });
    offset += 46 + fileNameLength + extraLength + commentLength;
  }

  function readEntryBuffer(name) {
    const entry = entries.get(name);
    if (!entry) throw new Error(`Missing ZIP entry ${name} in ${label}`);
    if (buffer.readUInt32LE(entry.localHeaderOffset) !== 0x04034b50) {
      throw new Error(`Invalid ZIP local header for ${name} in ${label}`);
    }
    const fileNameLength = buffer.readUInt16LE(entry.localHeaderOffset + 26);
    const extraLength = buffer.readUInt16LE(entry.localHeaderOffset + 28);
    const dataOffset = entry.localHeaderOffset + 30 + fileNameLength + extraLength;
    const compressed = buffer.subarray(dataOffset, dataOffset + entry.compressedSize);
    if (entry.method === 0) return compressed;
    if (entry.method === 8) {
      const inflated = zlib.inflateRawSync(compressed);
      if (inflated.length !== entry.uncompressedSize) {
        throw new Error(`ZIP size mismatch for ${name} in ${label}`);
      }
      return inflated;
    }
    throw new Error(`Unsupported ZIP compression method ${entry.method} for ${name} in ${label}`);
  }

  return {
    names: Array.from(entries.keys()),
    hasEntry: (name) => entries.has(name),
    readEntryBuffer,
    readEntryText: (name) => readEntryBuffer(name).toString("utf8"),
  };
}

function readZip64EndOfCentralDirectory(buffer, eocdOffset, label) {
  const locatorOffset = eocdOffset - 20;
  if (locatorOffset < 0 || buffer.readUInt32LE(locatorOffset) !== 0x07064b50) {
    throw new Error(`Missing Zip64 end of central directory locator in ${label}`);
  }
  const zip64Offset = readUInt64LEAsNumber(buffer, locatorOffset + 8, label);
  if (buffer.readUInt32LE(zip64Offset) !== 0x06064b50) {
    throw new Error(`Missing Zip64 end of central directory record in ${label}`);
  }
  return {
    entryCount: readUInt64LEAsNumber(buffer, zip64Offset + 32, label),
    centralDirectoryOffset: readUInt64LEAsNumber(buffer, zip64Offset + 48, label),
  };
}

function readZip64Extra(buffer, extraOffset, extraLength, entry, label) {
  let offset = extraOffset;
  const end = extraOffset + extraLength;
  while (offset + 4 <= end) {
    const headerId = buffer.readUInt16LE(offset);
    const dataSize = buffer.readUInt16LE(offset + 2);
    const dataOffset = offset + 4;
    if (headerId === 0x0001) {
      let cursor = dataOffset;
      const next = () => {
        if (cursor + 8 > dataOffset + dataSize) {
          throw new Error(`Invalid Zip64 extra field for ${label}`);
        }
        const value = readUInt64LEAsNumber(buffer, cursor, label);
        cursor += 8;
        return value;
      };
      return {
        uncompressedSize: entry.uncompressedSize === 0xffffffff ? next() : entry.uncompressedSize,
        compressedSize: entry.compressedSize === 0xffffffff ? next() : entry.compressedSize,
        localHeaderOffset: entry.localHeaderOffset === 0xffffffff ? next() : entry.localHeaderOffset,
      };
    }
    offset += 4 + dataSize;
  }
  throw new Error(`Missing Zip64 extra field for ${label}`);
}

function readUInt64LEAsNumber(buffer, offset, label) {
  const value = buffer.readBigUInt64LE(offset);
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error(`Zip64 value is too large for ${label}`);
  }
  return Number(value);
}

function findEndOfCentralDirectory(buffer, label) {
  const minimumOffset = Math.max(0, buffer.length - 0xffff - 22);
  for (let offset = buffer.length - 22; offset >= minimumOffset; offset -= 1) {
    if (buffer.readUInt32LE(offset) === 0x06054b50) return offset;
  }
  throw new Error(`Could not find ZIP end of central directory in ${label}`);
}

function appxManifestAttributes(manifest, elementName) {
  return Array.from(manifest.matchAll(new RegExp(`<${elementName}\\b[^>]*>`, "g")), ([element]) =>
    Object.fromEntries(Array.from(element.matchAll(/\b(\w+)\s*=\s*(["'])([\s\S]*?)\2/g), ([, key, , value]) => [key, value])));
}

function frameworkIdentity(packagePath) {
  const archive = readZip(packagePath, path.basename(packagePath));
  const manifest = archive.readEntryText("AppxManifest.xml");
  if (!archive.hasEntry("AppxSignature.p7x") || !/<Framework>\s*true\s*<\/Framework>/i.test(manifest)) return null;
  return appxManifestAttributes(manifest, "Identity")[0];
}

function packageVersionAtLeast(actual, required) {
  const valid = /^\d+(?:\.\d+){3}$/;
  if (!valid.test(actual) || !valid.test(required)) return false;
  const actualParts = actual.split(".").map(Number);
  const requiredParts = required.split(".").map(Number);
  for (let index = 0; index < requiredParts.length; index += 1) {
    if (actualParts[index] !== requiredParts[index]) return actualParts[index] > requiredParts[index];
  }
  return true;
}

function armVisualCppCandidates() {
  const configuredPackage = process.env.UWP_ARM_VCLIBS_PACKAGE;
  if (configuredPackage) {
    const candidate = path.resolve(configuredPackage);
    if (!/\.appx$/i.test(candidate) || !fs.statSync(candidate, { throwIfNoEntry: false })?.isFile()) {
      throw new Error("UWP_ARM_VCLIBS_PACKAGE must reference an existing Microsoft ARM Visual C++ framework .appx.");
    }
    return [candidate];
  }

  const programDirs = new Set([process.env["ProgramFiles(x86)"], process.env.ProgramW6432, process.env.ProgramFiles].filter(Boolean));
  const windowsKits = [...programDirs].flatMap((directory) => [
    path.join(directory, "Microsoft SDKs", "Windows Kits", "10"),
    path.join(directory, "Windows Kits", "10"),
  ]);
  return windowsKits.flatMap((directory) => listFilesRecursive(
    path.join(directory, "ExtensionSDKs", "Microsoft.VCLibs", "14.0", "Appx", "Retail", "ARM"),
  )).filter((name) => /\.appx$/i.test(name));
}

function selectReleaseArmFrameworks(manifest, packagedPaths, findRedists = () => []) {
  const packaged = packagedPaths.map((filePath) => ({ filePath, identity: frameworkIdentity(filePath) }));
  const selected = [];
  for (const dependency of appxManifestAttributes(manifest, "PackageDependency")) {
    const minimum = dependency.MinVersion || "0.0.0.0";
    const visualCpp = dependency.Name === "Microsoft.VCLibs.140.00";
    const matches = (candidate) => {
      if (!candidate) return false;
      const architecture = (candidate.ProcessorArchitecture || "neutral").toLowerCase();
      return candidate.Name === dependency.Name &&
        (!dependency.Publisher || candidate.Publisher === dependency.Publisher) &&
        (architecture === "arm" || (!visualCpp && architecture === "neutral")) &&
        packageVersionAtLeast(candidate.Version, minimum);
    };
    const packagedMatch = packaged.find((candidate) => matches(candidate.identity));
    const candidatePath = packagedMatch?.filePath ||
      (visualCpp && findRedists().find((name) => matches(frameworkIdentity(name))));
    if (candidatePath) {
      selected.push(candidatePath);
      continue;
    }

    const remedy = visualCpp
      ? "Install the official ARM Visual C++ UWP SDK redistributable or set UWP_ARM_VCLIBS_PACKAGE to a compatible Microsoft ARM framework .appx, then rebuild."
      : "Restore the corresponding ARM UWP framework packages and rebuild.";
    throw new Error(`Release|ARM is missing signed framework ${dependency.Name} ${minimum} or later for ARM. ${remedy}`);
  }
  return selected;
}

function readBundledApplication(configuration, platform, bundlePath) {
  const bundle = readZip(bundlePath, path.basename(bundlePath));
  const bundleManifest = bundle.readEntryText("AppxMetadata/AppxBundleManifest.xml");
  assertText(bundleManifest, /MarkdownStudio\.Uwp/i, `${configuration}|${platform} bundle manifest identity`);
  assertText(bundleManifest, new RegExp(platform, "i"), `${configuration}|${platform} bundle manifest platform`);

  const appxEntries = bundle.names.filter((name) => /\.appx$/i.test(name));
  const applicationEntries = bundleManifest.match(/<Package\b[^>]*\bType="application"[^>]*>/gi) || [];
  if (applicationEntries.length !== 1) throw new Error(`${configuration}|${platform} single-platform bundle contains ${applicationEntries.length} application architectures`);
  const appxName = appxEntries.find((name) => name.toLowerCase().includes(`_${platform.toLowerCase()}.`))
    || appxEntries.find((name) => name.toLowerCase().includes(`_${platform.toLowerCase()}_debug.`));
  if (!appxName) throw new Error(`Missing inner ${configuration}|${platform} appx package in ${path.basename(bundlePath)}`);

  return readZip(bundle.readEntryBuffer(appxName), appxName);
}

function verifyAppxBundleContents(configuration, platform, bundlePath, dependencyPaths) {
  const appx = readBundledApplication(configuration, platform, bundlePath);
  [
    "AppxManifest.xml",
    "www/index.html",
    "www/app.js",
    "www/styles.css",
    "MarkdownStudio.Uwp.exe",
  ].forEach((entryName) => {
    if (!appx.hasEntry(entryName)) {
      throw new Error(`Missing ${entryName} inside ${configuration}|${platform} package`);
    }
  });

  const manifest = appx.readEntryText("AppxManifest.xml");
  if (configuration === "Release" && platform === "ARM") {
    selectReleaseArmFrameworks(manifest, dependencyPaths);
  }
  const architecture = { x86: "x86", x64: "x64", ARM: "arm", ARM64: "arm64" }[platform] || platform.toLowerCase();
  assertText(manifest, /Name="MarkdownStudio\.Uwp"/i, `${configuration}|${platform} package identity`);
  assertText(manifest, new RegExp(`Version="${escapeRegExp(packageVersion)}"`, "i"), `${configuration}|${platform} package version`);
  assertText(manifest, new RegExp(`ProcessorArchitecture="${architecture}"`, "i"), `${configuration}|${platform} package architecture`);
  assertText(manifest, new RegExp(`DisplayName="${escapeRegExp(product.name)}"`, "i"), `${configuration}|${platform} display name`);
  assertText(manifest, new RegExp(`Description="${escapeRegExp(product.description)}"`, "i"), `${configuration}|${platform} product description`);
  assertText(manifest, /BackgroundColor="#f8f9fd"/i, `${configuration}|${platform} visual background`);
  assertText(manifest, /<uap:SplashScreen [^>]*BackgroundColor="#f8f9fd"/i, `${configuration}|${platform} splash background`);
  assertText(manifest, /TargetDeviceFamily Name="Windows\.Universal"/i, `${configuration}|${platform} target family`);
  assertText(manifest, /ms-appx-web:\/\/\/www\/index\.html/i, `${configuration}|${platform} appx-web rule`);
  assertText(manifest, /<uap:DisplayName>Markdown document<\/uap:DisplayName>/i, `${configuration}|${platform} file association display name`);
  assertText(manifest, /<uap:Logo>Assets\\Square44x44Logo\.png<\/uap:Logo>/i, `${configuration}|${platform} file association logo`);
  assertText(manifest, new RegExp(`<uap:InfoTip>Open with ${escapeRegExp(product.name)}</uap:InfoTip>`, "i"), `${configuration}|${platform} file association infotip`);
  assertText(manifest, /Category="windows\.shareTarget"/i, `${configuration}|${platform} share target extension`);
  assertText(manifest, new RegExp(`<uap:ShareTarget Description="Open shared Markdown, text, or images in ${escapeRegExp(product.name)}">`, "i"), `${configuration}|${platform} share target description`);
  [".md", ".markdown", ".txt", ".png", ".jpg", ".jpeg", ".gif", ".bmp"].forEach((extension) => {
    assertText(manifest, new RegExp(`<uap:FileType>${extension.replace(".", "\\.")}</uap:FileType>`, "i"), `${configuration}|${platform} share target ${extension} file type`);
  });
  ["StorageItems", "Text", "Html", "WebLink", "Bitmap"].forEach((format) => {
    assertText(manifest, new RegExp(`<uap:DataFormat>${format}</uap:DataFormat>`, "i"), `${configuration}|${platform} share target ${format} format`);
  });
  [
    [".md", "text/markdown"],
    [".markdown", "text/markdown"],
    [".txt", "text/plain"],
  ].forEach(([extension, contentType]) => {
    assertText(
      manifest,
      new RegExp(`<uap:FileType\\s+ContentType="${contentType}">${extension.replace(".", "\\.")}</uap:FileType>`, "i"),
      `${configuration}|${platform} ${extension} association`,
    );
  });

  [
    ["Assets/LockScreenLogo.png", 24, 24, 250],
    ["Assets/SplashScreen.png", 620, 300, 4000],
    ["Assets/Square150x150Logo.png", 150, 150, 1000],
    ["Assets/Square71x71Logo.png", 71, 71, 350],
    ["Assets/Square310x310Logo.png", 310, 310, 1500],
    ["Assets/Square44x44Logo.png", 44, 44, 350],
    ["Assets/StoreLogo.png", 50, 50, 450],
    ["Assets/Wide310x150Logo.png", 310, 150, 2500],
  ].forEach(([entryName, width, height, minimumBytes]) => {
    if (!appx.hasEntry(entryName)) {
      throw new Error(`Missing branded asset ${entryName} inside ${configuration}|${platform} package`);
    }
    const asset = appx.readEntryBuffer(entryName);
    assertPngDimensions(asset, width, height, `${configuration}|${platform} ${entryName}`);
    if (asset.length < minimumBytes) {
      throw new Error(`${configuration}|${platform} ${entryName} looks like a placeholder asset (${asset.length} bytes)`);
    }
  });

  // Verify every packaged editor resource, rather than trusting a version label alone.
  const webDirectories = ["brand", "shared/editor-core", "vendor"];
  const webDirectoryFiles = webDirectories.flatMap(directory => listFilesRecursive(path.join(workspaceRoot, directory)));
  const webResources = ["index.html", "app.js", "styles.css", "release-metadata.js", "release-metadata.json", "third-party-notices.js", "THIRD_PARTY_NOTICES.md",
    ...webDirectoryFiles.map(file => path.relative(workspaceRoot, file).replace(/\\/g, "/"))];
  for (const relative of webResources) {
    if (!appx.hasEntry("www/" + relative) || sha256Buffer(appx.readEntryBuffer("www/" + relative)) !== sha256(path.join(workspaceRoot, relative))) throw new Error(`${configuration}|${platform} stale or missing packaged resource: ${relative}`);
  }
  const indexHtml = appx.readEntryText("www/index.html");
  if (appx.readEntryText("www/version.txt").trim() !== fs.readFileSync(path.join(workspaceRoot, "version.txt"), "utf8").trim()) throw new Error(`${configuration}|${platform} packaged editor version is stale`);
  const coreBytes = appx.readEntryBuffer("www/shared/editor-core/editor-core.js");
  if (sha256Buffer(coreBytes) !== sha256(path.join(workspaceRoot, "shared/editor-core/editor-core.js"))) throw new Error(`${configuration}|${platform} packaged editor core is stale`);
  assertText(indexHtml, /shared\/editor-core\/editor-core\.js\?v=/, `${configuration}|${platform} packaged shared editor entry`);
  const appJs = appx.readEntryText("www/app.js");
  assertText(indexHtml, /shared\/editor-core\/editor-content\.css\?v=/, `${configuration}|${platform} packaged shared editor stylesheet link`);
  const editorStyles = appx.readEntryText("www/shared/editor-core/editor-content.css");
  const styles = appx.readEntryText("www/styles.css");
  assertText(indexHtml, new RegExp(`<title>${escapeRegExp(product.name)}</title>`, "i"), `${configuration}|${platform} packaged index title`);
  assertText(indexHtml, /value="Welcome"/i, `${configuration}|${platform} packaged default document title`);
  assertText(indexHtml, /id="markdownInput"/i, `${configuration}|${platform} packaged editor surface`);
  assertText(indexHtml, /id="searchCaseToggle"/i, `${configuration}|${platform} packaged search case option`);
  assertText(indexHtml, /id="searchWholeWordToggle"/i, `${configuration}|${platform} packaged whole-word search option`);
  assertText(indexHtml, /id="searchRegexToggle"/i, `${configuration}|${platform} packaged regex search option`);
  assertText(indexHtml, /id="ribbonFilesBtn"/i, `${configuration}|${platform} packaged outline shortcut`);
  assertText(indexHtml, /id="ribbonSearchBtn"/i, `${configuration}|${platform} packaged search shortcut`);
  assertText(indexHtml, /id="settingsShowOutline"/i, `${configuration}|${platform} packaged outline visibility preference`);
  assertText(indexHtml, /id="settingsShowInspector"/i, `${configuration}|${platform} packaged inspector visibility preference`);
  assertText(indexHtml, /id="settingsThemeLight"/i, `${configuration}|${platform} packaged light theme switch`);
  assertText(indexHtml, /id="settingsThemeDark"/i, `${configuration}|${platform} packaged dark theme switch`);
  assertText(indexHtml, /id="settingsSyntaxSup"/i, `${configuration}|${platform} packaged superscript syntax preference`);
  assertText(indexHtml, /id="settingsSourceLineNumbers"/i, `${configuration}|${platform} packaged source line number preference`);
  assertText(indexHtml, /id="settingsTypewriter"/i, `${configuration}|${platform} packaged typewriter setting`);
  assertText(indexHtml, /id="aboutModal"/i, `${configuration}|${platform} packaged about surface`);
  assertText(indexHtml, /id="aboutRecovery"/i, `${configuration}|${platform} packaged autosave recovery about field`);
  assertText(indexHtml, /id="backupInput"/i, `${configuration}|${platform} packaged workspace backup input`);
  assertText(indexHtml, /id="recentClearBtn"/i, `${configuration}|${platform} packaged recent clear control`);
  assertText(indexHtml, /id="menuBar"/i, `${configuration}|${platform} packaged accessible menu bar`);
  assertText(indexHtml, /data-command="strike"/i, `${configuration}|${platform} packaged source strikethrough toolbar button`);
  assertText(indexHtml, /data-command="mark"/i, `${configuration}|${platform} packaged source highlight toolbar button`);
  assertText(appJs, /blockTransformLabel/i, `${configuration}|${platform} packaged visual heading toolbar range`);
  assertText(appJs, /handleVisualContextMenu/i, `${configuration}|${platform} packaged visual context menu`);
  assertText(appJs, /buildMenuBar/i, `${configuration}|${platform} packaged menu bar builder`);
  assertText(indexHtml, /id="visualCalloutFold"/i, `${configuration}|${platform} packaged visual callout fold control`);
  assertText(appJs, /window\.MarkdownStudioUwp/i, `${configuration}|${platform} packaged UWP bridge`);
  const packagedRelease = JSON.parse(appx.readEntryText("www/release-metadata.json"));
  if (packagedRelease.version !== productVersion || packagedRelease.packageVersion !== packageVersion) throw new Error(`${configuration}|${platform} packaged product/package version mismatch`);
  assertText(appJs, /PRODUCT_VERSION = releaseInfo\.version/i, `${configuration}|${platform} packaged version from release metadata`);
  assertText(appJs, /DEFAULT_TITLE = "Welcome"/i, `${configuration}|${platform} packaged default title constant`);
  assertText(appJs, /"# Welcome to " \+ PRODUCT_NAME/, `${configuration}|${platform} packaged welcome sample`);
  assertText(appJs, /countDocumentStats/i, `${configuration}|${platform} packaged CJK-aware document statistics`);
  assertText(appJs, /selectedStats/i, `${configuration}|${platform} packaged selection status statistics`);
  assertText(appJs, /Sel /i, `${configuration}|${platform} packaged selection status label`);
  assertText(appJs, /buildStandaloneHtmlExport/i, `${configuration}|${platform} packaged standalone HTML export`);
  assertText(appJs, /buildPlainTextExport/i, `${configuration}|${platform} packaged plain-text export`);
  assertText(appJs, /getExportCss/i, `${configuration}|${platform} packaged embedded HTML export styles`);
  assertText(appJs, /copyMarkdown/i, `${configuration}|${platform} packaged Markdown copy command`);
  assertText(appJs, /copyHtml/i, `${configuration}|${platform} packaged HTML copy command`);
  assertText(appJs, /copyPlainText/i, `${configuration}|${platform} packaged plain-text copy command`);
  assertText(appJs, /shareDocument/i, `${configuration}|${platform} packaged share command`);
  assertText(appJs, /applyClipboardPaste/i, `${configuration}|${platform} packaged rich HTML paste router`);
  assertText(appJs, /htmlToMarkdown\(html\)/i, `${configuration}|${platform} packaged rich HTML paste conversion`);
  assertText(appJs, /createMarkdownLink\(content,\s*href(?:,|\))/i, `${configuration}|${platform} packaged safe rich HTML link paste conversion`);
  assertText(appJs, /createMarkdownImage\(imageAlt,\s*applyImageSrcRules\(imageSrc\),\s*imageTitle\)/i, `${configuration}|${platform} packaged safe rich HTML image paste conversion`);
  assertText(appJs, /createMarkdownLink/i, `${configuration}|${platform} packaged safe Markdown link formatter`);
  assertText(appJs, /createMarkdownImage/i, `${configuration}|${platform} packaged safe Markdown image formatter`);
  assertText(appJs, /renderWikiEmbedHtml/i, `${configuration}|${platform} packaged Obsidian wiki embed renderer`);
  assertText(appJs, /formatMarkdownWikiSyntax/i, `${configuration}|${platform} packaged wiki syntax serializer`);
  assertText(appJs, /buildMarkdownToc/i, `${configuration}|${platform} packaged Markdown TOC builder`);
  assertText(appJs, /createUniqueSlug/i, `${configuration}|${platform} packaged duplicate heading anchor generator`);
  assertText(appJs, /encodeSlugCharacter/i, `${configuration}|${platform} packaged Unicode heading anchor encoder`);
  assertText(appJs, /insertMarkdownToc/i, `${configuration}|${platform} packaged Markdown TOC insert command`);
  assertText(appJs, /copyMarkdownToc/i, `${configuration}|${platform} packaged Markdown TOC copy command`);
  assertText(appJs, /isEscapedMarkdownPipe/i, `${configuration}|${platform} packaged escaped table pipe parser`);
  assertText(appJs, /countMarkdownBacktickRun/i, `${configuration}|${platform} packaged table code-span pipe parser`);
  assertText(appJs, /findMarkdownCodeSpanEnd\(text,\s*bodyStart,\s*fenceLength\)/i, `${configuration}|${platform} packaged variable backtick code-span parser`);
  assertText(appJs, /data-md-code-span/i, `${configuration}|${platform} packaged inline code-span metadata`);
  assertText(appJs, /formatMarkdownCodeSpan/i, `${configuration}|${platform} packaged inline code-span serializer`);
  assertText(appJs, /parseMarkdownFenceStart/i, `${configuration}|${platform} packaged fenced code info parser`);
  assertText(appJs, /data-md-code-info/i, `${configuration}|${platform} packaged fenced code info metadata`);
  assertText(appJs, /data-md-code-fence/i, `${configuration}|${platform} packaged fenced code source fence metadata`);
  assertText(appJs, /data-md-diagram-fence/i, `${configuration}|${platform} packaged diagram source fence metadata`);
  assertText(appJs, /parseMarkdownCodeLineHighlights/i, `${configuration}|${platform} packaged fenced code line highlight parser`);
  assertText(appJs, /data-md-code-highlight/i, `${configuration}|${platform} packaged fenced code line highlight metadata`);
  assertText(appJs, /renderFencedCodeBlockMarkdown/i, `${configuration}|${platform} packaged fenced code serializer`);
  assertText(appJs, /createMarkdownCodeFence/i, `${configuration}|${platform} packaged source fence serializer`);
  assertText(appJs, /parseMarkdownListItem/i, `${configuration}|${platform} packaged semantic nested list parser`);
  assertText(appJs, /parseMarkdownListContinuation/i, `${configuration}|${platform} packaged list continuation parser`);
  assertText(appJs, /renderListGroups/i, `${configuration}|${platform} packaged semantic nested list renderer`);
  assertText(appJs, /getMarkdownOrderedListStart/i, `${configuration}|${platform} packaged ordered list start parser`);
  assertText(appJs, /getNextMarkdownOrderedListMarker/i, `${configuration}|${platform} packaged ordered list continuation marker`);
  assertText(appJs, /setVisualOrderedListStart/i, `${configuration}|${platform} packaged ordered visual shortcut start metadata`);
  assertText(appJs, /data-md-list-continuation/i, `${configuration}|${platform} packaged list continuation metadata`);
  assertText(appJs, /md-list-block/i, `${configuration}|${platform} packaged semantic nested list wrapper`);
  assertText(appJs, /renderListItemMarkdown/i, `${configuration}|${platform} packaged semantic nested list serializer`);
  assertText(appJs, /renderListContinuationMarkdown/i, `${configuration}|${platform} packaged list continuation serializer`);
  assertText(appJs, /getDirectTaskCheckbox/i, `${configuration}|${platform} packaged direct task checkbox guard`);
  assertText(appJs, /parseMarkdownCalloutHeader/i, `${configuration}|${platform} packaged collapsible callout parser`);
  assertText(appJs, /data-md-callout-fold/i, `${configuration}|${platform} packaged collapsible callout metadata`);
  assertText(appJs, /handleCalloutFoldToggle/i, `${configuration}|${platform} packaged collapsible callout preview toggle`);
  assertText(appJs, /preserveSoftBreaks/i, `${configuration}|${platform} packaged structured callout body renderer`);
  assertText(appJs, /renderCalloutMarkdownChildren/i, `${configuration}|${platform} packaged structured callout body serializer`);
  assertText(appJs, /getExportScript/i, `${configuration}|${platform} packaged HTML export callout script`);
  assertText(appJs, /md-callout\.is-collapsed/i, `${configuration}|${platform} packaged plain-text collapsed callout export guard`);
  assertText(appJs, /escapeMarkdownTableCell/i, `${configuration}|${platform} packaged table pipe serializer`);
  assertText(appJs, /cleanMarkdownTableCellText/i, `${configuration}|${platform} packaged table cell break serializer`);
  assertText(appJs, /tableCellChildMarkdown/i, `${configuration}|${platform} packaged visual table cell child serializer`);
  assertText(appJs, /replaceMarkdownResourceTokens/i, `${configuration}|${platform} packaged inline resource parser`);
  assertText(appJs, /renderInlineLabel/i, `${configuration}|${platform} packaged inline-formatted link label renderer`);
  assertText(appJs, /findMarkdownLinkLabelEnd/i, `${configuration}|${platform} packaged nested inline link label scanner`);
  assertText(appJs, /findMarkdownLinkPayloadEnd/i, `${configuration}|${platform} packaged inline URL payload scanner`);
  assertText(appJs, /parseMarkdownLinkPayload/i, `${configuration}|${platform} packaged inline URL payload parser`);
  assertText(appJs, /createMarkdownLink\(content,\s*href,\s*node\.getAttribute\("title"\)/i, `${configuration}|${platform} packaged inline link title serializer`);
  assertText(appJs, /normalizeMarkdownLinkDestination/i, `${configuration}|${platform} packaged angle-bracket inline destination normalizer`);
  assertText(appJs, /replaceMarkdownReferenceTokens/i, `${configuration}|${platform} packaged reference link variant parser`);
  assertText(appJs, /replaceMarkdownReferenceImageTokens/i, `${configuration}|${platform} packaged reference image variant parser`);
  assertText(appJs, /renderMarkdownReferenceImage/i, `${configuration}|${platform} packaged reference image renderer`);
  assertText(appJs, /data-md-reference-kind/i, `${configuration}|${platform} packaged reference image metadata`);
  assertText(appJs, /renderFootnoteBody/i, `${configuration}|${platform} packaged structured footnote body renderer`);
  assertText(appJs, /footnote-body/i, `${configuration}|${platform} packaged structured footnote body wrapper`);
  assertText(appJs, /renderFootnoteMarkdownChildren/i, `${configuration}|${platform} packaged structured footnote body serializer`);
  assertText(appJs, /createMarkdownRenderContext/i, `${configuration}|${platform} packaged Markdown render context`);
  assertText(appJs, /registerFootnoteReference/i, `${configuration}|${platform} packaged unique footnote reference anchors`);
  assertText(appJs, /renderFootnoteBackrefs/i, `${configuration}|${platform} packaged footnote backlink renderer`);
  assertText(appJs, /data-md-footnote-index/i, `${configuration}|${platform} packaged footnote reference index metadata`);
  assertText(appJs, /footnote-backrefs/i, `${configuration}|${platform} packaged footnote backlink wrapper`);
  assertText(appJs, /renderMarkdownHtmlBlock/i, `${configuration}|${platform} packaged raw HTML block preservation`);
  assertText(appJs, /replaceSafeInlineHtmlTokens/i, `${configuration}|${platform} packaged safe inline HTML preservation`);
  assertText(appJs, /isSafeInlineHtmlTag/i, `${configuration}|${platform} packaged safe inline HTML tag allowlist`);
  assertText(appJs, /data-md-html-inline/i, `${configuration}|${platform} packaged inline HTML metadata`);
  assertText(appJs, /replaceMarkdownHtmlEntityTokens/i, `${configuration}|${platform} packaged HTML entity preservation`);
  assertText(appJs, /data-md-html-entity/i, `${configuration}|${platform} packaged HTML entity metadata`);
  assertText(appJs, /data-md-strong-marker/i, `${configuration}|${platform} packaged strong marker metadata`);
  assertText(appJs, /data-md-em-marker/i, `${configuration}|${platform} packaged emphasis marker metadata`);
  assertText(appJs, /replaceMarkdownUnderscoreStrongTokens/i, `${configuration}|${platform} packaged intraword underscore strong guard`);
  assertText(appJs, /replaceMarkdownUnderscoreEmphasisTokens/i, `${configuration}|${platform} packaged intraword underscore emphasis guard`);
  assertText(appJs, /parseMarkdownReferenceDefinition/i, `${configuration}|${platform} packaged reference definition parser`);
  assertText(appJs, /parseMarkdownReferenceDefinitionLabel/i, `${configuration}|${platform} packaged bracketed reference definition label parser`);
  assertText(appJs, /parseMarkdownReferencePayload/i, `${configuration}|${platform} packaged angle-bracket reference definition parser`);
  assertText(appJs, /parseMarkdownReferenceTitleLine/i, `${configuration}|${platform} packaged multiline reference title parser`);
  assertText(appJs, /data-md-reference-style/i, `${configuration}|${platform} packaged reference link style metadata`);
  assertText(appJs, /splitAutolinkToken/i, `${configuration}|${platform} packaged autolink trailing punctuation splitter`);
  assertText(appJs, /replaceMarkdownAngleAutolinkTokens/i, `${configuration}|${platform} packaged angle autolink parser`);
  assertText(appJs, /data-md-autolink-style/i, `${configuration}|${platform} packaged angle autolink metadata`);
  assertText(appJs, /isAngleAutolinkEquivalent/i, `${configuration}|${platform} packaged angle autolink serializer guard`);
  assertText(appJs, /data-md-autolink-style=\\?"www\\?"/i, `${configuration}|${platform} packaged www autolink metadata`);
  assertText(appJs, /isWwwAutolinkEquivalent/i, `${configuration}|${platform} packaged www autolink serializer guard`);
  assertText(appJs, /data-md-autolink-style=\\?"email\\?"/i, `${configuration}|${platform} packaged bare email autolink metadata`);
  assertText(appJs, /isMarkdownEmailAutolinkTarget/i, `${configuration}|${platform} packaged bare email autolink parser`);
  assertText(appJs, /isEmailAutolinkEquivalent/i, `${configuration}|${platform} packaged bare email autolink serializer guard`);
  assertText(appJs, /replaceEscapedMarkdownPunctuation/i, `${configuration}|${platform} packaged escaped inline punctuation renderer`);
  assertText(appJs, /data-md-escaped-punctuation/i, `${configuration}|${platform} packaged escaped inline punctuation metadata`);
  assertText(appJs, /renderParagraph\(paragraph/i, `${configuration}|${platform} packaged paragraph hard-break renderer`);
  assertText(appJs, /data-md-hard-break/i, `${configuration}|${platform} packaged paragraph hard-break metadata`);
  assertText(appJs, /renderQuoteBlocks/i, `${configuration}|${platform} packaged blockquote nested block renderer`);
  assertText(appJs, /isQuoteBlockStarter/i, `${configuration}|${platform} packaged blockquote nested block scanner`);
  assertText(appJs, /isMarkdownListLine/i, `${configuration}|${platform} packaged shared list-line parser`);
  assertText(appJs, /renderDiagram/i, `${configuration}|${platform} packaged blockquote diagram renderer`);
  assertText(appJs, /renderMathBlock/i, `${configuration}|${platform} packaged blockquote display math renderer`);
  assertText(appJs, /parseMarkdownThematicBreak/i, `${configuration}|${platform} packaged thematic break parser`);
  assertText(appJs, /renderMarkdownThematicBreak/i, `${configuration}|${platform} packaged thematic break renderer`);
  assertText(appJs, /data-md-rule/i, `${configuration}|${platform} packaged thematic break source metadata`);
  assertText(appJs, /parseMarkdownAtxHeading/i, `${configuration}|${platform} packaged ATX heading parser`);
  assertText(appJs, /data-md-heading-closing/i, `${configuration}|${platform} packaged ATX closing heading metadata`);
  assertText(appJs, /getSetextHeadingLevel/i, `${configuration}|${platform} packaged setext heading parser`);
  assertText(appJs, /data-md-heading-style=\\?"setext\\?"/i, `${configuration}|${platform} packaged setext heading metadata`);
  assertText(appJs, /renderSetextHeadingUnderline/i, `${configuration}|${platform} packaged setext heading serializer`);
  assertText(appJs, /isIndentedCodeLine/i, `${configuration}|${platform} packaged indented code parser`);
  assertText(appJs, /data-md-code-style/i, `${configuration}|${platform} packaged indented code metadata`);
  assertText(appJs, /renderCodeBlock\(indentedCode\.join/i, `${configuration}|${platform} packaged indented code renderer`);
  assertText(appJs, /renderIndentedCodeBlockMarkdown/i, `${configuration}|${platform} packaged indented code serializer`);
  assertText(appJs, /renderMarkdownComment/i, `${configuration}|${platform} packaged Markdown comment renderer`);
  assertText(appJs, /data-md-comment/i, `${configuration}|${platform} packaged Markdown comment metadata`);
  assertText(appJs, /isMarkdownCommentStart/i, `${configuration}|${platform} packaged Markdown comment parser`);
  assertText(appJs, /copyText/i, `${configuration}|${platform} packaged native clipboard bridge request`);
  assertText(appJs, /copyHtml/i, `${configuration}|${platform} packaged native rich HTML clipboard bridge request`);
  assertText(appJs, /focusSearch/i, `${configuration}|${platform} packaged standard find shortcut`);
  assertText(appJs, /focusReplace/i, `${configuration}|${platform} packaged standard replace shortcut`);
  assertText(appJs, /data-outline/i, `${configuration}|${platform} packaged outline visibility state`);
  assertText(appJs, /data-inspector/i, `${configuration}|${platform} packaged inspector visibility state`);
  assertText(appJs, /findSearchMatches/i, `${configuration}|${platform} packaged search option matcher`);
  assertText(appJs, /createSearchPattern/i, `${configuration}|${platform} packaged regex search compiler`);
  assertText(appJs, /getSearchReplacementText/i, `${configuration}|${platform} packaged regex replacement formatter`);
  assertText(appJs, /setAttribute\("data-ui"/i, `${configuration}|${platform} packaged ui style attribute`);
  assertText(appJs, /setUiStyle/i, `${configuration}|${platform} packaged ui style switcher`);
  assertText(appJs, /toggleUiStyle/i, `${configuration}|${platform} packaged ui style toggle command`);
  assertText(appJs, /runVisualInlineAutoConvert/i, `${configuration}|${platform} packaged visual inline auto convert`);
  assertText(appJs, /handleVisualQuoteEnter/i, `${configuration}|${platform} packaged visual quote continuation`);
  assertText(appJs, /applyTypewriterScroll/i, `${configuration}|${platform} packaged typewriter scrolling`);
  assertText(appJs, /handleVisualTableTab/i, `${configuration}|${platform} packaged visual table tab navigation`);
  assertText(appJs, /isPlainUrlText/i, `${configuration}|${platform} packaged paste url link conversion`);
  assertText(appJs, /renderShortcutsList/i, `${configuration}|${platform} packaged keyboard shortcuts panel`);
  assertText(indexHtml, /id="shortcutsModal"/i, `${configuration}|${platform} packaged keyboard shortcuts modal`);
  assertText(appJs, /isWholeWordMatch/i, `${configuration}|${platform} packaged whole-word search matcher`);
  assertText(appJs, /F3/i, `${configuration}|${platform} packaged find-next shortcut`);
  assertText(appJs, /promptGoToLine/i, `${configuration}|${platform} packaged go-to-line command`);
  assertText(appJs, /Ctrl\+G/i, `${configuration}|${platform} packaged go-to-line shortcut`);
  assertText(appJs, /applyParagraph/i, `${configuration}|${platform} packaged paragraph shortcut command`);
  assertText(appJs, /Ctrl\+0/i, `${configuration}|${platform} packaged paragraph shortcut`);
  assertText(appJs, /Ctrl\+6/i, `${configuration}|${platform} packaged level-six heading shortcut`);
  assertText(appJs, /Ctrl\+Shift\+X/i, `${configuration}|${platform} packaged strikethrough shortcut`);
  assertText(appJs, /Ctrl\+Shift\+H/i, `${configuration}|${platform} packaged highlight shortcut`);
  assertText(appJs, /\^h\[1-6\]\$/i, `${configuration}|${platform} packaged visual H1-H6 block transform`);
  assertText(appJs, /Ctrl\+Shift\+8/i, `${configuration}|${platform} packaged bullet shortcut`);
  assertText(appJs, /toggleQuote/i, `${configuration}|${platform} packaged quote shortcut`);
  assertText(appJs, /toggleLinePrefix/i, `${configuration}|${platform} packaged source list shortcut handler`);
  assertText(appJs, /toggleComment/i, `${configuration}|${platform} packaged source comment toggle`);
  assertText(appJs, /Ctrl\+\//i, `${configuration}|${platform} packaged source comment shortcut`);
  assertText(appJs, /handleBlockOperationShortcut/i, `${configuration}|${platform} packaged block operation shortcut router`);
  assertText(appJs, /Alt\+Up/i, `${configuration}|${platform} packaged move-block-up shortcut`);
  assertText(appJs, /Ctrl\+Shift\+D/i, `${configuration}|${platform} packaged duplicate-block shortcut`);
  assertText(appJs, /Ctrl\+Shift\+Backspace/i, `${configuration}|${platform} packaged delete-block shortcut`);
  assertText(appJs, /handleSearchKeydown/i, `${configuration}|${platform} packaged keyboard search navigation`);
  assertText(appJs, /handleReplaceKeydown/i, `${configuration}|${platform} packaged keyboard replace workflow`);
  assertText(appJs, /printDocument/i, `${configuration}|${platform} packaged print workflow`);
  assertText(appJs, /openExternalLink/i, `${configuration}|${platform} packaged external link opener`);
  assertText(appJs, /setWindowTitle/i, `${configuration}|${platform} packaged native window-title bridge request`);
  assertText(appJs, /formatWindowTitle/i, `${configuration}|${platform} packaged dirty window-title formatter`);
  assertText(appJs, /setTitleBarTheme/i, `${configuration}|${platform} packaged native title-bar theme bridge request`);
  assertText(appJs, /syncNativeTitleBarTheme/i, `${configuration}|${platform} packaged native title-bar theme sync`);
  assertText(appJs, /toggleTheme/i, `${configuration}|${platform} packaged theme toggle command`);
  assertText(appJs, /Ctrl\+Shift\+T/i, `${configuration}|${platform} packaged theme shortcut`);
  assertText(appJs, /revealCurrentFileLocation/i, `${configuration}|${platform} packaged reveal current file command`);
  assertText(appJs, /copyCurrentFilePath/i, `${configuration}|${platform} packaged copy current file path command`);
  assertText(appJs, /revealCurrentFile/i, `${configuration}|${platform} packaged reveal current file bridge request`);
  assertText(appJs, /getCurrentFilePath/i, `${configuration}|${platform} packaged current file path bridge request`);
  assertText(appJs, /Ctrl\+P/i, `${configuration}|${platform} packaged print shortcut`);
  assertText(appJs, /Ctrl\+S/i, `${configuration}|${platform} packaged save shortcut`);
  assertText(appJs, /Ctrl\+Shift\+S/i, `${configuration}|${platform} packaged save-as shortcut`);
  assertText(appJs, /handleAppShortcut/i, `${configuration}|${platform} packaged app shortcut router`);
  assertText(appJs, /buildWorkspaceBackup/i, `${configuration}|${platform} packaged workspace backup builder`);
  assertText(appJs, /inspectAutosave/i, `${configuration}|${platform} packaged autosave recovery diagnostics`);
  assertText(appJs, /diagnostics:\s*\{\s*autosave/i, `${configuration}|${platform} packaged backup autosave diagnostics`);
  assertText(appJs, /saveForSuspension/i, `${configuration}|${platform} packaged UWP suspension autosave flush`);
  assertText(appJs, /applyWorkspaceBackup/i, `${configuration}|${platform} packaged workspace backup importer`);
  assertText(appJs, /resetWorkspace/i, `${configuration}|${platform} packaged workspace reset`);
  assertText(appJs, /saveBackup/i, `${configuration}|${platform} packaged workspace backup save bridge`);
  assertText(appJs, /savePlainText/i, `${configuration}|${platform} packaged plain-text save bridge`);
  assertText(appJs, /openBackup/i, `${configuration}|${platform} packaged workspace backup open bridge`);
  assertText(appJs, /removeRecentMarkdown/i, `${configuration}|${platform} packaged recent remove bridge`);
  assertText(appJs, /clearRecentMarkdown/i, `${configuration}|${platform} packaged recent clear bridge`);
  assertText(appJs, /readDroppedFileParts/i, `${configuration}|${platform} packaged ordered dropped-file reader`);
  assertText(appJs, /createCombinedDroppedFilesMarkdown/i, `${configuration}|${platform} packaged dropped multi-file Markdown merge`);
  assertText(appJs, /# Dropped files/i, `${configuration}|${platform} packaged dropped multi-file heading`);
  assertText(appJs, /nativeFileBound/i, `${configuration}|${platform} packaged native file binding guard`);
  assertText(appJs, /clearCurrentFile/i, `${configuration}|${platform} packaged native file clear bridge`);
  assertNoText(indexHtml + "\n" + appJs, /SOTA Markdown Draft|marktext|milkdown/i, `${configuration}|${platform} old draft sample text`);
  assertNoText(appJs, /href=\\?"styles\.css\\?"/i, `${configuration}|${platform} external stylesheet HTML export`);
  assertText(styles, /\.app-shell/i, `${configuration}|${platform} packaged shell styles`);
  assertText(styles, /\[data-ui="obsidian"\]/i, `${configuration}|${platform} packaged obsidian skin styles`);
  assertText(styles, /--md-rule: #dfe2e5/i, `${configuration}|${platform} packaged typora skin styles`);
  assertText(styles, /:root\[data-ui="obsidian"\]/i, `${configuration}|${platform} packaged obsidian skin styles`);
  assertText(styles, /\.menu-btn/i, `${configuration}|${platform} packaged menu bar styles`);
  assertText(styles, /\.context-menu/i, `${configuration}|${platform} packaged context menu styles`);
  assertText(styles, /\.status-actions/i, `${configuration}|${platform} packaged status shortcuts styles`);
  assertText(styles, /-webkit-scrollbar/i, `${configuration}|${platform} packaged scrollbar polish styles`);
  assertText(styles, /::selection/i, `${configuration}|${platform} packaged selection polish styles`);
  assertText(styles, /accent-color/i, `${configuration}|${platform} packaged accent caret styles`);
  assertText(styles, /Segoe MDL2 Assets/i, `${configuration}|${platform} packaged icon font styles`);
  assertText(styles, /\.table-icon/i, `${configuration}|${platform} packaged compact icon styles`);
  assertText(styles, /\[data-outline="off"\]\s+\.left-panel/i, `${configuration}|${platform} packaged outline visibility styles`);
  assertText(styles, /\[data-inspector="off"\]\s+\.right-panel/i, `${configuration}|${platform} packaged inspector visibility styles`);
  assertText(editorStyles, /\.markdown-body h5/i, `${configuration}|${platform} packaged lower heading styles`);
  assertText(styles, /\.wiki-embed/i, `${configuration}|${platform} packaged wiki embed styles`);
  assertText(editorStyles, /\.code-row\.is-highlighted/i, `${configuration}|${platform} packaged code line highlight styles`);
  assertText(styles, /\.callout-fold/i, `${configuration}|${platform} packaged collapsible callout marker styles`);
  assertText(styles, /\.md-callout\.is-collapsed \.callout-body/i, `${configuration}|${platform} packaged collapsed callout body styles`);
  assertText(styles, /\.md-callout\.question/i, `${configuration}|${platform} packaged aliased callout tone styles`);
  assertText(styles, /\.md-list-block/i, `${configuration}|${platform} packaged semantic nested list wrapper styles`);
  assertText(styles, /\.md-list-continuation/i, `${configuration}|${platform} packaged list continuation block styles`);
  assertText(editorStyles, /\.footnote-body/i, `${configuration}|${platform} packaged structured footnote body styles`);
  assertText(editorStyles, /\.footnote-backrefs/i, `${configuration}|${platform} packaged footnote backlink styles`);
}

function assertText(text, pattern, label) {
  if (!pattern.test(text)) throw new Error(`Missing ${label}`);
}

function assertNoText(text, pattern, label) {
  if (pattern.test(text)) throw new Error(`Unexpected ${label}`);
}

function assertPngDimensions(buffer, expectedWidth, expectedHeight, label) {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (!Buffer.isBuffer(buffer) || buffer.length < 24) {
    throw new Error(`${label} is not a valid PNG buffer`);
  }
  signature.forEach((value, index) => {
    if (buffer[index] !== value) throw new Error(`${label} is missing the PNG signature`);
  });
  if (buffer.toString("ascii", 12, 16) !== "IHDR") {
    throw new Error(`${label} is missing the PNG IHDR chunk`);
  }
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  if (width !== expectedWidth || height !== expectedHeight) {
    throw new Error(`${label} has ${width}x${height}, expected ${expectedWidth}x${expectedHeight}`);
  }
}

function verifyArtifactMetadata(configuration, expectedPlatforms) {
  const artifactRoot = path.join(workspaceRoot, "artifacts", `uwp-${configuration.toLowerCase()}`);
  if (!fs.existsSync(artifactRoot) || !expectedPlatforms.length) return;

  const manifestPath = path.join(artifactRoot, "manifest.json");
  const installGuidePath = path.join(artifactRoot, "INSTALL.md");
  const verifyGuidePath = path.join(artifactRoot, "VERIFY.md");
  const releaseNotesPath = path.join(artifactRoot, "RELEASE.md");
  const installScriptPath = path.join(artifactRoot, "Install.ps1");
  const uninstallScriptPath = path.join(artifactRoot, "Uninstall.ps1");
  if (!fs.existsSync(manifestPath)) throw new Error(`Missing ${configuration} artifact manifest`);
  if (!fs.existsSync(installGuidePath)) throw new Error(`Missing ${configuration} INSTALL.md`);
  if (!fs.existsSync(verifyGuidePath)) throw new Error(`Missing ${configuration} VERIFY.md`);
  if (!fs.existsSync(releaseNotesPath)) throw new Error(`Missing ${configuration} RELEASE.md`);
  if (!fs.existsSync(installScriptPath)) throw new Error(`Missing ${configuration} Install.ps1`);
  if (!fs.existsSync(uninstallScriptPath)) throw new Error(`Missing ${configuration} Uninstall.ps1`);

  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  if (manifest.version !== productVersion || manifest.packageVersion !== packageVersion) throw new Error(`${configuration} distribution product/package version mismatch`);
  const entries = Array.isArray(manifest.files) ? manifest.files : [];
  const paths = new Set(entries.map((entry) => entry.path));

  for (const entry of entries) {
    const filePath = path.join(artifactRoot, entry.path);
    if (!fs.existsSync(filePath)) throw new Error(`Manifest entry is missing on disk: ${entry.path}`);
    const stats = fs.statSync(filePath);
    if (stats.size !== entry.bytes) throw new Error(`Manifest byte count mismatch for ${entry.path}`);
    if (sha256(filePath) !== entry.sha256) throw new Error(`Manifest SHA256 mismatch for ${entry.path}`);
  }

  for (const required of ["Install.ps1", "Uninstall.ps1", "INSTALL.md", "VERIFY.md", "RELEASE.md"]) {
    if (!paths.has(required)) throw new Error(`${configuration} manifest does not include ${required}`);
  }

  const installGuide = fs.readFileSync(installGuidePath, "utf8");
  const verifyGuide = fs.readFileSync(verifyGuidePath, "utf8");
  const releaseNotes = fs.readFileSync(releaseNotesPath, "utf8");
  const installScript = fs.readFileSync(installScriptPath, "utf8");
  const uninstallScript = fs.readFileSync(uninstallScriptPath, "utf8");
  if (!/\.\\Install\.ps1/i.test(installGuide)) {
    throw new Error(`${configuration} INSTALL.md does not include the Install.ps1 quick install path`);
  }
  if (!/\.\\Install\.ps1 -VerifyOnly/i.test(installGuide)) {
    throw new Error(`${configuration} INSTALL.md does not include the Install.ps1 verification path`);
  }
  if (!/\.\\Uninstall\.ps1/i.test(installGuide)) {
    throw new Error(`${configuration} INSTALL.md does not include the Uninstall.ps1 path`);
  }
  if (!/\.\\Install\.ps1 -VerifyOnly/i.test(verifyGuide)) {
    throw new Error(`${configuration} VERIFY.md does not include the no-install verification command`);
  }
  if (!new RegExp(`${escapeRegExp(product.name)} ${configuration} Build`, "i").test(releaseNotes)) {
    throw new Error(`${configuration} RELEASE.md does not identify the release configuration`);
  }
  if (!releaseNotes.includes(`Version: ${productVersion}`)) {
    throw new Error(`${configuration} RELEASE.md does not identify the product version`);
  }
  if (!releaseNotes.includes(`UWP package version: ${packageVersion}`)) throw new Error(`${configuration} RELEASE.md does not identify the UWP package version`);
  if (!/\.\\Install\.ps1 -VerifyOnly/i.test(releaseNotes)) {
    throw new Error(`${configuration} RELEASE.md does not include the no-install verification command`);
  }
  if (!/ARM64/i.test(releaseNotes)) {
    throw new Error(`${configuration} RELEASE.md does not call out ARM64 status`);
  }
  if (!/\[switch\]\$VerifyOnly/i.test(installScript)) {
    throw new Error(`${configuration} Install.ps1 does not expose -VerifyOnly`);
  }
  if (!/function Get-Sha256Hash/i.test(installScript) || !/System\.Security\.Cryptography\.SHA256/i.test(installScript)) {
    throw new Error(`${configuration} Install.ps1 does not include the SHA256 fallback verifier`);
  }
  if (!/SupportsShouldProcess=\$true/i.test(uninstallScript)) {
    throw new Error(`${configuration} Uninstall.ps1 does not expose -WhatIf support`);
  }

  for (const platform of expectedPlatforms) {
    const suffix = configuration === "Debug" ? `_${platform}_Debug` : `_${platform}`;
    const bundle = entries.find((entry) => entry.path.includes(suffix) && /\.appxbundle$/i.test(entry.path));
    const symbols = entries.find((entry) => entry.path.includes(suffix) && /\.appxsym$/i.test(entry.path));
    const certificate = entries.find((entry) => entry.path.includes(suffix) && /\.cer$/i.test(entry.path));
    if (!bundle) throw new Error(`Missing ${configuration}|${platform} appxbundle in manifest`);
    if (!symbols) throw new Error(`Missing ${configuration}|${platform} appxsym in manifest`);
    if (!certificate) throw new Error(`Missing ${configuration}|${platform} certificate in manifest`);
    const dependencyPrefix = `Dependencies/${platform}/`;
    const dependencies = entries.filter((entry) => entry.path.startsWith(dependencyPrefix) && /\.appx$/i.test(entry.path));
    verifyAppxBundleContents(configuration, platform, path.join(artifactRoot, bundle.path),
      dependencies.map((entry) => path.join(artifactRoot, entry.path)));
    if (!dependencies.length) throw new Error(`Missing ${configuration}|${platform} dependency appx files in manifest`);
  }

  verifyInstallScriptDryRun(configuration, artifactRoot, expectedPlatforms);
  console.log(`Verified ${configuration} artifact manifest, install guide, and package files.`);
}

function verifyInstallScriptDryRun(configuration, artifactRoot, expectedPlatforms) {
  const platform = expectedPlatforms.includes("x64") ? "x64" : expectedPlatforms[0];
  if (!platform) return;

  const command = process.platform === "win32" ? "powershell.exe" : "pwsh";
  const result = childProcess.spawnSync(command, [
    "-NoProfile",
    "-ExecutionPolicy",
    "Bypass",
    "-File",
    path.join(artifactRoot, "Install.ps1"),
    "-VerifyOnly",
    "-Platform",
    platform,
  ], {
    cwd: artifactRoot,
    encoding: "utf8",
    windowsHide: true,
  });

  if (result.error) {
    throw new Error(`${configuration} Install.ps1 -VerifyOnly could not start: ${result.error.message}`);
  }

  const output = `${result.stdout || ""}${result.stderr || ""}`;
  if (result.status !== 0) {
    throw new Error(`${configuration} Install.ps1 -VerifyOnly failed with exit code ${result.status}\n${output}`);
  }
  if (!/Verified package hashes from manifest\.json/i.test(output)) {
    throw new Error(`${configuration} Install.ps1 -VerifyOnly did not confirm manifest hash verification`);
  }
  if (!/without installing/i.test(output)) {
    throw new Error(`${configuration} Install.ps1 -VerifyOnly did not stop before installation`);
  }

  console.log(`Verified ${configuration} Install.ps1 -VerifyOnly for ${platform}.`);
}

function writeArtifactZip(configuration) {
  const artifactRoot = path.join(workspaceRoot, "artifacts", `uwp-${configuration.toLowerCase()}`);
  if (!fs.existsSync(artifactRoot)) return "";

  const zipRootName = getDistributionZipName(configuration);
  const zipPath = path.join(workspaceRoot, "artifacts", `${zipRootName}.zip`);
  const manifest = JSON.parse(fs.readFileSync(path.join(artifactRoot, "manifest.json"), "utf8"));
  const artifactFiles = manifest.files.map((entry) => path.join(artifactRoot, entry.path))
    .concat(path.join(artifactRoot, "manifest.json")).sort();
  const entries = artifactFiles.map((filePath) => ({
    name: `${zipRootName}/${path.relative(artifactRoot, filePath).replace(/\\/g, "/")}`,
    data: fs.readFileSync(filePath),
    sourcePath: filePath,
  }));
  const toolchainReportPath = path.join(workspaceRoot, "artifacts", "toolchain-report.json");
  if (fs.existsSync(toolchainReportPath)) {
    entries.push({
      name: `${zipRootName}/toolchain-report.json`,
      data: fs.readFileSync(toolchainReportPath),
      sourcePath: toolchainReportPath,
    });
  }
  if (fs.existsSync(arm64PreflightScript)) {
    entries.push({
      name: `${zipRootName}/tools/check-uwp-arm64-toolchain.ps1`,
      data: fs.readFileSync(arm64PreflightScript),
      sourcePath: arm64PreflightScript,
    });
  }

  const buildPlannerPath = path.join(workspaceRoot, "tools", "uwp-build-plan.mjs");
  entries.push({
    name: `${zipRootName}/tools/uwp-build-plan.mjs`,
    data: fs.readFileSync(buildPlannerPath),
    sourcePath: buildPlannerPath,
  });

  if (fs.existsSync(zipPath)) fs.rmSync(zipPath, { force: true });
  writeZipFile(zipPath, entries);
  verifyArtifactZip(zipPath, entries);
  console.log(`Wrote ${path.relative(workspaceRoot, zipPath)}`);
  return zipPath;
}

function verifyArtifactZip(zipPath, expectedEntries) {
  const zip = readZip(zipPath, path.basename(zipPath));
  const names = new Set(zip.names);
  for (const entry of expectedEntries) {
    if (!names.has(entry.name)) {
      throw new Error(`Distribution ZIP is missing ${entry.name}`);
    }
    const data = zip.readEntryBuffer(entry.name);
    if (data.length !== entry.data.length) {
      throw new Error(`Distribution ZIP size mismatch for ${entry.name}`);
    }
    if (sha256Buffer(data) !== sha256Buffer(entry.data)) {
      throw new Error(`Distribution ZIP SHA256 mismatch for ${entry.name}`);
    }
  }
  if (zip.names.length !== expectedEntries.length) {
    throw new Error(`Distribution ZIP entry count mismatch for ${path.basename(zipPath)}`);
  }
  console.log(`Verified ${path.relative(workspaceRoot, zipPath)} contents.`);
}

function writeDistributionManifest(zipPaths) {
  if (!zipPaths.length) return;
  const artifactRoot = path.join(workspaceRoot, "artifacts");
  const files = zipPaths.slice();
  const toolchainReportPath = path.join(artifactRoot, "toolchain-report.json");
  if (fs.existsSync(toolchainReportPath)) files.push(toolchainReportPath);

  const entries = files.map((filePath) => {
    const stats = fs.statSync(filePath);
    return {
      path: path.relative(artifactRoot, filePath).replace(/\\/g, "/"),
      bytes: stats.size,
      sha256: sha256(filePath),
    };
  }).sort((left, right) => left.path.localeCompare(right.path));

  const manifestPath = path.join(artifactRoot, "distribution-manifest.json");
  fs.writeFileSync(manifestPath, JSON.stringify({
    product: product.name,
    release: releaseMetadata(),
    packageIdentity: product.packageIdentity,
    version: productVersion,
    packageVersion,
    generatedAt: new Date().toISOString(),
    files: entries,
  }, null, 2) + "\n", "utf8");
  console.log(`Wrote ${path.relative(workspaceRoot, manifestPath)}`);
}

function writeToolchainReport(results, request, plans) {
  const artifactRoot = path.join(workspaceRoot, "artifacts");
  fs.mkdirSync(artifactRoot, { recursive: true });
  fs.writeFileSync(path.join(artifactRoot, "toolchain-report.json"), JSON.stringify({
    product: product.name,
    release: releaseMetadata(),
    generatedAt: new Date().toISOString(),
    validation: request.release ? "release" : "development",
    requestedConfigurations: request.configurations,
    requestedPlatforms: request.platforms,
    complete: results.length === request.configurations.length * request.platforms.length && results.every((result) => result.status === "built"),
    preflightCommand: "node tools/uwp-build-plan.mjs --preflight",
    plans,
    results,
  }, null, 2) + "\n", "utf8");
  console.log(`Wrote ${path.relative(workspaceRoot, path.join(artifactRoot, "toolchain-report.json"))}`);
}

async function main() {
  const request = getBuildRequest();
  const buildCandidates = request.skip ? [] : discoverMsbuildCandidates();
  const plans = request.platforms.map((platform) => request.skip ? { platform, skipReason: "SKIP_UWP_BUILD=1" } : resolveBuildPlan(platform, buildCandidates));
  if (!request.skip) {
    writeToolchainReport([], request, plans);
    assertBuildAvailability(request, plans);
    requireSigningConfiguration(process.env, request.release);
  }
  if (request.preflightOnly) return;
  await runStep("Verify release metadata", process.execPath, [path.join(workspaceRoot, "tools", "release-metadata.mjs"), ...(request.release ? ["--release"] : [])]);
  await runStep("Verify offline license documents", process.execPath, [path.join(workspaceRoot, "tools", "build-third-party-notices.mjs")]);
  await runStep("Verify release identity regressions", process.execPath, [path.join(workspaceRoot, "tests", "run-release-metadata.mjs")]);
  await runStep("Verify public and UWP distribution versions", process.execPath, [path.join(workspaceRoot, "tests", "run-distribution-version.mjs")]);
  await runStep("Verify UWP build target policy", process.execPath, [path.join(workspaceRoot, "tests", "run-uwp-build-plan.mjs")]);
  await runStep("Verify acceptance harness failure detection", process.execPath, [path.join(workspaceRoot, "tests", "run-harness-regression.mjs")]);
  await runStep("Verify file lifecycle transactions", process.execPath, [path.join(workspaceRoot, "tests", "run-file-lifecycle.mjs")]);
  await runStep("Verify document window isolation", process.execPath, [path.join(workspaceRoot, "tests", "run-document-windows.mjs")]);
  await runStep("Verify document image portability", process.execPath, [path.join(workspaceRoot, "tests", "run-document-images.mjs")]);
  await runStep("Verify product help, accessibility and recovery", process.execPath, [path.join(workspaceRoot, "tests", "run-productization.mjs")]);
  await runStep("Verify About and offline licenses", process.execPath, [path.join(workspaceRoot, "tests", "run-about-licenses.mjs")]);
  await runStep("Verify responsive UI and command navigation", process.execPath, [path.join(workspaceRoot, "tests", "run-ui-layout.mjs")]);
  await runStep("Verify native shell command contract", process.execPath, [path.join(workspaceRoot, "tests", "run-native-shell.mjs")]);
  await runStep("Verify standalone core isolation", process.execPath, [path.join(workspaceRoot, "tests", "run-core-independence.mjs")]);
  await runStep("Verify shared editor hashes", process.execPath, [path.join(workspaceRoot, "tools", "sync-editor-core.mjs")]);
  await runStep("Verify editor asset version", process.execPath, [path.join(workspaceRoot, "tools", "update-editor-version.mjs")]);
  await runStep("Verify command registration and execution", process.execPath, [path.join(workspaceRoot, "tools", "command-sweep.mjs")]);
  await runStep("Verify shared editor transactions", process.execPath, [path.join(workspaceRoot, "tests", "run-editor-core-unit.mjs")]);
  await runStep("Verify code editing policies without highlighting", process.execPath, [path.join(workspaceRoot, "tests", "run-editor-code-logic.mjs")]);
  await runStep("Verify packaged language modules and aliases", process.execPath, [path.join(workspaceRoot, "tests", "run-editor-code-highlight.mjs")]);
  await runStep("Verify DOM selection mapping", process.execPath, [path.join(workspaceRoot, "tests", "run-editor-selection.mjs")]);
  await runStep("Verify local scrolling for rendered tables and formulas", process.execPath, [path.join(workspaceRoot, "tests", "run-editor-wide-blocks.mjs")]);
  await runStep("Verify pinch and explicit zoom input", process.execPath, [path.join(workspaceRoot, "tests", "run-editor-gestures.mjs")]);
  await runStep("Replay editor text and selection", process.execPath, [path.join(workspaceRoot, "tests", "run-editor-input.mjs")]);
  await runStep("Verify inline Enter caret and continued input", process.execPath, [path.join(workspaceRoot, "tests", "run-editor-enter.mjs")]);
  await runStep("Replay structural editing and navigation", process.execPath, [path.join(workspaceRoot, "tests", "run-editor-structure.mjs")]);
  await runStep("Replay code editing and literal clipboard input", process.execPath, [path.join(workspaceRoot, "tests", "run-editor-code.mjs")]);
  await runStep("Replay code input without beforeinput", process.execPath, [path.join(workspaceRoot, "tests", "run-editor-code.mjs")], {
    EDITOR_CODE_BEFOREINPUT: "0",
    EDITOR_CODE_CASE: "pair-js-brace,pair-python-comment-literal,pair-js-interpolation,pair-inner-quote-literal,indent-js-spaced-pair,indent-python-suite,indent-make-prefix,indent-nim-procedure,indent-rust-tabs",
  });
  await runStep("Replay fenced code in source mode", process.execPath, [path.join(workspaceRoot, "tests", "run-editor-source-code.mjs")]);
  await runStep("Verify deferred source refresh ownership", process.execPath, [path.join(workspaceRoot, "tests", "run-editor-source-refresh.mjs")]);
  await runStep("Verify source projection work bounds", process.execPath, [path.join(workspaceRoot, "tests", "run-editor-performance.mjs")]);
  await runStep("Replay syntax, insertion ownership and undo branches", process.execPath, [path.join(workspaceRoot, "tests", "run-editor-syntax.mjs")]);
  await runStep("Verify delayed diagram render ownership", process.execPath, [path.join(workspaceRoot, "tests", "run-editor-async.mjs")]);
  await runStep("Check app.js syntax", process.execPath, ["--check", path.join(workspaceRoot, "app.js")]);
  await runStep("Check smoke runner syntax", process.execPath, ["--check", path.join(workspaceRoot, "tests", "run-smoke-cdp.mjs")]);
  await runStep("Check parser regression runner syntax", process.execPath, ["--check", path.join(workspaceRoot, "tests", "run-parser-regression.mjs")]);
  verifyUwpSourceFeatures();
  await runStep("Run browser smoke test", process.execPath, [path.join(workspaceRoot, "tests", "run-smoke-cdp.mjs")]);
  await runStep("Run Markdown parser regression test", process.execPath, [path.join(workspaceRoot, "tests", "run-parser-regression.mjs")]);

  if (request.skip) {
    console.log("\n== UWP packages ==\nNot built because SKIP_UWP_BUILD=1. This result does not establish package availability.");
    writeToolchainReport([], request, plans);
    return;
  }

  const { configurations, platforms } = request;

  const buildResults = [];
  const builtByConfiguration = new Map();

  for (const configuration of configurations) {
    const builtPlatforms = [];
    for (const platform of platforms) {
      const buildPlan = plans.find((plan) => plan.platform === platform);
      if (buildPlan.skipReason) {
        console.log(`\n== Rebuild UWP ${configuration}|${platform} ==\n${buildPlan.skipReason}`);
        buildResults.push({
          configuration,
          platform,
          status: "skipped",
          reason: buildPlan.skipReason,
          candidates: buildPlan.candidates || [],
        });
        continue;
      }

      const buildOutputRoot = path.join(workspaceRoot, "artifacts", "build-inputs", validationRunId, configuration, platform);
      fs.mkdirSync(buildOutputRoot, { recursive: true });
      await runStep(`Rebuild UWP ${configuration}|${platform}`, buildPlan.msbuild, [
        path.join(workspaceRoot, "uwp", "MarkdownStudio.Uwp.sln"),
        "/t:Rebuild",
        "/v:minimal",
        "/nologo",
      ].concat(buildPlan.args || [], [
        `/p:Configuration=${configuration}`,
        `/p:Platform=${platform}`,
        `/p:AppxPackageDir=${buildOutputRoot}${path.sep}`,
        // Keep this build finite; retained MSBuild worker nodes can hold inherited output handles.
        "/nr:false",
      ], request.release ? ["/p:AppxPackageSigningEnabled=true"] : []), { MSBUILDDISABLENODEREUSE: "1" });
      archiveUwpPackage(configuration, platform, buildOutputRoot);
      builtPlatforms.push(platform);
      buildResults.push({
        configuration,
        platform,
        status: "built",
        msbuild: buildPlan.msbuild,
      });
    }

    if (builtPlatforms.length) {
      writeArtifactMetadata(configuration, builtPlatforms);
      verifyArtifactMetadata(configuration, builtPlatforms);
    }
    builtByConfiguration.set(configuration, builtPlatforms);
  }

  writeToolchainReport(buildResults, request, plans);
  const zipPaths = configurations
    .filter((configuration) => (builtByConfiguration.get(configuration) || []).length)
    .map((configuration) => writeArtifactZip(configuration))
    .filter(Boolean);
  writeDistributionManifest(zipPaths);
  const skipped = buildResults.filter((result) => result.status === "skipped");
  console.log(skipped.length ? `Partial diagnostic package validation: ${skipped.length} target(s) unavailable; no complete-release claim.` : `Verified all ${buildResults.length} requested UWP package target(s).`);
}

function verifyUwpSourceFeatures() {
  const mainPage = fs.readFileSync(path.join(workspaceRoot, "uwp", "MarkdownStudio.Uwp", "MainPage.xaml.cs"), "utf8");
  const mainPageXaml = fs.readFileSync(path.join(workspaceRoot, "uwp", "MarkdownStudio.Uwp", "MainPage.xaml"), "utf8");
  const app = fs.readFileSync(path.join(workspaceRoot, "uwp", "MarkdownStudio.Uwp", "App.xaml.cs"), "utf8");
  assertText(mainPage, /case "copyText"/i, "UWP native clipboard bridge action");
  assertText(mainPage, /case "copyHtml"/i, "UWP native rich HTML clipboard bridge action");
  assertText(mainPage, /case "shareDocument"/i, "UWP native share bridge action");
  assertText(mainPage, /case "savePlainText"/i, "UWP native plain-text save bridge action");
  assertText(mainPage, /Plain text document/i, "UWP native plain-text save picker");
  assertText(mainPage, /Clipboard\.SetContent/i, "UWP native clipboard write");
  assertText(mainPage, /DataPackage/i, "UWP native clipboard data package");
  assertText(mainPage, /CopyHtmlToClipboard/i, "UWP native rich HTML clipboard writer");
  assertText(mainPage, /DataTransferManager\.ShowShareUI/i, "UWP native share UI");
  assertText(mainPage, /SetHtmlFormat/i, "UWP native HTML share payload");
  assertText(mainPage, /SetStorageItems/i, "UWP native share Markdown file payload");
  assertText(mainPage, /CreateShareMarkdownFileAsync/i, "UWP native share Markdown file writer");
  assertText(mainPage, /TemporaryFolder\.CreateFileAsync/i, "UWP native share temporary Markdown file");
  assertText(mainPage, /request\.GetDeferral\(\)/i, "UWP native share data request deferral");
  assertText(mainPage, /case "revealCurrentFile"/i, "UWP reveal current file bridge action");
  assertText(mainPage, /case "getCurrentFilePath"/i, "UWP current file path bridge action");
  assertText(mainPage, /case "openExternalLink"/i, "UWP external link bridge action");
  assertText(mainPage, /case "setWindowTitle"/i, "UWP window-title bridge action");
  assertText(mainPage, /ApplicationView\.GetForCurrentView\(\)\.Title/i, "UWP native window-title assignment");
  assertText(mainPage, /case "setTitleBarTheme"/i, "UWP title-bar theme bridge action");
  assertText(mainPage, /ApplicationView\.GetForCurrentView\(\)\.TitleBar/i, "UWP native title-bar theme assignment");
  assertText(mainPage, /case "showNativeDialog"/i, "UWP native ContentDialog bridge action");
  assertText(mainPage, /case "showNativeContextMenu"/i, "UWP native context menu bridge action");
  assertText(mainPage, /ContentDialog/i, "UWP native ContentDialog implementation");
  assertText(mainPageXaml, /x:Name="NativeStatusBar"/i, "UWP native status bar XAML element");
  assertText(mainPageXaml, /x:Name="NativeDirtyBadge"/i, "UWP native dirty badge XAML element");
  assertText(mainPage, /PersistEditorStateForSuspensionAsync/i, "UWP suspension autosave flush entrypoint");
  assertText(mainPage, /EditorSuspendSaveScript/i, "UWP suspension autosave WebView script");
  assertText(mainPage, /currentMarkdownFile\.Path/i, "UWP current file path source");
  assertText(mainPage, /Launcher\.LaunchFolderAsync/i, "UWP reveal current file folder launch");
  assertText(mainPage, /Launcher\.LaunchUriAsync/i, "UWP external link launcher");
  assertText(app, /OnShareTargetActivated/i, "UWP share target activation");
  assertText(app, /Suspending \+= OnSuspending/i, "UWP suspension event subscription");
  assertText(app, /GetDeferral\(\)/i, "UWP suspension deferral");
  assertText(app, /PersistEditorStateForSuspensionAsync/i, "UWP suspension calls editor autosave flush");
  assertText(app, /GetStorageItemsAsync/i, "UWP share target file import");
  assertText(app, /FileIO\.ReadTextAsync/i, "UWP share target file read");
  assertText(app, /SharedFilePart/i, "UWP share target multi-file part collection");
  assertText(app, /CreateCombinedSharedFileDocument/i, "UWP share target multi-file Markdown document");
  assertText(app, /# Shared files/i, "UWP share target multi-file document heading");
  assertText(app, /GetTextAsync/i, "UWP share target text import");
  assertText(app, /GetHtmlFormatAsync/i, "UWP share target HTML import");
  assertText(app, /ConvertSharedHtmlToMarkdown/i, "UWP share target HTML-to-Markdown conversion");
  assertText(app, /ConvertInlineHtmlToMarkdown/i, "UWP share target inline HTML Markdown conversion");
  assertText(app, /GetHtmlAttribute/i, "UWP share target HTML attribute handling");
  assertText(app, /GetWebLinkAsync/i, "UWP share target link import");
  assertText(app, /CreateSharedWebLinkMarkdown/i, "UWP share target WebLink Markdown conversion");
  assertText(app, /\[\s*"\s*\+\s*label\s*\+\s*"\]\("\s*\+\s*href\s*\+\s*"\)"/i, "UWP share target WebLink Markdown link output");
  assertText(app, /GetBitmapAsync/i, "UWP share target bitmap import");
  assertText(app, /CreateSharedImageMarkdownAsync/i, "UWP share target image file Markdown conversion");
  assertText(app, /CreateSharedBitmapMarkdownAsync/i, "UWP share target bitmap Markdown conversion");
  assertText(app, /CryptographicBuffer\.EncodeToBase64String/i, "UWP share target image data URI encoding");
  assertText(app, /data:/i, "UWP share target image data URI Markdown");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((error) => {
  console.error(error && error.stack ? error.stack : error);
  process.exitCode = 1;
});
