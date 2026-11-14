# VS2015 native build and debug verification

This continues Typora revision `1dc442d` and Obsidian revision `3369f4d`, with the Debug diagnostics and Obsidian host change in this batch. The shared editor remains Core 1.6.1 and the web assets are unchanged.

## Environment and builds

Windows 10 22H2 Pro for Workstations, PowerShell 7, VS2015 14.0.25420.1. The projects target SDK 10.0.10586.0 with minimum Windows version 10.0.10240.0. Existing installations use x64.

| Application | Debug x64 rebuild | Managed debug launch | Release x64 rebuild |
| --- | --- | --- | --- |
| Typora Markdown Studio | Passed | Passed, application symbols loaded | Passed, including .NET Native |
| Obsidian UWP | Passed | Passed, application symbols loaded | Passed, including .NET Native |

The selected builds report zero failed projects. Final Debug rebuilds contain the working diagnostics. Managed-assembly metadata inspection confirmed that `NativeDebugHarness` is present in each Debug assembly and absent from each Release assembly; Release also excludes its constructor call. No installed Release, x86, ARM or ARM64 runtime result is claimed.

Interactive solution restore still reports missing legacy dependency runtimes for `win10-arm64` / `win10-arm64-aot`. The selected x64 rebuilds and deployment succeed with existing restored dependencies. This run does not establish clean restore for those unsupported declarations.

## Actual EdgeHTML results

Both Debug applications returned Edge/18.19045 and WebView/3.0. Bridge readiness passed and installed resource identities matched:

| Application | Resource identity | Minimized parser cases | Native temporary-file self-test |
| --- | --- | --- | --- |
| Typora | `assets-776206480f30e2bbe1d4618b` | 9 / 9 passed | Passed |
| Obsidian | `assets-da1d777039ad0cc23b642ac2` | 9 / 9 passed | Passed |

Each fixture passed expected HTML, exact loading, exact unchanged-mode source, render stability after serialization and repeated-serialization stability. Five comparator controls passed per adapter. These are real EdgeHTML DOM checks with programmatic source and mode setup. They do not reproduce the ten Chromium keyboard/pointer scenarios.

The existing native self-test created a file in each package's temporary folder, loaded it through host activation, saved it through the native bridge, compared disk content and reloaded it. Both returned `ok: true` and `complete: true`. Independent PowerShell readback matched both expected file contents exactly.

Both applications restored and verified original document, title, mode, settings and vault data. Private baselines and pre-test DOMStore copies remain in ignored artifacts. Runtime undo history is outside this persisted-data restoration check.

Both managed Debug x64 sessions were left running after restoration. Temporary diagnostic breakpoints were removed.

## Changes and debugging findings

Obsidian's vault watcher now awaits WebView script completion as well as UI dispatch. A TaskCompletionSource observes callback completion/errors, and cancellation is checked after reading the vault and before invocation. The original CS4014 warning disappeared in Debug and Release builds. Actual external-vault watcher delivery remains unverified.

The same Debug-only harness is compiled by both hosts. A managed request field defers Windows UI work until the app resumes on its UI timer. A synchronous completion point exposes finished data. The controller obtains an application UI frame and handles OLE call rejection; it does not rely on the idle launch frame for WebView state. The [diagnostic README](../tests/native-debug/README.md) provides commands and restoration steps.

One earlier script-debugger trial crashed VS2015 in clr.dll with 0xc0000005 at approximately 2026-11-14 14:19 +08:00. The project user file was restored, and successful checks used managed debugging. Later automation unavailability reflected busy/modal states and is not further crash evidence. An immediate debug restart also produced an already-running activation dialog; successful fresh launches are reported above.

## Evidence and remaining scope

Each repository retains evidence under `artifacts/vs2015-native/`:

- `native-identity.json`, `repros.json`, `native-baseline.json` and `restoration.json`.
- `file-selftest-start.json` and `file-selftest-result.json`; temporary file paths are in the result.
- Product-specific final Debug rebuild, managed launch and Release rebuild logs.
- `debug-session-final.json` confirms each running Debug x64 session and its solution.

The main repository also retains `harness-build-scope.json` with the Debug/Release managed-assembly metadata results for both products.

Shared-core equality and both resource-version checks passed. The selected builds and focused native parser/file checks are verified. Full-corpus parser-profile and forced-serialization differences remain open as described in [the upstream report](upstream-markdown-fixes.md).

Real keyboard routing, selection/next insertion, undo/redo, IME candidate interaction and native visual layout were not established. The desktop helper reported unavailable click geometry and capture timeouts; unrelated SJM.exe security prompts were left for the user. Follow the [current acceptance workflow](editor-acceptance-workflow.md) for those remaining checks.
