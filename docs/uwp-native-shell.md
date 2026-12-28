# ZenMD UWP native shell

Investigation and implementation: 2026-11-23 through 2026-11-25, UTC+08:00.

## Scope and findings

ZenMD UWP originally hosted the complete application header inside its EdgeHTML WebView. The C# host already owned file pickers, StorageFile access and file activation, clipboard access, sharing, external links, full screen and window captions. Restyling HTML menus had not made those menus native.

The application chrome uses UWP XAML controls across the header, status bar (`NativeStatusBar`), Preferences (`PreferencesPane`), and keyboard shortcut editor (`ShortcutsPane`), alongside native `ContentDialog` prompts and `MenuFlyout` context menus. Narrow windows use a compact header menu, reflowed status bar and a category picker in Preferences. The editor canvas and live Markdown preview run in the EdgeHTML WebView between the native header and footer. The command palette and both sidebar surfaces use XAML in the current Typelle host.

| Surface | Current owner | Assessment |
| --- | --- | --- |
| Application menus, title editing, dirty badge, dynamic Sun/Moon theme icon, header actions | UWP XAML | Native XAML in Row 0 with translated labels, user shortcut hints, unified theme palette, and focus/modal isolation |
| Navigation | UWP XAML (`NavigationSplitView`) | The fixed upper-left pane toggle precedes File or the compact menu. Open, Recent files and Find align under the toggle. Preferences stays in the pane footer. |
| Status bar (`NativeStatusBar`) | UWP XAML | The mode switcher, reading statistics, cursor location and save state remain below the editor. |
| Confirmation and input dialogs | UWP XAML (`ContentDialog`) | Serialized through `SemaphoreSlim(1, 1)` with SDK 10586 1/2/3-button support, localized titles, selection/modal focus restoration, pending-dialog lock, and automatic fallback to `#dialogModal` |
| Context menus (Write, Source, and Read modes) | UWP XAML (`MenuFlyout`) | Native `MenuFlyout` + `MenuFlyoutSubItem` (`Table`, `Turn into`), custom shortcuts, UWP clipboard Cut/Copy/Paste via host bridge, bilingual labels, and zoom-invariant keyboard-navigable web `.context-menu` fallback |
| Theme palette & startup overlay | UWP host & XAML | Active skin/theme palette (`Github`, `Night`, `Newsprint`, `Pixyll`, `Obsidian` light & dark `#1e1e1e`) synced across Windows `TitleBar`, `NativeShell`, `NativeStatusBar`, and theme-aware `StatusOverlay` |
| File pickers, save/open, clipboard, share, window controls | UWP host | Already native; menu and context commands share the established file lifecycle and clipboard bridge |
| Markdown editing, rendering, history, code/math/table/diagram/popover tools | WebView and shared editor | Preserve existing implementation, source/selection guarantees, and added bilingual (`en`/`zh-CN`) visual popovers and EdgeHTML-safe spacing |
| Preferences | UWP XAML (`PreferencesPane`) | Seven categories with bilingual search and immediate setting updates. Browser and unsupported hosts use the existing Preferences dialog. |
| Keyboard shortcut editor | UWP XAML (`ShortcutsPane`) | Opens from Preferences, Help, or the keyboard. Search the localized command list, capture or clear a shortcut, and restore defaults. Browser and unsupported hosts use the WebView dialog. |
| Recent files and document metadata | UWP XAML (`InspectorSummaryPane`) | Renders the current recent-file list and read-only Frontmatter in the inspector's existing right-hand slot. Search and reference links switch that slot to the native inspector detail pane. |
| About, open-source licenses and user guide | UWP XAML (`ProductInfoPane`) | Uses the product and diagnostics data, offline license content and guide text used by the browser. Nested pages return to About and restore the initiating control. |
| Command palette | UWP XAML | Search, result selection and keyboard navigation use native controls. Commands and localized descriptors are shared with the browser palette. |
| Outline and blocks | UWP XAML | Native tabs and rows use the existing document navigator and jump to the original source line. |
| Find, replace and references | UWP XAML | Input, search options, results status and reference jumps use native controls with the existing search and document logic. |

Only ZenMD UWP files changed. The other product checkout and the shared editor core were not modified.

## Compatibility and design

