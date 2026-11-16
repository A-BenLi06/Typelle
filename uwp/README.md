# UWP Host

This folder contains the Windows 10 Universal Windows Platform host for the editor.

## Runtime Model

- App model: UWP (`Windows.Universal`)
- Web surface: `Windows.UI.Xaml.Controls.WebView`
- Editor URI: `ms-appx-web:///www/index.html`
- Minimum OS: Windows 10 `10.0.10240.0`
- SDK target: Windows 10 SDK `10.0.10586.0`
- Solution platforms: `x86`, `x64`, `ARM` (ARM32), `ARM64`

The project links the root web editor assets into `www/` at package time:

- `index.html`
- `app.js`
- `styles.css`

Branded UWP tile, store-logo, lock-screen, and splash-screen PNG assets live under `Assets/`. Regenerate them with:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File ..\tools\generate-uwp-assets.ps1
```

The host uses the classic UWP XAML `WebView`, not WebView2 or an external Edge/Chrome browser. Windows 10 22H2 no longer shipping the old Edge browser shell does not prevent the UWP `WebView` control from loading packaged `ms-appx-web` content.

## WebView Diagnostics

`MainPage.xaml` contains a small loading/error overlay above the WebView. `MainPage.xaml.cs` reports:

- WebView navigation start and failure status.
- Editor readiness after navigation, including missing DOM/bridge/test-surface pieces.
- Invalid JSON received through `ScriptNotify`.

After WebView navigation succeeds, the host runs a small readiness script inside the actual UWP WebView and waits for the editor shell, source textarea, rendered preview, UWP bridge, and test hook to exist before it hides the overlay or loads an activated file. It then performs a no-op native bridge round trip through `window.external.notify`, C# `WebView.ScriptNotify`, `InvokeScriptAsync`, and `window.MarkdownStudioUwp.receive(...)`.

The root `app.js` also includes old-WebView compatibility polyfills for DOM collection iteration, `Array.prototype.find`, string helpers, `Element.matches`, `Element.closest`, `Node.remove`, and multi-argument `DOMTokenList` calls. `styles.css` keeps fallback declarations before newer CSS such as `color-mix()` and `min()`/`max()`.

## Native Bridge

The web editor calls `window.external.notify(...)` only when it is running inside the UWP host. The host listens through `WebView.ScriptNotify` and returns results to `window.MarkdownStudioUwp.receive(...)`. The JavaScript bridge treats old UWP host objects as callable even when `typeof window.external.notify` is not reported as `"function"`.

Native commands:

- `openMarkdown`: opens a `FileOpenPicker` for `.md`, `.markdown`, and `.txt`, then loads the result into the editor.
- `openRecentMarkdown`: reopens a Markdown/text file from a UWP `MostRecentlyUsedList` token.
- `removeRecentMarkdown`: removes a single `MostRecentlyUsedList` token when the editor removes a recent row.
- `clearRecentMarkdown`: clears the editor's UWP `MostRecentlyUsedList` tokens when the editor clears recent files.
- `clearCurrentFile`: clears the host's current `StorageFile` binding after new local documents so a later Save cannot overwrite a previously opened file.
- `saveMarkdown`: saves to the current Markdown file when one has been opened, activated, or saved; otherwise opens a `FileSavePicker`.
- `saveMarkdownAs`: always opens a `FileSavePicker` for Markdown.
- `saveHtml`: opens a `FileSavePicker` for HTML export.
- `revealCurrentFile`: opens the current Markdown file's parent folder through the Windows launcher when the editor has a native file binding.
- `getCurrentFilePath`: returns the bound `StorageFile.Path` so the editor can copy the native file path.
- `copyText`: writes Markdown or rendered plain text through the native Windows text clipboard.
- `copyHtml`: writes standalone HTML exports through the native Windows HTML clipboard format with text fallback.
- `shareDocument`: opens the Windows share UI with Markdown text, standalone HTML data, and a temporary `.md` file attachment.
- `openExternalLink`: opens http, https, mailto, and tel links with the Windows launcher instead of navigating the editor WebView away from the document.
- `setWindowTitle`: keeps the native UWP window title aligned with the current document name and unsaved-change marker.
- `setTitleBarTheme`: keeps the native UWP title bar colors aligned with the editor light/dark theme.
- `printDocument`: asks the host to invoke the WebView print/PDF path.
- On app suspension, `App.OnSuspending` takes a deferral and asks `MainPage` to run the editor's `saveForSuspension` script so pending autosave changes are flushed before Windows freezes the process.
- `openBackup`: opens a `FileOpenPicker` for JSON workspace backups.
- `saveBackup`: opens a `FileSavePicker` for JSON workspace backups.

The manifest allows script notification only for `ms-appx-web:///www/index.html`, registers `.md`, `.markdown`, and `.txt` file activation with content types, a file association logo, and an Explorer InfoTip, and registers a Windows share target for shared `.md`, `.markdown`, and `.txt` files, common image files, plus Text, HTML, WebLink, and Bitmap payloads. HTML share payloads are converted into editable Markdown, WebLink payloads are converted into Markdown links, image shares are converted into Markdown data images, and multiple shared files are merged into one sectioned unbound Markdown document so Save uses a picker instead of overwriting any previous native file.

