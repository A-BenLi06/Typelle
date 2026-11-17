> Historical audit record. Current ZenMD UWP identity, release gates, upgrade/recovery process, and known delivery limits are maintained in [Release and support](release-and-support.md). This file does not certify current source or packages.

# Release Audit

Current build setup and release gates are defined in [UWP build environment](uwp-build-environment.md) and [editor acceptance workflow](editor-acceptance-workflow.md). Every requested package target must now build; only explicitly partial development diagnostics may skip unavailable tools. Machine-specific results below retain their original evidence scope.

Date checked: 2026-07-03

## Deliverable Snapshot

- Product name: Typora Markdown Studio
- Package identity: `MarkdownStudio.Uwp`
- Package version: `0.1.0.0`
- App model: Windows 10 UWP (`Windows.Universal`)
- Web surface: classic XAML `Windows.UI.Xaml.Controls.WebView`
- Editor assets: `index.html`, `app.js`, `styles.css`
- First-run document: polished `Welcome` sample with legacy draft autosave migration
- Workspace backup: JSON import/export for the current document, editor state, settings, recent-file index, and autosave recovery diagnostics
- Suspension safety: UWP app suspension takes a lifecycle deferral and flushes pending WebView autosave changes before the process is frozen
- Workspace reset: command palette action restores the welcome document, default UI settings, empty autosave storage, and clears recent-file state
- Recent files: reopen, remove, and clear flows backed by UWP `MostRecentlyUsedList` token cleanup
- Markdown TOC: command palette actions generate, insert, or copy a Markdown table of contents from the current outline with unique URL-encoded anchors for repeated and Unicode/CJK headings
- Reveal current file: command palette action asks the UWP host to open the bound Markdown file's parent folder in File Explorer
- Copy current file path: command palette action copies the bound UWP `StorageFile.Path` through the native clipboard bridge
- Clipboard copy: command palette actions copy Markdown source, standalone HTML, or rendered plain text; UWP writes Markdown/plain text through the text clipboard and standalone HTML through the native Windows HTML clipboard format with rendered-text fallback
- System share: command palette action opens the Windows share UI with Markdown text, standalone HTML data, and a temporary `.md` file attachment from the current document
- Share target: package registration accepts shared `.md`, `.markdown`, and `.txt` files, common image files, plus Text, HTML, WebLink, and Bitmap payloads from the Windows share UI as new unbound Markdown documents, with incoming HTML converted into editable Markdown, WebLinks converted into Markdown links, image shares converted into Markdown data images, and multiple shared files merged into one sectioned draft
- Plain-text export: command palette action saves rendered text through browser download or a native UWP `.txt` save picker
- Document statistics: status bar counts Latin words plus CJK readable characters for document and selected-text word/read-time estimates
- Search shortcuts: `Ctrl+F`, `Ctrl+H`, `F3`, and `Shift+F3` work from editor and non-editor controls; narrow layouts reveal the search/replace panel; search and replace fields support case-sensitive, whole-word, regex, and Enter-driven navigation/replacement with capture-group regex replacements
- UI style skins: Settings segmented buttons and the `Switch UI style (Typora / Obsidian)` command palette action switch `data-ui` between the replicated Typora `github.css` skin and the replicated Obsidian default skin; the workspace ribbon (Obsidian skin) toggles side panels, focuses search, and opens settings; the choice persists in autosave and workspace backups
- Writing productivity: visual table `Tab`/`Shift+Tab` navigation with row append, visual paste-URL-as-link conversion, `Ctrl+=`/`Ctrl+-` font size shortcuts, and the `Ctrl+/` keyboard shortcuts reference panel, all validated inside the UWP package
- Chrome polish: thin overlay scrollbars, accent selection and caret colors, accent task checkboxes, and subtle toolbar hover transitions, all validated inside the packaged `www/styles.css`
- Typewriter scrolling: Settings checkbox, `Toggle typewriter scrolling` command palette action (`Ctrl+Alt+T`), persisted in autosave and workspace backups, keeping the caret line near forty percent of the editor pane while writing
- Typora-style typing: completing inline marker pairs (`**bold**`, `*italic*`, `` `code` ``, `~~strike~~`, `==mark==`, `$math$`) auto-converts to live formatting in the visual editor, and Enter continues blockquotes with proper multi-paragraph `>` serialization
- External links: rendered links open through the UWP host and Windows launcher so the editor WebView stays on the document
- Print/PDF: shared editor command with `Ctrl+P`, browser fallback, and UWP WebView bridge routing
- UWP shell assets: branded tile, store-logo, lock-screen, and splash-screen PNGs under `uwp/MarkdownStudio.Uwp/Assets`
- Generated packages: `Debug|x86`, `Debug|x64`, `Debug|ARM`, `Release|x86`, `Release|x64`, `Release|ARM`
- Artifact folders: `artifacts/uwp-debug`, `artifacts/uwp-release`
- Distribution archives: `artifacts/TyporaMarkdownStudio-0.1.0.0-uwp-debug.zip`, `artifacts/TyporaMarkdownStudio-0.1.0.0-uwp-release.zip`

