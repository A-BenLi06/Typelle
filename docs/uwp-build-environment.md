# UWP build environment

Run commands from the repository root in PowerShell 7. Build configuration is explicit; the repository does not select a developer's signing identity.

## Install and restore

1. Install Node.js and a Chromium browser supported by the browser runners, plus Python for walkthrough checks. Confirm `node --version`, `python --version` and `pwsh --version`.
2. For x86/x64/ARM, install Visual Studio 2015 with its Tools for Universal Windows Apps and Windows 10 SDK 10.0.10586.0. The project targets that SDK and minimum Windows 10 10.0.10240.0. Newer installations can be selected when they provide compatible UWP XAML targets, compiler, SDK and the legacy `project.json` restore/build path; discovery alone does not prove a successful build.
3. Open `uwp/MarkdownStudio.Uwp.sln` in the chosen Visual Studio installation and restore its NuGet packages. The dependency is pinned to `Microsoft.NETCore.UniversalWindowsPlatform` 5.1.0 in `project.json`. Restore again on a clean checkout rather than relying on another machine's package cache.
4. ARM64 requires a newer UWP toolchain with ARM64 compiler, SDK, packaging and .NET Native support. MSBuild 14 cannot compile ARM64. Install the corresponding UWP workload before promising ARM64 delivery.

Inspect actual toolchain availability without building or requiring a signing key:

```powershell
node tools/uwp-build-plan.mjs --preflight
```

Discovery uses Visual Studio Installer's `vswhere` across installed editions and custom install paths, the current developer environment, PATH, and the legacy MSBuild installation under the machine's Program Files directories. It verifies the executable and installed WindowsXaml targets. An executable without the UWP workload is unavailable. SDK, restore, architecture and packaging compatibility are finally established by the actual build.

Set an override when using a custom toolchain. Invalid overrides fail instead of silently falling back:

```powershell
$env:UWP_MSBUILD = 'D:\Build Tools\MSBuild\Current\Bin\MSBuild.exe'
$env:UWP_ARM64_MSBUILD = 'D:\ARM64 Build Tools\MSBuild\Current\Bin\MSBuild.exe'
# Optional extra MSBuild arguments: a JSON string array preserves paths with spaces.
$env:UWP_MSBUILD_ARGS = '["/p:ExampleProperty=custom value"]'
```

`UWP_ARM64_MSBUILD` takes precedence for ARM64. Its companion is `UWP_ARM64_MSBUILD_ARGS`. Leave example overrides unset when using normal discovery. The runner supplies the selected installed XAML target's VisualStudioVersion and pins the requested Configuration/Platform after extra arguments. Build subprocesses disable MSBuild node reuse so retained workers do not keep inherited output handles open after compilation.

## Configure signing

Use a certificate with a private key, Code Signing use, and a subject matching the package publisher declared in `Package.appxmanifest`. Provision it through your development or release certificate process. Store certificates in the build account's certificate store or outside the repository. Do not commit a PFX or password.

For a certificate already available to the build account:

```powershell
$env:UWP_SIGNING_CERTIFICATE_THUMBPRINT = '<your certificate thumbprint>'
```

Alternatively set `UWP_SIGNING_CERTIFICATE_KEY_FILE` to an absolute PFX path and provide `UWP_SIGNING_CERTIFICATE_PASSWORD` through the build environment's secret mechanism when needed. The corresponding standard MSBuild properties (`PackageCertificateThumbprint`, `PackageCertificateKeyFile`, `PackageCertificatePassword`) remain supported. The project fails with an actionable error when signing is enabled without a certificate configuration. No machine-specific fingerprint is checked in.

The preflight verifies that signing was configured and that a configured key file exists. The actual signed build verifies certificate availability, private-key access, publisher match and validity. No preflight claim substitutes for that result. Use minimal MSBuild verbosity when handling a signing password; do not collect diagnostic logs or binary logs containing build properties.