If activated-file loading fails, or the editor rejects activation because the current document has unsaved changes, the host keeps the pending `StorageFile` and shows the error in the XAML overlay instead of losing the activation silently or rebinding Save to the rejected file. Native Markdown open/save/activation responses include a `MostRecentlyUsedList` token for the editor's Recent panel. Native save/export responses include the `FileUpdateStatus` result; the editor status text distinguishes a completed write from `complete: false`. When a native file is bound, the reveal-current-file command resolves the `StorageFile` parent folder and launches it through Windows. The editor also records autosave recovery diagnostics, surfaces them in About, and includes them in JSON workspace backups.

## Build

For current setup and commands, use [UWP build environment](../docs/uwp-build-environment.md). Package validation requires every requested target; explicit partial diagnostics are development-only. The machine-specific build observations below are historical evidence, and direct MSBuild commands require an explicitly configured signing identity.

On this machine, Visual Studio 2015 plus MSBuild 14 can build and sign `Debug` and `Release` packages for `x86`, `x64`, and `ARM`:

```powershell
& 'C:\Program Files (x86)\MSBuild\14.0\Bin\MSBuild.exe' '.\MarkdownStudio.Uwp.sln' /t:Rebuild /p:Configuration=Debug /p:Platform=x86 /v:minimal
& 'C:\Program Files (x86)\MSBuild\14.0\Bin\MSBuild.exe' '.\MarkdownStudio.Uwp.sln' /t:Rebuild /p:Configuration=Debug /p:Platform=x64 /v:minimal
& 'C:\Program Files (x86)\MSBuild\14.0\Bin\MSBuild.exe' '.\MarkdownStudio.Uwp.sln' /t:Rebuild /p:Configuration=Debug /p:Platform=ARM /v:minimal
& 'C:\Program Files (x86)\MSBuild\14.0\Bin\MSBuild.exe' '.\MarkdownStudio.Uwp.sln' /t:Rebuild /p:Configuration=Release /p:Platform=x86 /v:minimal
& 'C:\Program Files (x86)\MSBuild\14.0\Bin\MSBuild.exe' '.\MarkdownStudio.Uwp.sln' /t:Rebuild /p:Configuration=Release /p:Platform=x64 /v:minimal
& 'C:\Program Files (x86)\MSBuild\14.0\Bin\MSBuild.exe' '.\MarkdownStudio.Uwp.sln' /t:Rebuild /p:Configuration=Release /p:Platform=ARM /v:minimal
```

The repository-level validation runner copies the latest x86, x64, and ARM `.appxbundle`, `.appxsym`, `.cer`, and dependency packages into `artifacts/uwp-debug` and `artifacts/uwp-release`. Each artifact folder also gets an `Install.ps1` sideload helper, an `Uninstall.ps1` removal helper, an `INSTALL.md` with platform-specific commands, a `VERIFY.md` handoff checklist, a `RELEASE.md` summary with package/platform status, and a `manifest.json` with SHA256 hashes. Validation verifies the manifest entries against file sizes and SHA256 hashes, runs the browser smoke test and Markdown parser regression matrix, runs `Install.ps1 -VerifyOnly` to check the no-install verification path, opens each `.appxbundle` and inner `.appx` to verify the packaged UWP manifest, product description, branded asset dimensions, `ms-appx-web` rule, Markdown file associations with content types/icon/InfoTip, `.md`/`.markdown`/`.txt` plus image file share-target registration, StorageItems/Text/HTML/WebLink/Bitmap share-target registration, share-target HTML-to-Markdown conversion, share-target WebLink-to-Markdown conversion, share-target image-to-Markdown conversion, multi-file share-target merging, safe rich HTML paste conversion, safe Markdown link/image formatting, dropped multi-file merging, executable, CJK-aware document statistics, standard find/replace shortcuts, save shortcuts, responsive search-panel reveal, search option controls, keyboard search/replace workflow, self-contained HTML export support, plain-text export/copy support, clipboard copy support, native rich HTML clipboard support, native file path copy, native share support with Markdown file attachments, external link launcher support, UWP suspension autosave flushing, native window-title sync, native title-bar theme sync, print bridge support, workspace backup bridge support with autosave diagnostics, recent cleanup bridge support, native current-file binding guards, reveal-current-file support, compact icon toolbar assets, and `www/` editor assets, then writes `artifacts/toolchain-report.json` with built platforms and ARM64 skip reasons. It also creates verified distribution archives under `artifacts/TyporaMarkdownStudio-0.1.0.0-uwp-debug.zip` and `artifacts/TyporaMarkdownStudio-0.1.0.0-uwp-release.zip`, with top-level ZIP hashes in `artifacts/distribution-manifest.json`. The generated installer verifies the selected bundle, certificate, and dependencies against `manifest.json` before installing unless `-SkipHashCheck` is explicitly supplied; add `-VerifyOnly` to stop before certificate trust or installation.