The project builds with VS2015 and SDK 10.0.10586.0, with minimum OS 10.0.10240.0. The later UWP `MenuBar` requires Windows 10 1809; using `Button`, `MenuFlyout`, `MenuFlyoutSubItem` (`IsEnabled`), and `ToggleMenuFlyoutItem` preserves the existing SDK target. For `ContentDialog`, SDK 10586 `IContentDialog` exposes `Title`, `PrimaryButtonText`, `SecondaryButtonText`, `Opened`, `Hide()`, and `ShowAsync()`, without `CloseButtonText` or `DefaultButton`; two-button dialogs map directly to primary/secondary buttons, while three-button dialogs (`Save` / `Discard` / `Cancel`) render equal-width XAML `Button` controls inside `Content` (`ColumnDefinitions` without `Grid.ColumnSpacing`) and serialize calls through `SemaphoreSlim(1, 1)` to prevent overlapping `ContentDialog` exceptions. See Microsoft's [MenuBar reference](https://learn.microsoft.com/en-us/uwp/api/windows.ui.xaml.controls.menubar), [ToggleMenuFlyoutItem reference](https://learn.microsoft.com/en-us/uwp/api/windows.ui.xaml.controls.togglemenuflyoutitem), and [ContentDialog reference](https://learn.microsoft.com/en-us/uwp/api/windows.ui.xaml.controls.contentdialog).

`app.js` owns command definitions, translated labels (`en`/`zh-CN`), user shortcut overrides, active CSS palette values (`readNativeThemePalette()`), and editor state. The versioned shell descriptor exposes these to `MainPage.xaml.cs`; C# contains no second translated catalog. Web chrome and fallback overlays (`.menubar`, `.statusbar`, `#dialogModal` with `#dialogTitle`, `.context-menu`) remain active in plain browser and partial-bridge environments and are hidden/bridged only after `nativeShell.enabled === true`. `syncNativeTitleBarTheme` keys its cache on `theme + ":" + uiStyle` so switching between `typora:night` (`#363b40`) and `obsidian:night` (`#1e1e1e`) updates `TitleBar`, `NativeShell`, and `NativeStatusBar` colors immediately.

The host creates controls once, then updates labels, enabled/checked states, title, dirty indicators (`NativeDirtyBadge`, `NativeStatusDirtyMark`), Sun/Moon glyph (`\uE706`/`\uE708`), status counts, and palette brushes cleanly on change. Menu/context-menu opening and `ContentDialog` prompts flush editor input and capture bookmarks; execution restores source or backward visual selections only for matching `documentEpoch` and mode (or restores focus inside an open managed modal such as `Settings` when triggered from a nested button). Because EdgeHTML blocks `execCommand("cut"/"paste")` and native XAML menu clicks run outside a WebView user gesture, UWP Cut/Copy/Paste context items route through the `copyText` / `getClipboardText` host bridge and push undoable history snapshots.

F10 moves from the editor into the native menu row. Arrow keys navigate menu buttons and flyout items, and browser `.context-menu` supports `ArrowUp`/`ArrowDown`/`Home`/`End`/`Escape` plus scaled CSS `zoom` positioning (`maxWidth`/`maxHeight` clamped to the scaled viewport). Native header, status bar, `ContentDialog`, and context menu actions are uniformly guarded while managed web modals or native dialogs are active (`dialogDepth > 0`).

The title commits on Enter, focus loss, before a native command and before suspension. Escape cancels the uncommitted title. Width measurement uses translated button and status-bar sizes, so compact mode adapts dynamically without hardcoded language widths.

Preferences uses a versioned bridge descriptor derived from the same controls, labels and values as browser Preferences. The host creates XAML controls from that descriptor and sends edits through the existing normalization, persistence, and editor update handlers. Settings labels, dependent controls and enabled states refresh in place. The editor's selection is restored when Preferences closes if the document and mode still match. Native confirmations appear over the current settings surface.

The shortcut editor projects the same command groups, labels and effective bindings as the browser dialog. The WebView adapter applies changes, handles conflicts and persists the binding map. XAML owns search, key capture, the clear and reset controls, and the Back action. Back cancels active capture before closing the pane. Closing a pane opened from Preferences returns to its existing category, search and action. Opening directly from the editor preserves its selection while the document and mode match.

The left SplitView uses CompactInline on wide windows and CompactOverlay on narrow windows. The outer window width at the current zoom determines docking. In short windows the vertical command list and outline scroll together between the fixed pane toggle and Preferences. Focus mode hides both the toggle and the rail. The editor sends parsed headings and blocks directly to the native list. Browser hosts retain the HTML sidebar.

The native inspector keeps the WebView's original right sidebar layout slot and uses the live document and recent-file models. Open, remove and clear continue through the existing recent-file and document-open transactions. The Search and References buttons reveal the native detail controls in the right sidebar, with a Recent button to return. About uses the existing version copy and support-report actions. The product info pane also renders bundled license texts and the offline guide, with browser fallbacks when the host declines the pane.

## Preferences verification for 0.2.10