## Passed Validation

The latest local validation run passed:

```powershell
node tests\run-validation.mjs
```

Coverage includes:

- JavaScript syntax checks for the app, smoke runner, and parser regression runner.
- Browser smoke test through a temporary local static server and headless Chrome CDP.
- ARM64 UWP toolchain preflight through `tools/check-uwp-arm64-toolchain.ps1`, with `-FailOnMissing` available for a strict gate.
- Markdown parser regression matrix through the same browser/CDP harness.
- Editor workflows for first-run welcome content, UWP suspension autosave flushing, browser/UWP window-title dirty markers, UWP title-bar theme sync, CJK-aware document and selection statistics, standard find/replace shortcuts, source-formatting shortcuts including strikethrough/highlight, paragraph and H1-H6 heading keys, visual H1-H6 block transforms, block move/duplicate/delete shortcuts, `Ctrl+G` go-to-line navigation, `Ctrl+S` save, `Ctrl+Shift+S` Markdown Save As, `Ctrl+Shift+T` theme switching, responsive search-panel reveal, case-sensitive, whole-word, and regex search/replace options, invalid-regex status feedback, keyboard search/replace, Markdown TOC generation/copy/insert with unique duplicate and Unicode anchors, safe rich HTML paste conversion, plain-text export/copy, self-contained HTML export, Markdown/HTML clipboard copy, native rich HTML clipboard copy, native file path copy, native system share with Markdown file attachment, external link launcher requests, `Ctrl+P` print/PDF requests, workspace backup import/export with autosave recovery diagnostics, local workspace reset, recent-file management, native current-file binding safety, reveal-current-file requests, source/write/split/read modes, compact toolbar accessibility, settings, about panel, file dirty-state handling, safe Markdown link/image formatting, dropped multi-file merge, UWP bridge protocol, recent files, search/replace, source-preview mapping, and horizontal overflow.
- Markdown workflows for frontmatter, ATX headings with optional closing markers, Setext headings, thematic breaks, indented code blocks, fenced code info strings with line highlights, variable-backtick inline code spans, Markdown comments, protected raw HTML blocks, allow-listed safe inline HTML tags, forged inline HTML metadata hardening, HTML entity references, paragraph hard breaks, blockquote nested blocks including quoted Setext headings, indented code, fenced code, diagrams, and display math, inline marker variants, intraword underscore safety, full/collapsed/shortcut reference links and images, angle-bracket, multiline-title, nested-bracket, and escaped-bracket reference definitions, structured footnotes with repeated-reference backlinks, wiki links/embeds, escaped inline punctuation, autolinks, autolink trailing punctuation, angle autolinks, www autolinks, bare email autolinks, parenthesized inline URLs, nested and inline-formatted resource labels, angle-bracket inline destinations, inline link/image title variants, images, safe link/image insertion, callouts with aliases, collapsible markers, and structured bodies, inline and display math, diagrams, tables with escaped pipe and code-span pipe cells, semantic nested lists with continuation blocks, task checkboxes, fenced code blocks, slash menus, visual block tools, fenced-definition safety, unsafe URL neutralization, and write-mode round trips.
- UWP package rebuilds for Debug and Release across x86, x64, and ARM with MSBuild 14.
- ARM64 toolchain audit with built/skipped results written to `artifacts/toolchain-report.json`.
- Artifact manifest verification against generated file sizes and SHA256 hashes.
- No-install installer verification through `Install.ps1 -VerifyOnly`.
- Package-content verification for every generated `.appxbundle`, including inner `.appx` manifest identity/version/architecture, product description, UWP `ms-appx-web` rule, Markdown file associations with content types/icon/InfoTip, `.md`/`.markdown`/`.txt` plus image file share-target registration, StorageItems/Text/HTML/WebLink/Bitmap share-target registration, share-target HTML-to-Markdown conversion, share-target WebLink-to-Markdown conversion, share-target image-to-Markdown conversion, multi-file share-target merging, safe rich HTML paste conversion, protected raw HTML block, safe inline HTML, and HTML entity preservation, safe Markdown link/image formatting, dropped multi-file merging, executable, branded UWP asset dimensions, first-run welcome sample, CJK-aware document statistics, selection status statistics, standard find/replace shortcuts, source-formatting shortcuts including strikethrough/highlight, paragraph and H1-H6 heading commands, visual H1-H6 block transforms, block operation shortcuts, go-to-line navigation, save shortcuts, theme toggle shortcut, responsive search-panel reveal, search option controls, keyboard search/replace workflow, Markdown TOC commands, Unicode heading anchor encoder, wiki embed renderer/serializer, and fenced code line highlight parser/styles, plain-text export/copy support, self-contained HTML export support, clipboard copy support, native rich HTML clipboard support, native file path copy, native share support with Markdown file attachments, external link launcher support, UWP suspension autosave flushing, native window-title sync (document name plus unsaved marker, without the product suffix the UWP caption appends), native title-bar theme sync, EdgeHTML-safe preview re-rendering that suspends contenteditable around markup swaps, print workflow support, workspace backup support with autosave diagnostics, workspace reset support, recent cleanup support, native current-file binding guards, reveal-current-file support, compact icon toolbar assets, and `www/` editor assets.
- Distribution ZIP generation and read-back verification, with top-level hashes written to `artifacts/distribution-manifest.json`; each ZIP includes `toolchain-report.json` and `tools/check-uwp-arm64-toolchain.ps1`.