The same package audit checks that `Ctrl+S` save, `Ctrl+Shift+S` Markdown Save As, `Ctrl+G` go-to-line navigation, and `Ctrl+Shift+T` theme switching are present in the packaged editor assets.
It also verifies source-formatting and block-operation shortcut handlers for inline Markdown, strikethrough, highlight, paragraph, heading, comment, list, task, quote, move, duplicate, and delete commands.
It also verifies that the packaged write-mode block toolbar exposes the full H1-H6 heading transform range.
It also verifies that native current-file path copy is wired through the UWP host and clipboard bridge.
It also verifies that native system share is wired through the UWP share UI with HTML payload support.
It also verifies that external preview links route through the UWP host and Windows launcher.
It also verifies that the package is registered as a Windows share target and that UWP share-target activation reads shared Markdown/text files, image files, Text, HTML, HTML-to-Markdown conversion, WebLink-to-Markdown conversion, Bitmap image payloads, and merged multi-file shares.
It also verifies selected-text status statistics in the packaged editor assets.

Run the ARM64 preflight independently with:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File ..\tools\check-uwp-arm64-toolchain.ps1
```

Use `-FailOnMissing` when ARM64 package generation is a strict release requirement. The distribution ZIPs include this script under `tools/` and include `toolchain-report.json` at the ZIP root.

The project currently sets:

```xml
<AppxBundle>Always</AppxBundle>
<AppxBundlePlatforms>$(Platform)</AppxBundlePlatforms>
```

This keeps VS2015 local validation focused on the selected platform. A multi-platform bundle on VS2015 tries to build incompatible subpackages such as ARM64 and can block ordinary x86 WebView debugging.

Package signing is enabled by default and requires an explicit certificate identity. Set `UWP_SIGNING_CERTIFICATE_THUMBPRINT`, or an external `UWP_SIGNING_CERTIFICATE_KEY_FILE` and password through the build environment. Standard MSBuild signing properties remain supported. No developer certificate thumbprint is stored in the project. See [UWP build environment](../docs/uwp-build-environment.md) for provisioning, toolchain discovery, clean-checkout restore and strict `--release` validation.

## Platform Notes

Visual Studio 2015 is useful here for `x86`, `x64`, and `ARM` (ARM32) UWP validation when the VS2015 Tools for Universal Windows Apps components are installed. The project uses the VS2015 `project.json` UWP restore path with `Microsoft.NETCore.UniversalWindowsPlatform` 5.1.0.

`ARM64` remains in the solution/platform target matrix and `project.json` runtime list for the product target, but MSBuild 14's C# compiler rejects `/platform:ARM64`. The validation runner and `tools/check-uwp-arm64-toolchain.ps1` audit ARM64 by looking for a newer MSBuild with matching UWP `WindowsXaml` targets. In the previous machine audit, MSBuild 18 was present without its UWP target set. Current validation fails a requested ARM64 target in that state unless an explicit development-only partial run is selected. Actual ARM64 package generation requires installing a newer UWP workload/toolchain with ARM64 support from an elevated PowerShell prompt; after that, set `UWP_ARM64_MSBUILD` to the newer `MSBuild.exe` if the runner does not auto-detect it.

This project intentionally targets the UWP `Windows.Universal` app model. It is not a WinUI 3 desktop app, Desktop Bridge app, WPF shell, or WinForms shell.