For Release ARM, the distribution check selects the framework packages declared in the compiled application manifest and checks their publisher, architecture and minimum version. The runner searches the installed SDK for the ARM Visual C++ redistributable. If the SDK omits it, set `UWP_ARM_VCLIBS_PACKAGE` to the absolute path of the official Microsoft ARM framework `.appx`. Verify its Microsoft signature with the SDK's `signtool verify /pa`. The release archive fails verification if a declared ARM framework is missing.

## Choose a verifiable package scope

```powershell
# Fast validation of a selected build plan and signing configuration.
$env:UWP_CONFIGURATIONS = 'Release'
$env:UWP_PLATFORMS = 'x64'
node tests/run-validation.mjs --release --preflight

# Full automated checks, selected signed Release package, archive/hash verification.
node tests/run-validation.mjs --release
```

A formal release defaults to Release and x86/x64/ARM/ARM64 when no target overrides are set. Select exactly the platforms being delivered. Every requested target must build and pass package/archive verification. Missing tools, unknown/empty targets, unsigned packages, a skip flag or partial-run permission make release validation fail. A selected x64 result establishes only x64 delivery.

Normal `node tests/run-validation.mjs` defaults to Debug/Release and all four platforms and also requires all requested targets. To run automated editor checks without packages, use `SKIP_UWP_BUILD=1` without `--release`; the result explicitly does not establish package availability. For an intentional development-only partial matrix use `UWP_ALLOW_MISSING_TARGETS=1`. At least one target must remain buildable, and the report marks the result incomplete. Neither option is accepted in release mode.

The runner writes `artifacts/toolchain-report.json` with the requested matrix, selected tools, per-target results and `complete`. Failure before packaging leaves `complete: false`. Distribution metadata and ZIP contents include only the platforms built in the current run, so previously generated packages do not become evidence for a new release. ZIP hashes live in `artifacts/distribution-manifest.json`. Package verification does not launch the installed application; native save/reopen acceptance remains a separate check.

The compatibility wrapper `tools/check-uwp-arm64-toolchain.ps1` uses the same Node discovery module, which is also included in distribution ZIPs. Add `-FailOnMissing` for a failing ARM64 gate. Node.js is required for this development diagnostic, not for running the installed editor.

## Windows 10 Mobile and ARM32 checks

Select the `ARM` MSBuild platform to build the 32-bit ARM app. Use the Windows 10 Mobile x86 emulator for phone layout, navigation and input checks. Use an ARM32 device for the native ARM package. Record the tested OS build for either run. The Universal manifest minimum controls installation eligibility. The WebView on 14393 predates CSS custom properties, which arrived in EdgeHTML 15 with the Creators Update. [Windows SDK and emulator archive](https://learn.microsoft.com/windows/apps/windows-sdk/downloads-archive), [Microsoft Edge CSS custom properties](https://blogs.windows.com/msedgedev/2017/03/24/css-custom-properties/)

Use `WinAppDeployCmd devices` to discover a connected phone in Developer Mode. Deploy the signed ARM app package with each required ARM framework through WinAppDeployCmd or Device Portal. The deployment tool does not install the signing certificate. Use the same publisher and package identity when verifying an update. [Microsoft WinAppDeployCmd instructions](https://learn.microsoft.com/windows/uwp/packaging/install-universal-windows-apps-with-the-winappdeploycmd-tool)

On 2026-12-05 (UTC+08:00), VS2015 and SDK 10586 built and signed Debug ARM and .NET Native Release ARM for the ZenMD 0.2.15 preview baseline. Bundle signatures and staged file hashes verified. The Release application manifest also declared `Microsoft.VCLibs.140.00` version `14.0.22929.0` or later. The local SDK emitted the two .NET Native frameworks but omitted the ARM Visual C++ framework, leaving a fresh Release phone installation dependent on that framework.

The clean-source 0.2.30 preview from `9bfa9d8` passed signed Release package checks and `Install.ps1 -VerifyOnly` for `x86`, `x64`, and `ARM`. Its ARM package includes all three declared frameworks. On the Windows 10 Mobile 14393 x86 emulator, the signed x86 build upgraded and launched, opened a file saved by 0.2.29, saved an edit in place, and reopened the complete text through the system picker. Installation and launch of the ARM package still require a physical ARM32 phone for runtime verification.
