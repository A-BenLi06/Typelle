# VS2015 native diagnostics

The Debug host accepts JavaScript through `NativeDebugHarness.Request`. A UI timer executes it after the debugger resumes, awaits the WebView operation and reaches a synchronous completion breakpoint with cleared pending state. Release excludes this source. Results use UTF-8 Base64 segments to preserve large strings and Unicode.

`Invoke-NativeScript.ps1` finds the specified VS2015 instance and its solution's application. It obtains an application UI frame using a temporary timer breakpoint when needed, creates its own completion breakpoint and removes its temporary breakpoints. It leaves the application paused after returning a result. Unrelated breakpoints produce an explicit error.

Use PowerShell 7 with `-STA`. The OLE message filter retries rejected automation calls for a bounded interval. An unavailable automation object can indicate a busy IDE or a modal dialog; it does not establish a process crash.

## Focused parser checks

Start the intended solution in VS2015 with Debug x64, Local Machine and the managed debugger. Select that IDE's process explicitly:

```powershell
Get-Process devenv | Select-Object Id, MainWindowTitle
$editorVsPid = [int](Read-Host 'VS2015 process ID')
node tests/native-debug/build-scripts.mjs
pwsh -NoProfile -STA -File tests/native-debug/Invoke-NativeScript.ps1 -VsProcessId $editorVsPid -ScriptPath artifacts/vs2015-native/baseline.js -OutputPath artifacts/vs2015-native/native-baseline.json
node tests/native-debug/build-scripts.mjs
pwsh -NoProfile -STA -File tests/native-debug/Invoke-NativeScript.ps1 -VsProcessId $editorVsPid -ScriptPath artifacts/vs2015-native/repros.js -OutputPath artifacts/vs2015-native/repros.json
```

The generator reads existing minimized fixtures and the DOM comparator. The checks cover comparator controls, expected HTML, exact loading/no-op source and serialization stability. Setup uses source input and mode controls programmatically. It does not establish real keyboard, pointer or IME behavior. A selected native vault is rejected before fixture loading; use a disposable local workspace.

Capture the baseline before setup. It contains private document, settings and storage data and belongs under ignored artifacts. Regenerate scripts after capture to create the restoration verifier.

## Native file lifecycle

```powershell
pwsh -NoProfile -STA -File tests/native-debug/Invoke-NativeScript.ps1 -VsProcessId $editorVsPid -ScriptPath artifacts/vs2015-native/file-selftest-start.js -OutputPath artifacts/vs2015-native/file-selftest-start.json
pwsh -NoProfile -STA -File tests/native-debug/vs-debug.ps1 -VsProcessId $editorVsPid -Action Continue
pwsh -NoProfile -STA -File tests/native-debug/Invoke-NativeScript.ps1 -VsProcessId $editorVsPid -ScriptPath artifacts/vs2015-native/file-selftest-result.js -OutputPath artifacts/vs2015-native/file-selftest-result.json
```

The start response acknowledges the request. Verify `pending: false`, `result.ok: true` and `result.complete: true`; let the app run before reading again when pending. The existing host self-test creates a temporary StorageFile, activates it, saves it through the native bridge, reads disk content and reloads it.

## Cached file provider completion

The standalone check exercises the production write helper with controlled provider outcomes. Run it from the repository root with the VS2015 compiler, Windows 10 SDK aggregate metadata, and .NET Framework 4.6.1 targeting pack.

```powershell
$zenMsbuild = node --input-type=module -e 'import {discoverMsbuildCandidates, resolveBuildPlan} from "./tools/uwp-build-plan.mjs"; const plan = resolveBuildPlan("x64", discoverMsbuildCandidates()); if (plan.skipReason) throw new Error(plan.skipReason); console.log(plan.msbuild);'
if ($LASTEXITCODE -ne 0) { throw 'The UWP build plan is unavailable.' }
$zenCompiler = Join-Path (Split-Path -LiteralPath $zenMsbuild) 'csc.exe'
$zenSdk = (Get-ItemProperty -LiteralPath 'HKLM:/SOFTWARE/WOW6432Node/Microsoft/Windows Kits/Installed Roots').KitsRoot10
$zenMetadata = Join-Path $zenSdk 'UnionMetadata/Windows.winmd'
$zenRuntime = Join-Path $env:windir 'Microsoft.NET/Framework64/v4.0.30319/System.Runtime.WindowsRuntime.dll'
$zenFacade = Join-Path ${env:ProgramFiles(x86)} 'Reference Assemblies/Microsoft/Framework/.NETFramework/v4.6.1/Facades/System.Runtime.dll'
$zenTemp = [System.IO.Directory]::CreateTempSubdirectory('zenmd-cached-file-write-').FullName
$zenChecks = Join-Path $zenTemp 'CachedFileWriteChecks.exe'
& $zenCompiler /nologo /target:exe "/out:$zenChecks" "/r:$zenMetadata" "/r:$zenRuntime" "/r:$zenFacade" 'uwp/MarkdownStudio.Uwp/CachedFileWrite.cs' 'tests/native-debug/CachedFileWriteChecks.cs'
if ($LASTEXITCODE -ne 0) { throw 'The cached file check did not compile.' }
& $zenChecks
```

## Restore the workspace

```powershell
pwsh -NoProfile -STA -File tests/native-debug/Invoke-NativeScript.ps1 -VsProcessId $editorVsPid -ScriptPath artifacts/vs2015-native/restore.js -OutputPath artifacts/vs2015-native/restoration-start.json
pwsh -NoProfile -STA -File tests/native-debug/vs-debug.ps1 -VsProcessId $editorVsPid -Action Continue
pwsh -NoProfile -STA -File tests/native-debug/Invoke-NativeScript.ps1 -VsProcessId $editorVsPid -ScriptPath artifacts/vs2015-native/check-restored.js -OutputPath artifacts/vs2015-native/restoration.json
pwsh -NoProfile -STA -File tests/native-debug/vs-debug.ps1 -VsProcessId $editorVsPid -Action Continue
```

The scheduled reload must run before the final check. Verify document, title, mode, settings and vault comparisons. Fixture setup and process restarts reset runtime history; restoration covers document and persisted workspace data.