## Installability

Each artifact folder contains:

- Platform `.appxbundle` packages for x86, x64, and ARM.
- Matching `.appxsym` symbol packages.
- Matching `.cer` test certificates.
- Platform dependency `.appx` files under `Dependencies/`.
- `Install.ps1`, which selects a package platform, verifies the selected bundle, certificate, and dependencies against `manifest.json`, falls back to a .NET SHA256 verifier when `Get-FileHash` is unavailable, supports `-VerifyOnly` for no-install verification, trusts the matching certificate from an elevated PowerShell prompt, and installs dependencies plus the bundle.
- `Uninstall.ps1`, which removes the installed `MarkdownStudio.Uwp` package for the current user or, with elevation, all users; it supports `-WhatIf` previews.
- `INSTALL.md`, with quick install, safe verification, and manual sideload commands.
- `VERIFY.md`, with a compact handoff checklist for package verification, install, remove, and release evidence.
- `RELEASE.md`, with product surface, built platforms, no-install verification, install commands, package hashes, and ARM64 status for the artifact folder.
- `manifest.json`, with SHA256 hashes for the deliverable files.
- The distribution ZIP also includes `toolchain-report.json` and `tools/check-uwp-arm64-toolchain.ps1` for ARM64 readiness evidence.

The validation runner opens each generated `.appxbundle` and inner `.appx` to prove the package contains the expected UWP manifest, executable, branded shell assets, file associations, and editor assets. File association verification covers `.md`, `.markdown`, and `.txt` content types plus the association logo and InfoTip. It also writes `artifacts/toolchain-report.json`, which records the MSBuild tools found, whether newer UWP `WindowsXaml` targets are available, and whether each configuration/platform was built or skipped.

The release folder is also packaged as `artifacts/TyporaMarkdownStudio-0.1.0.0-uwp-release.zip`; its SHA256 is recorded in `artifacts/distribution-manifest.json`.