- The native-shell regression covers settings and translations across all categories, live updates, persistence after reload, dependent controls, browser fallback and selection restoration in Source and Write modes.
- VS2015 MSBuild 14 built an unsigned Debug x64 AppX with SDK 10586. The deployed development layout matched the built host executables and `www/app.js` by SHA-256.
- On Windows 10 22H2, the File menu, status-bar gear, command palette, and Ctrl+, opened Preferences. The pane reopened in the last category and changed its category list to a picker at a narrow width. Switching between English and Simplified Chinese refreshed the labels in place. Chinese search found an English-labeled setting, the smart quotes setting updated both dependent controls, and Esc returned from the keyboard shortcut editor with the search and action intact. The draft reset prompt opened as a native `ContentDialog` and was canceled.

## Shell verification for 0.2.9

| Check | Result |
| --- | --- |
| `node tests/run-native-shell.mjs` | Passed: shared labels/shortcuts, theme palette sync (`#1e1e1e` vs `#363b40`), `NativeStatusBar` contract & `MutationObserver`, `ContentDialog` 3/2-button/prompt/lock/fallback, `MenuFlyout` Source/Write/Read/clipboard/`zh-CN`, and 150% zoom web fallback |
| `npm run lint` (`npm.cmd run lint`) | Passed (0 errors, 0 warnings) |
| `node tests/run-smoke-cdp.mjs` | Passed, 758 assertions |
| `node tests/run-parser-regression.mjs` | Passed, 425 assertions |
| `node tests/run-productization.mjs` | Passed |
| `node tools/sync-editor-core.mjs` | Passed shared editor hashes |
| `$env:SKIP_UWP_BUILD='1'; node tests/run-validation.mjs` | Passed (all non-MSBuild validation steps, including `verifyUwpSourceFeatures`, `run-productization.mjs`, `run-native-shell.mjs`, editor/code suites, smoke 758 assertions, parser 425 assertions; `tests/run-validation.mjs` ran `verifyUwpSourceFeatures` against both `MainPage.xaml.cs` and `MainPage.xaml`) |
| `node tests/run-ui-layout.mjs` | Passed, browser header and responsive/keyboard flows |
| `node tests/run-about-licenses.mjs` | Passed, About/licenses/offline/bilingual/dark checks |
| `node tests/run-file-lifecycle.mjs` | Passed, save/open transaction and stale-callback checks |
| `node tests/run-document-images.mjs` | Passed, managed images/portable export/recovery |
| `node tests/run-release-metadata.mjs` & `node tests/run-distribution-version.mjs` | Passed, 3-part public / 4-part package identity (`0.2.9` / `0.2.9.0`) |
| `node tools/command-sweep.mjs` | Passed: 88 registered, 81 visible, 19 executed, 62 registration-only, 0 failures |
| VS2015 MSBuild 14 `Debug\|x64` build, SDK 10586 | Passed (`0.2.9.0`); unsigned `MarkdownStudio.Uwp_0.2.9.0_x64_Debug.appx` generated (`8339018` bytes) |
| Local `0.2.9.0` development registration | Extracted built `.appx` over `uwp/MarkdownStudio.Uwp/bin/x64/Debug/AppX`, registered with `Add-AppxPackage -Register` (`IsDevelopmentMode : True`), verified SHA-256 parity for `Core` shim (`MarkdownStudio.Uwp.exe`), `entrypoint\MarkdownStudio.Uwp.exe`, and `www\app.js`, and confirmed smoke-launch (`Responding : True`) |

Browser plugin was not available; automated web checks used the repository's existing Chromium/CDP harness. Prior `0.2.8.0` on-device checks via Computer Use verified the initial XAML header flows (`alpha probegamma`, `Native title 测试`); in this `0.2.9` iteration, MSBuild compilation, full `.appx` layout extraction/registration, SHA-256 verification, and smoke-launch process survival ran on the local Windows 10 host.

Note on loose Debug `.appx` layouts: in `.NET Core` UWP Debug builds, `bin/x64/Debug/AppX/MarkdownStudio.Uwp.exe` is the CoreCLR shim (`bin/x64/Debug/Core/MarkdownStudio.Uwp.exe`) while the compiled managed entrypoint lives at `bin/x64/Debug/AppX/entrypoint/MarkdownStudio.Uwp.exe`, and `SyncDebugLooseAppxWebAssets` only refreshes `www/`. Always extract the newly built `.appx` over the `AppX` directory and register `AppxManifest.xml` (without `-DisableDevelopmentMode`), then verify both `Core` shim and `entrypoint` EXE hashes along with `www/app.js`.

This iteration does not establish interactive desktop GUI/pointer input on `0.2.9.0`, signed Release delivery, other architectures, high-contrast/Narrator behavior, or real IME composition behavior. No complete package matrix was requested or run.
