<div align="center">

<img src="brand/typelle-mark.png" alt="Typelle Logo" width="108" height="108">

# Typelle

**Offline Markdown writing app for Windows 10 (`10.0.14393.0+`), powered by the <img src="brand/plume-mark.png" alt="Plume Logo" width="18" height="18"> Plume editing engine.**

Open a file, write in a native Windows 10 UWP workspace, keep images with the document, and share or export the finished work.

[Releases](https://github.com/A-BenLi06/Typelle/releases) · [Screenshots](#screenshots) · [Download & Use](#download-and-use) · [Build & Verify](#build-and-verify) · [Release & Support](docs/release-and-support.md) · [Third-Party Notices](THIRD_PARTY_NOTICES.md)

<br>

![Typelle desktop workspace](docs/screenshots/01-main-workspace.png)

</div>

---

The current channel is **preview**. See the device and maintenance checks for stable releases in [Release and support](docs/release-and-support.md). ZIPs bearing earlier product names are historical local builds.

## Highlights

- **Native Windows 10 `10.0.14393.0` UWP Interface**
  - Sharp `0px` Anniversary Update visual styling with light/dark themes, configurable Typelle or Windows system accent color, and High Contrast support.
  - Native top menubar with open-state accent underline and `MenuFlyout` submenus, left Outline / Blocks sidebar with active heading tracking and `AutoSuggestBox` filter, right Inspector (Recent files, Frontmatter metadata, References, Find & Replace), and bottom status bar with Write / Source / Read switcher and cursor jump.
  - Native right-click `MenuFlyout` context menus across the editor canvas, links, Outline, Inspector, and status bar, plus a floating native `AppBarButton` inline formatting toolbar on text selection.
  - Windows 10 Settings-style `SplitView` Preferences with instant settings search and unified Back-arrow navigation across Preferences, Keyboard Shortcuts, and Product Info, plus live Windows 10 Mobile & Continuum adaptation.
- <img src="brand/plume-mark.png" alt="Plume Logo" width="18" height="18"> **Plume Markdown Editing Engine**
  - Visual Write mode, Source view, and Read view with slash/block commands, 185-language code syntax highlighting, offline KaTeX math and Mermaid diagrams, focus mode, and configurable typography.
- **Native Windows File & Export Workflows**
  - Native Open, Save, and Save As with explicit completion/error handling; `.md`, `.markdown`, and `.txt` file activation; managed/relative image portability; Windows Share source & target; standalone HTML, Word-compatible HTML (`.doc`), plain text, Print/PDF, local recovery draft, and workspace backup import/export.

> **Backup note:** A recovery draft is stored in application data. It supplements the Markdown file and does not replace independent backups. Keep important documents and attachments in a location you back up. See the in-app Help for save, image, recovery, and export guidance.

## Screenshots

<table>
  <tr>
    <td width="50%" align="center">
      <a href="docs/screenshots/02-top-menu-open.png"><img src="docs/screenshots/02-top-menu-open.png" alt="Native top menubar and MenuFlyout"></a>
      <br><sub><strong>Native Top Menubar &amp; MenuFlyout</strong> — Open-state accent underline with sharp <code>0px</code> Win10 menus and right-aligned shortcut columns</sub>
    </td>
    <td width="50%" align="center">
      <a href="docs/screenshots/03-command-palette.png"><img src="docs/screenshots/03-command-palette.png" alt="Native Command Palette"></a>
      <br><sub><strong>Command Palette (<code>Ctrl+K</code>)</strong> — Real-time accent query highlight, <code>Segoe MDL2 Assets</code> icons, keycaps, and match footer</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="docs/screenshots/04-find-replace.png"><img src="docs/screenshots/04-find-replace.png" alt="Find and Replace Inspector"></a>
      <br><sub><strong>Find &amp; Replace Inspector (<code>Ctrl+F</code>)</strong> — Compact <code>Aa</code> / <code>\b</code> / <code>.*</code> toggles, leading icons, and live match badge</sub>
    </td>
    <td width="50%" align="center">
      <a href="docs/screenshots/05-native-context-menu.png"><img src="docs/screenshots/05-native-context-menu.png" alt="Native right-click MenuFlyout"></a>
      <br><sub><strong>Native Context Menu</strong> — Authentic UWP <code>MenuFlyout</code> on editor selections for formatting, block conversion, and movement</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="docs/screenshots/06-native-inline-toolbar.png"><img src="docs/screenshots/06-native-inline-toolbar.png" alt="Native floating inline formatting toolbar"></a>
      <br><sub><strong>Native Inline Toolbar</strong> — Floating native <code>AppBarButton</code> strip on Write-mode text selections</sub>
    </td>
    <td width="50%" align="center">
      <a href="docs/screenshots/07-preferences-win10-settings.png"><img src="docs/screenshots/07-preferences-win10-settings.png" alt="Windows 10 Settings-style Preferences"></a>
      <br><sub><strong>Windows 10 Settings-Style Preferences (<code>Ctrl+,</code>)</strong> — <code>SplitView</code> rail, instant filter, native <code>ToggleSwitch</code>, <code>ComboBox</code>, and <code>Slider</code></sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="docs/screenshots/08-shortcuts-pane.png"><img src="docs/screenshots/08-shortcuts-pane.png" alt="Keyboard Shortcuts pane"></a>
      <br><sub><strong>Keyboard Shortcuts Editor</strong> — Searchable bindings, grouped categories, keycaps, and custom shortcut reset</sub>
    </td>
    <td width="50%" align="center">
      <a href="docs/screenshots/01-main-workspace.png"><img src="docs/screenshots/01-main-workspace.png" alt="Desktop main workspace"></a>
      <br><sub><strong>Three-Column Workspace</strong> — Outline filter with <code>3px</code> active accent bar, live document canvas, inspector summary, and native status bar</sub>
    </td>
  </tr>
</table>

## Download and use

### Windows 10 UWP Preview Packages

Signed preview archives (`x86`, `x64`, and `ARM` for Windows 10 `10.0.14393.0+`) are published on [GitHub Releases](https://github.com/A-BenLi06/Typelle/releases). UWP `ARM64` requires `TargetPlatformMinVersion >= 10.0.16299.0`, whereas Typelle maintains Windows 10 `10.0.14393.0` (including Windows 10 Mobile) compatibility.

1. Extract the release ZIP (`Typelle-<version>-preview-uwp-release.zip`).
2. Verify package and dependency hashes without installing:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass -Force
.\Install.ps1 -VerifyOnly -Platform x64
```

3. Sideload from an elevated PowerShell prompt after inspecting/trusting the `CN=MarkdownStudio` signing certificate (`-Platform x86`, `-Platform x64`, or `-Platform ARM`):

```powershell
.\Install.ps1 -Platform x64
```

### Browser Preview

Open `index.html` locally, or serve this directory with `python -m http.server 4173 --bind 127.0.0.1` and visit `http://127.0.0.1:4173/`. The browser version supports Markdown editing and downloads; Windows file binding, native pickers, sharing, and printing use the UWP host.

## Build and verify

The repository has two product development branches.

| Product | Branch | Working checkout |
| --- | --- | --- |
| Typelle | `master` | `obsidian-uwp` |
| Obsidian UWP Experimental | `obsidian-uwp` | `obsidian-uwp-wt` |

Make app UI, adapter, and packaging changes on the product's branch. Use `tools/sync-editor-core.mjs --target <other-checkout>` to verify the shared Plume package, and add `--write` for intentional Core updates. Merged topics can be recorded with archive tags. Use detached validation checkouts and their packages as evidence for the source revision in their release metadata.

The native host is `uwp/MarkdownStudio.Uwp.sln`. Typelle retains the package name and publisher used by ZenMD UWP so a correctly signed higher-version package can upgrade an existing installation and keep its app data. Display branding and the three-component public version come from `product.json`. Public versions start at `0.2.0`; each changed packaged-source iteration increments only the last component (`0.2.1`, `0.2.2`, …, `0.2.60`). The middle component stays `2`. UWP requires four numeric components, so the physical package and assembly version append `.0` (public `0.2.60` becomes package `0.2.60.0`).

Read [UWP build environment](docs/uwp-build-environment.md) before building. Signing requires an explicitly configured publisher certificate. No private key or machine-specific certificate identity is committed.

```powershell
node tools/release-metadata.mjs --write
node tools/update-editor-version.mjs --write
node tests/run-release-metadata.mjs
node tests/run-uwp-build-plan.mjs
node tests/run-distribution-version.mjs
$env:SKIP_UWP_BUILD = '1'
node tests/run-validation.mjs
```

`release-metadata.mjs --write` automatically advances the last public component when packaged source changes; repeated timestamp/revision stamping, rebuilds, and asset-token updates keep that version. Run it before committing a completed source iteration so its automatic version and native manifest changes are included. After the source commit, regenerate the clean-source metadata and resource tokens, select exactly the delivery architectures, remove the skip flag, and run `node tests/run-validation.mjs --release` for a signed candidate. This is package validation, not stable release approval. Every selected architecture must build. The current machine has VS2015 UWP tools for x86/x64/ARM; ARM64 requires a compatible newer UWP workload. Architecture support is established by a successful build and device acceptance, not by a project configuration entry.

`release-metadata.json` and its browser companion carry the public version, separate UWP package version, channel, source revision, working-change status, UTC build time, and source/resource hashes. Fresh per-run package output and byte-for-byte source checks prevent old bundles from entering a new distribution. A generated artifact manifest records ZIP/package hashes.

## Reuse and contribute

Plume is a self-contained package in `shared/editor-core`, with its own API, manifest, example, and unit checks. Typelle and the experimental Obsidian UWP workspace each hold a complete copy. Product persistence, file access, UI, and release policy remain adapter responsibilities. See [Core independence](docs/core-independence.md).

Use `node tools/sync-editor-core.mjs` to verify synchronized package copies and `--write` when intentionally updating the shared package. See [Editor acceptance workflow](docs/editor-acceptance-workflow.md) for targeted checks.

Third-party attributions and distribution checks are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). For a reproducible issue, provide the About diagnostics, Windows version, steps, and a minimal document with private content removed. The maintainer's configured support URL, when available, is exposed in the installed app; no unverified contact destination is invented.

Help → Open-source licenses provides offline access to the bundled licenses, including Mermaid's transitive notices and DOMPurify's terms. About identifies Typelle and the Plume engine and includes publisher and platform information, version copying, and support report export. These screens follow the selected interface language. License documents retain their original wording.

After changing bundled notices or dependency manifests, run `node tools/build-third-party-notices.mjs --write` to regenerate the offline viewer. Builds verify the generated text against its source files. Run `npm ci` and `npm run lint` for the pinned JavaScript checks.