## Product Surface

The app currently provides:

- Local Markdown editing with live rendered write mode and source mode.
- First-run welcome document that demonstrates core Markdown features without exposing internal draft placeholders.
- Compact icon toolbars with tooltip titles and accessible labels.
- Application-level file/view shortcuts that work from editor and non-editor controls, including save, Save As, and theme switching.
- Native UWP open, recent-file reopen/remove/clear, guarded current-file save, save-as, reveal-current-file folder launch, current-file path copy, native Markdown/plain-text clipboard copy, native rich HTML clipboard copy, safe rich HTML paste conversion, Windows share UI with Markdown file attachment, Windows share-target receive, external link launcher, native window-title sync, native title-bar theme sync, self-contained styled HTML export, rendered plain-text export, Print/PDF requests, JSON workspace backup import/export, and local workspace reset cleanup through the WebView bridge.
- Markdown TOC generation, insertion, and clipboard copy from the current outline, including unique URL-encoded anchors for repeated and Unicode/CJK headings.
- Windows file activation for `.md`, `.markdown`, and `.txt`, plus share-target activation for shared `.md`, `.markdown`, and `.txt` files, image files, merged multi-file shares, Text, HTML-to-Markdown, WebLink-to-Markdown, and Bitmap images.
- Autosave with invalid-data recovery diagnostics, UWP suspension-time flush, dirty-state prompts, dropped multi-file merge drafts, command palette, settings, about panel, outline, block navigator, metadata, references, and status bar with cursor and selection statistics.
- CJK-aware word and reading-time statistics for multilingual Markdown drafts.
- Source-formatting shortcuts for inline Markdown, strikethrough/highlight, paragraph conversion, H1-H6 headings, comment toggling, lists, tasks, quotes, and block move/duplicate/delete operations, plus standard find/replace navigation, `Ctrl+G` go-to-line jumps, case-sensitive, whole-word, and regex matching, and keyboard search/replace shortcuts for search-heavy editing.
- Markdown feature coverage aligned with the current custom editor core.

## Known Limits

- `ARM64` remains a product target. It is now audited by validation and by `tools/check-uwp-arm64-toolchain.ps1`, but on this machine it is not generated because MSBuild 18 is present without matching UWP `WindowsXaml` targets; a newer UWP workload/toolchain with those targets is required for real ARM64 packages, and the Visual Studio installer command must be launched from an elevated PowerShell prompt.
- Packages are signed with a local test certificate, so sideloading requires trusting the matching certificate or replacing the signing certificate for distribution.
- The editor is still a static custom editor implementation rather than a hardened Milkdown/ProseMirror production core.
- The workspace has a local Git repository for the handoff baseline, but no remote repository is configured in this workspace.

## Release Gate

For a handoff build, the minimum acceptable gate is:

- `node tests\run-validation.mjs` passes.
- `powershell -NoProfile -ExecutionPolicy Bypass -File tools\check-uwp-arm64-toolchain.ps1` records whether the current machine can build ARM64; add `-FailOnMissing` for a strict ARM64 gate.
- `artifacts/uwp-release` contains x86, x64, and ARM bundles, dependencies, `Install.ps1`, `Uninstall.ps1`, `INSTALL.md`, `VERIFY.md`, `RELEASE.md`, and `manifest.json`.
- `artifacts/TyporaMarkdownStudio-0.1.0.0-uwp-release.zip` exists, verifies by read-back, and is listed in `artifacts/distribution-manifest.json`.
- Generated `.appxbundle` files pass package-content verification for UWP manifest metadata, branded asset dimensions, file associations, executable, and packaged web assets.
- `artifacts/toolchain-report.json` records all built and skipped UWP platform targets.
- The target machine can verify package hashes with `Install.ps1 -VerifyOnly -Platform x64`, including on PowerShell hosts without `Get-FileHash`, then trust the package certificate and install through `Install.ps1 -Platform x64` or another explicit platform.
- ARM64 is either built with a newer toolchain or called out as unsupported in that build.
- `git status --short` is clean after the handoff baseline commit.
