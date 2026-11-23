# ZenMD UWP native shell

Investigation and implementation: 2026-11-23, UTC+08:00.

## Scope and findings

ZenMD UWP originally hosted the complete application header inside its EdgeHTML WebView. The C# host already owned file pickers, StorageFile access and file activation, clipboard access, sharing, external links, full screen and window captions. Restyling HTML menus had not made those menus native.

The application header now uses UWP XAML controls: application menu buttons, MenuFlyout items and separators, checked menu items, a document-title TextBox and quick action buttons. Narrow windows use a compact MenuFlyout with the same groups as submenus. The editor remains in the WebView below the header.

| Surface | Current owner | Assessment |
| --- | --- | --- |
| Application menus, title editing, header actions | UWP XAML | Migrated in this iteration; a clear boundary with system focus, popup navigation and theme resources |
| File pickers, save/open, clipboard, share, window controls | UWP host | Already native; menu commands continue through the established file lifecycle |
| Markdown editing, rendering, history, code/math/table editing | WebView and shared editor | Preserve the existing implementation and source/selection guarantees |
| Preferences, command palette, help and recent files | WebView | Remain functional; moving these requires a structured settings/data contract before building another presentation layer |
| Confirmation/input dialogs | WebView | A possible next native boundary using ContentDialog, with the existing Promise results and dirty-document transaction guards preserved |
| Context menus and inline editing tools | WebView | Require separate pointer-coordinate, selection and focus work; not migrated by the application-menu change |

Only ZenMD UWP files changed. The other product checkout and the shared editor core were not modified.

## Compatibility and design

The project builds with VS2015 and SDK 10.0.10586.0, with minimum OS 10.0.10240.0. The later UWP MenuBar requires Windows 10 1809; using Button, MenuFlyout, MenuFlyoutSubItem and ToggleMenuFlyoutItem preserves the existing SDK target. These are system XAML controls, including the popup contents. See Microsoft's [MenuBar reference](https://learn.microsoft.com/en-us/uwp/api/windows.ui.xaml.controls.menubar) and [ToggleMenuFlyoutItem reference](https://learn.microsoft.com/en-us/uwp/api/windows.ui.xaml.controls.togglemenuflyoutitem).

`app.js` owns command definitions, translated labels, user shortcut overrides and editor state. The versioned shell descriptor exposes these to `MainPage.xaml.cs`; C# contains no second translated menu catalog. Web menus use the same label function. The browser retains its header, and the UWP host hides it only after the native shell handshake succeeds.

The host creates controls once, then updates their labels, enabled/checked states, title and light/dark theme. Updates are coalesced and unchanged snapshots are not sent. Menu opening flushes editor input and captures a bookmark; execution validates the item against the current definitions and restores the selection only for the same document epoch and mode. Undo availability, read-mode restrictions and managed modals are checked again at execution time.

F10 moves from the editor into the native menu row. Arrow keys navigate menu buttons and flyout items. Application shortcuts from File/View/Themes/Help and search commands also work while native header controls have focus; title selection, clipboard and text undo stay with the TextBox. Shortcut hints use the existing strings because the targeted SDK predates modern accelerator-label APIs.

The title commits on Enter, focus loss, before a native command and before suspension. Escape cancels the uncommitted title. Managed web dialogs disable the native header while open. Width measurement uses translated button sizes, so compact mode does not depend on hardcoded language widths.

## Verification

| Check | Result |
| --- | --- |
| `node tests/run-native-shell.mjs` | Passed: activation/fallback, shared labels, custom shortcuts, bilingual updates, backward visual/source selections, undo/redo, read mode, theme/check state, modal isolation, title and F10 bridge |
| `npm run lint` | Passed |
| `node tests/run-smoke-cdp.mjs` | Passed, 758 assertions |
| `node tests/run-parser-regression.mjs` | Passed, 425 assertions |
| `node tests/run-ui-layout.mjs` | Passed, browser header and responsive/keyboard flows |
| `node tests/run-file-lifecycle.mjs` | Passed, save/open transaction and stale-callback checks |
| `node tools/command-sweep.mjs` | Passed: 88 registered, 81 visible, 19 executed; 62 registration-only |
| VS2015 Debug x64 build, SDK 10586 | Passed; unsigned development package generated |
| Windows 10 desktop, actual EdgeHTML/XAML | Native menus opened; source and visual selection survived native formatting; continued input reached the selection; F10/Right/Down/Enter executed Undo; dark menu/check state and approximately 510-pixel compact submenus worked |
| Final 0.2.8.0 development registration | Verified installed version; native title containing Chinese committed before Ctrl+, opened Preferences; native controls disabled during the modal and recovered afterwards; read-mode formatting items disabled |

Browser plugin was not available; automated web checks used the repository's existing Chromium/CDP harness. On-device input used the Computer Use plugin. The disposable native document began as `alpha beta gamma`; the Windows double-click selection included the space after `beta`. The later visual replacement persisted exactly as `alpha probegamma`, and the native title persisted as `Native title 测试`. The original workspace DOMStore was backed up and restored byte-for-byte afterwards.

The existing loose Debug AppX directory initially contained an older executable despite updated web resources. Device testing therefore refreshed the entire development layout from the newly built AppX, then used `Add-AppxPackage -Register <layout>\AppxManifest.xml` in Windows PowerShell. An unpacked development layout should not use `-DisableDevelopmentMode`. Verify the registered version and all deployed assets before interpreting host behavior; copying only `www` does not deploy a changed C# host.

This iteration does not establish signed Release delivery, other architectures, high-contrast/Narrator behavior or real IME composition behavior. No complete package matrix was requested or run.
