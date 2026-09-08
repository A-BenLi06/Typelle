# Typora Markdown Studio

Typora-style Markdown editor prototype built after cloning the MarkText and Milkdown repositories into `.codex_references/`. The product target is a Windows 10 UWP app with `x86`, `x64`, `ARM` (ARM32), and `ARM64` package support.

## Run

Open `index.html` directly, or serve the directory:

```powershell
python -m http.server 4173 --bind 127.0.0.1
```

Then visit `http://127.0.0.1:4173/`.

## Current Capabilities

- Write, split, and read modes.
- First-run `Welcome` document with polished sample content covering local editing, checklists, tables, code, diagrams, math, and footnotes; untouched legacy draft autosaves migrate to the welcome sample.
- Editable rendered document in write mode, including click-to-toggle task list checkboxes that sync back to Markdown.
- EdgeHTML-safe preview re-rendering: full preview markup swaps temporarily suspend `contenteditable` because the Windows 10 UWP WebView (EdgeHTML) collapses the document layout to zero-height boxes when a large `innerHTML` replacement happens on a contenteditable element; small in-place visual edits stay on the contenteditable path, and the status bar uses margin-based spacing so its labels never run together in hosts without flexbox `gap`.
- Typora-style Markdown shortcuts in write mode for headings, lists, quotes, rules, tasks, and code blocks.
- Semantic nested list round-trip preserves source markers and ordered starts such as `*`, `+`, `-`, `3.`, and `5)`, including indented continuation blocks inside list items.
- Visual/source sync preserves raw frontmatter fences, full/collapsed/shortcut reference-link definitions including multiline titles, indexed repeated footnote references/backlinks, and multiline or structured footnote definitions.
- Compact icon Markdown toolbar, command palette, undo/redo history, source slash menu, visual slash block menu, and table picker, with tooltip titles and `aria-label` names on tool buttons.
- Application-level shortcuts for common file/view/search commands stay active from non-editor controls such as the title, search, and settings surfaces, including `Ctrl+S` save, `Ctrl+Shift+S` Markdown Save As, and `Ctrl+Shift+T` theme switching.
- Two replicated UI skins selected from Settings or the command palette: a Typora skin that follows the published Typora `github.css` reference (white page, `#333` text, Open Sans, 1.6 line height, centered 860px column, `#4183c4` links, `#eee` H1/H2 underlines, `#dfe2e5` quote/table rules, `#f3f4f4` inline code, `#f8f8f8` fenced blocks, `#fafafa` sidebar) and an Obsidian skin that follows the published Obsidian default theme reference (`#1e1e1e` editor / `#161616` chrome on dark, `#ffffff` / `#f2f3f5` on light, `#dadada` / `#222222` text, purple `hsl(254, 80%, 68%)` accent, workspace ribbon, tab-strip title bar, and right-aligned status bar); the choice persists in autosave and workspace backups, and the workspace ribbon buttons toggle side panels, focus search, and open settings in the Obsidian skin.
- Write-mode compact visual inline toolbar for formatting the current rendered selection.
- Table keyboard navigation in the visual editor: `Tab` moves to the next cell (appending a fresh row from the last cell), `Shift+Tab` moves back, and edits sync straight into the Markdown source.
- Pasting a bare URL in the visual editor wraps the current selection as a `[text](url)` link (or inserts the link at the caret), matching the source-mode behavior.
- `Ctrl+=` / `Ctrl+-` grow and shrink the editor font size (also available as command palette actions), and `Ctrl+/` opens a grouped keyboard shortcuts reference panel built from the command registry.
- Production chrome polish: thin styled scrollbars on the editor, panels, and modals, an accent-tinted text selection, accent caret color, accent task checkboxes, and subtle hover transitions on toolbars and panels.
- Focus mode (command palette `Focus mode`, `Ctrl+Shift+F`, or the format bar focus button) hides the format bar and side panels for a distraction-free editor; the shell grid keeps explicit row placements so hiding a row never shifts the other rows, and the focus layout is covered by smoke assertions.
- Optional typewriter scrolling (Settings checkbox, command palette `Toggle typewriter scrolling`, `Ctrl+Alt+T`) keeps the caret line near the upper third of the editor while writing; the choice persists in autosave and workspace backups.
- Typora-style inline markdown auto-converts while typing in the visual editor: completing `**bold**`, `*italic*`, `` `code` ``, `~~strikethrough~~`, `==highlight==`, and `$math$` marker pairs converts them to live formatting at the final keystroke (double-star openers wait for the closing pair before converting).
- Enter inside a visual blockquote continues the quote with a new paragraph, splits quoted text at the caret, and exits the quote from an empty trailing paragraph; multi-paragraph blockquotes serialize every line with `>` prefixes.
- Write-mode trailing paragraph and empty-document placeholder for a stable cursor landing point.
- Write-mode list editing with Enter for same-level items, automatic ordered-list marker continuation, empty-item Enter to exit lists, and Tab/Shift+Tab for list indentation.
- Write-mode visual frontmatter popover for editing raw YAML/TOML metadata and switching frontmatter fence style.
- Write-mode visual link popover for editing link text/URL, opening links, and unlinking.
- Bare URL, bare email, `www.`, `mailto:`, and angle-bracket URL/email autolinks render as clickable links, keep sentence punctuation outside the link target, and visual sync preserves the original autolink Markdown unless the label is edited.
- Write-mode visual wiki-link popover for editing `[[target]]`, `[[target|alias]]`, and Obsidian-style `![[target|alias]]` embeds while preserving wiki Markdown through visual sync.
- Write-mode visual keyboard-key popover for editing `<kbd>Key</kbd>` inline HTML while preserving keyboard shortcut markup through visual sync.
- Write-mode visual footnote popover for editing footnote labels and definitions from rendered `[^id]` references.
- Write-mode visual reference-link popover for editing `[text][id]` labels, ids, URLs, and titles while keeping full, collapsed, and shortcut reference definitions in sync.
- Write-mode visual callout popover for editing callout kind, title, fold state, and body while keeping `> [!TYPE]+ Title` / `> [!TYPE]- Title` Markdown in sync.
- Write-mode visual image popover for editing image alt/source/title and removing images.
- Write-mode compact visual block toolbar for converting paragraphs through H1-H6 headings, quotes, lists, code blocks, and callouts, plus inserting, moving, duplicating, and deleting rendered blocks.
- Write-mode compact visual table toolbar for inserting/deleting rows and columns, setting column alignment, and preserving GFM table alignment markers plus cell `<br>` line breaks while keeping Markdown tables in sync.
- Write-mode compact visual code toolbar for changing fenced-code language, copying code, and converting code to text.
- Write-mode visual math popover for editing LaTeX-style inline `$...$` and display `$$` formulas while keeping math Markdown in sync.
- Write-mode visual diagram popover for editing diagram fenced-code language/source while keeping fenced Markdown in sync.
- Live rendering for ATX headings with optional closing markers, Setext headings, thematic breaks, paragraphs with hard breaks, tables with escaped pipes, code-span pipes, alignment markers, and cell `<br>` line breaks, semantic nested lists with continuation blocks, task lists, blockquotes with nested lists/tasks/tables/Setext headings/indented code/fenced code/diagrams/math, callouts with aliases, collapsible `+`/`-` markers, and structured list/task/table/nested-callout bodies, fenced code blocks with info strings, source tilde/backtick fence preservation, and `{1,3-4}` line highlights, indented code blocks with line numbers, variable-backtick inline code spans, emphasis/strong marker variants with intraword underscore guards, math, diagrams, frontmatter, Markdown comments, protected raw HTML blocks, allow-listed safe inline HTML tags with hardened visual serialization, HTML entity references, wiki links/embeds, structured footnotes with per-reference backlinks, reference links/images with multiline definition titles, inline-formatted link labels with title round trips, and escaped inline punctuation.
- Outline, block navigator, metadata panel, click-to-source reference panel, CJK-aware word/char/read-time/cursor and selected-text status.
- Preview blocks, appended footnote definitions, and reference inspector rows carry source-line metadata in split/read modes; clicking rendered or inspected content moves the source cursor to the matching Markdown line, and moving the source cursor highlights the matching preview block and navigator row.
- Command palette actions can generate a Markdown table of contents from the current outline, assign unique URL-encoded anchors for repeated and Unicode/CJK headings, insert it at the cursor, or copy it as Markdown links.
- Source editing shortcuts for inline Markdown and block structure, including `Ctrl+B`, `Ctrl+I`, `Ctrl+E`, `Ctrl+Shift+X`, `Ctrl+Shift+H`, `Ctrl+/`, `Ctrl+0`, `Ctrl+1` through `Ctrl+6`, `Ctrl+Shift+8`, `Ctrl+Shift+7`, `Ctrl+Shift+9`, `Ctrl+Shift+Q`, `Alt+Up`, `Alt+Down`, `Ctrl+Shift+D`, and `Ctrl+Shift+Backspace`.
- Search and replace with standard `Ctrl+F`, `Ctrl+H`, `F3`, and `Shift+F3` find/replace navigation, `Ctrl+G` go-to-line navigation, responsive search-panel reveal, case-sensitive, whole-word, and regex options with capture-group replacements, plus Enter-driven search/replace fields.
- New document, local autosave with recovery diagnostics, import, save, Markdown Save As/export, command-palette clipboard copy for Markdown/HTML/plain text, native UWP rich HTML clipboard copy, system share, self-contained styled HTML export, plain-text export, workspace backup import/export, local workspace reset, UWP suspend-time autosave flushing, native/browser window titles that show the current document and unsaved marker, UWP title bar colors that follow the editor theme, and `Ctrl+P` print/PDF through the browser or UWP print bridge.
- Unsaved file-change tracking with discard confirmation for new/open/drop/file-activation workflows; multiple dropped Markdown/text/image files merge into one sectioned unbound draft.
- Recent Markdown documents in the inspector, backed by UWP `MostRecentlyUsedList` tokens for reopening native files, with per-item remove and clear-all cleanup.
- Settings panel for editor font size, line width, spellcheck, side panels, and status bar visibility.
- About panel with app version, build date, runtime, package target, current file, autosave usage, autosave recovery status, and UWP bridge status.
- In the UWP host, Import/Save/Markdown export/self-contained HTML export/plain-text export/workspace backup import/export use native Windows file pickers through a WebView bridge, the command palette can reveal the current native file's folder in File Explorer and copy its native path, Markdown/plain-text clipboard copy uses the native Windows text clipboard bridge, HTML clipboard copy uses the native Windows HTML clipboard format with rendered-text fallback, system share uses the Windows share UI with Markdown text, HTML payloads, and a temporary `.md` file attachment, external preview links open through the Windows launcher, the native window title follows the current document and unsaved marker, the UWP title bar follows the editor light/dark theme, app suspension flushes pending editor autosave through a deferral before Windows can freeze the process, local workspace reset clears the current native file binding and UWP recent-file tokens, and Print/PDF requests are routed through the host bridge.
- The UWP package is also a Windows share target for shared `.md`, `.markdown`, and `.txt` files, common image files, plus Text, HTML, WebLink, and Bitmap payloads; incoming HTML is converted into editable Markdown, shared WebLinks become Markdown links, shared images become Markdown data images, and multiple shared files are merged into one unbound Markdown document so Save uses Save As instead of overwriting the previous native file.
- The UWP package registers Markdown file associations for `.md`, `.markdown`, and `.txt`; file activation loads the selected document through the WebView bridge and keeps Save pointed at that StorageFile.
- New documents and non-native local imports clear the UWP current-file binding, so Save opens a picker instead of overwriting the last native file.
- Paste URL over selection as a link, paste/drop images as data URLs, and paste rich HTML as Markdown even when the clipboard also includes a plain-text fallback, with pasted HTML link/image labels, destinations, and titles normalized so spaces and parentheses do not break Markdown syntax.
- Block duplicate, delete, and move up/down commands with keyboard shortcuts.

## Reference Direction

- MarkText/Muya: block tree, inline toolbar, quick insert, frontmatter, footnotes, references, code line numbers, search, and export.
- Milkdown/Crepe: plugin-shaped command surface, ProseMirror document model, block edit affordances, toolbar, link/table/image/math/code feature grouping, and optional AI streaming/diff.

## UWP Target

The Windows 10 UWP host lives in `uwp/MarkdownStudio.Uwp.sln`. It packages the root editor assets into `www/` and opens `ms-appx-web:///www/index.html` in a UWP `Windows.UI.Xaml.Controls.WebView`. The host includes a small XAML loading/error overlay so WebView navigation failures and editor-readiness failures are visible instead of presenting as a blank window.

The package includes branded UWP tile, store-logo, lock-screen, and splash-screen PNG assets under `uwp/MarkdownStudio.Uwp/Assets`. They can be regenerated with `tools\generate-uwp-assets.ps1`; validation verifies their packaged dimensions and guards against placeholder-sized assets.

Supported solution platforms are `x86`, `x64`, `ARM`, and `ARM64`; `ARM` is the UWP/MSBuild platform name for ARM32. The VS2015-compatible project targets Windows 10 SDK `10.0.10586.0` with minimum `10.0.10240.0`. Debug bundles are scoped to the selected platform through `$(Platform)` so local x86 WebView debugging does not get blocked by ARM64 bundle packaging on VS2015.

The UWP host listens for WebView `ScriptNotify` messages from the editor. Its startup readiness check performs a no-op `window.external.notify` to C# `ScriptNotify` and back into JavaScript before hiding the overlay. Import opens a native `FileOpenPicker`; Save writes back to the current Markdown file only when the editor has a live native file binding, otherwise it opens `FileSavePicker`; Markdown Save As exports through `FileSavePicker`; HTML exports a standalone styled document through `FileSavePicker`; plain text exports rendered document text through `FileSavePicker`; workspace backup import/export moves JSON backups through native pickers; system share opens the Windows share UI through `DataTransferManager` with Markdown text plus HTML data and a `.md` attachment; external preview links open outside the WebView through `Launcher.LaunchUriAsync`; Windows share-target activation accepts shared `.md`, `.markdown`, and `.txt` files, common image files, plus Text, HTML, WebLink, and Bitmap payloads into a new unbound Markdown document, converting WebLinks into editable Markdown links and combining multiple shared files into one sectioned Markdown draft; Print/PDF requests ask the host to invoke the WebView print path. Native open/save/file-activation responses include a UWP `MostRecentlyUsedList` token so the editor can reopen recent Markdown files through the bridge, the copy-current-file-path command copies the bound `StorageFile.Path`, and the reveal-current-file command opens the bound file's parent folder through the Windows launcher; removing or clearing recent rows also removes the corresponding UWP MRU token entries. The manifest also registers `.md`, `.markdown`, and `.txt` file activation with content types, a file association icon, and an Explorer InfoTip so Windows can launch the editor directly from supported Markdown/text files. If the editor rejects a file activation because the current document has unsaved changes, the host keeps the previous current-file binding instead of silently switching Save to the rejected file.

The static editor includes old UWP WebView compatibility polyfills and CSS fallbacks for EdgeHTML-era APIs. Windows 10 22H2 removing the old Edge browser shell does not remove the UWP XAML `WebView` control used by this host. Two EdgeHTML behaviors are handled explicitly: the native window title sent through the bridge is the document title plus unsaved marker only, because the UWP caption renders it as `<title> - <app display name>` and the browser-style product suffix would be duplicated; and the packaged asset URLs carry `?v=` cache-busting tokens so WebView resource caching cannot serve a stale editor after an update.

Visual Studio 2015 is usable for `x86`, `x64`, and `ARM` UWP validation when the VS2015 Tools for Universal Windows Apps components are installed. The project uses the VS2015 `project.json` UWP restore path with `Microsoft.NETCore.UniversalWindowsPlatform` 5.1.0. In this environment, `Debug|x86`, `Debug|x64`, and `Debug|ARM` rebuild and sign with MSBuild 14; VS2015 launches the x86 package into the actual UWP WebView. `ARM64` remains in the project target matrix and `project.json` runtime list for the product target, but MSBuild 14's C# compiler rejects `/platform:ARM64`; actual ARM64 compilation/package generation requires a newer UWP toolchain with ARM64 support.

Run this preflight to check whether the current machine can build ARM64 UWP packages:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File tools\check-uwp-arm64-toolchain.ps1
```

Add `-FailOnMissing` when using it as a CI or release gate. The distribution ZIPs also include this script under `tools/` alongside `toolchain-report.json`.

## Smoke Test

Run the full local validation suite:

```powershell
node tests\run-validation.mjs
```

This checks JavaScript syntax, runs the ARM64 toolchain preflight, runs the automated browser smoke test, runs the Markdown parser regression matrix, rebuilds `Debug|x86`, `Debug|x64`, `Debug|ARM`, `Release|x86`, `Release|x64`, and `Release|ARM` with MSBuild 14 when that toolchain is installed, and audits ARM64 toolchain availability. The platform `.appxbundle`, `.appxsym`, `.cer`, dependency packages, `Install.ps1`, `Uninstall.ps1`, `INSTALL.md`, `VERIFY.md`, `RELEASE.md`, and `manifest.json` outputs are archived under `artifacts/uwp-debug` and `artifacts/uwp-release`; `artifacts/toolchain-report.json` records built and skipped package targets plus the preflight command. The runner verifies each generated artifact manifest against file sizes and SHA256 hashes, runs `Install.ps1 -VerifyOnly` to exercise the no-install package verification path, then opens each `.appxbundle` and inner `.appx` to verify the packaged UWP manifest, product description, branded asset dimensions, `ms-appx-web` rule, Markdown file associations with content types/icon/InfoTip, `.md`/`.markdown`/`.txt` plus image file share-target registration, StorageItems/Text/HTML/WebLink/Bitmap share-target registration, share-target HTML-to-Markdown conversion, share-target WebLink-to-Markdown conversion, share-target image-to-Markdown conversion, multi-file share-target merging, app executable, the first-run welcome sample, CJK-aware document statistics, selection status statistics, standard find/replace shortcuts, responsive search-panel reveal, search option controls, keyboard search/replace workflow, Markdown TOC commands and Unicode heading anchor encoder, safe rich HTML paste conversion, plain-text export/copy support, self-contained HTML export support, native rich HTML clipboard support, native system share support with Markdown file attachments, external link launcher support, UWP suspension autosave flushing, native window-title sync, native title-bar theme sync, print workflow support, workspace backup support including autosave diagnostics, workspace reset support, recent cleanup support, native current-file binding guards, reveal-current-file support, and `www/index.html`, `www/app.js`, and `www/styles.css`. It also creates `artifacts/TyporaMarkdownStudio-0.1.0.0-uwp-debug.zip`, `artifacts/TyporaMarkdownStudio-0.1.0.0-uwp-release.zip`, and `artifacts/distribution-manifest.json`, then reads the ZIPs back to verify their contents; each ZIP includes `toolchain-report.json` and `tools/check-uwp-arm64-toolchain.ps1`. The generated `Install.ps1` verifies the selected bundle, certificate, and dependencies against `manifest.json` before installing unless `-SkipHashCheck` is explicitly supplied, and falls back to a .NET SHA256 verifier when `Get-FileHash` is unavailable; add `-VerifyOnly` to stop after verification without trusting a certificate or installing the app. To skip the UWP build, set `SKIP_UWP_BUILD=1`. To choose specific UWP platforms or configurations, set `UWP_PLATFORMS` or `UWP_CONFIGURATIONS`, for example `UWP_PLATFORMS=x86,x64` or `UWP_CONFIGURATIONS=Release`. To force an ARM64 attempt after installing a newer UWP workload, set `UWP_ARM64_MSBUILD` to that toolchain's `MSBuild.exe`.

Validation also checks that the packaged editor includes the `Ctrl+G` go-to-line command and shortcut.
It also checks the packaged source-formatting and block-operation shortcut handlers for inline Markdown, strikethrough, highlight, paragraph, heading, comment, list, task, quote, move, duplicate, and delete commands.

Run only the browser smoke test with:

```powershell
node tests\run-smoke-cdp.mjs
```

The runner starts a temporary local static server by default, opens the test in headless Chrome through CDP, and cleans up its temporary Chrome profile afterwards. To point it at an already-running server, set `SMOKE_URL`.

Run only the Markdown parser regression matrix with:

```powershell
node tests\run-parser-regression.mjs
```

For manual inspection with a local server running, open:

```text
http://127.0.0.1:4173/tests/smoke.html
```

The harness verifies the first-run welcome document, UWP suspension autosave flushing, browser/UWP window-title dirty markers, UWP title-bar theme sync, CJK-aware document statistics, standard find/replace shortcuts, responsive search-panel reveal, case-sensitive, whole-word, and regex search/replace options including invalid-regex status and capture-group replacements, keyboard search/replace, Markdown TOC generation/copy/insert with unique duplicate-heading and URL-encoded Unicode anchors, plain-text export/copy, self-contained HTML export, Markdown/HTML clipboard copy, safe rich HTML paste conversion, native file path copy, native system share, save shortcuts including `Ctrl+S` and `Ctrl+Shift+S`, print/PDF requests including `Ctrl+P`, application-level shortcuts including `Ctrl+Shift+T` theme switching, workspace backup import/export with autosave diagnostics, local workspace reset, recent-file management, native current-file binding safety, reveal-current-file requests, history undo/redo, settings workflow behavior, about panel behavior, file workflow dirty-state handling, new-document discard confirmation, safe Markdown link/image formatting, dropped multi-file merge, recent-file MRU reopening, the UWP native bridge protocol, UWP file-activation injection, preview-to-source line mapping including footnote definitions, reference inspector source jumps, list marker round-trip fidelity, frontmatter/reference/footnote definition round-trip fidelity, visual reference-link editing, visual autolink round-trip fidelity and explicit-link conversion, visual wiki-link/embed editing and round-trip fidelity, visual inline-math editing and round-trip fidelity, visual keyboard-key editing and round-trip fidelity, visual frontmatter editing, visual footnote editing, visual collapsible callout editing, visual inline formatting, trailing paragraph and placeholder behavior, visual list editing, visual display-math editing, visual diagram editing, visual image editing, visual code tools, fenced code line highlights, Markdown shortcuts, visual link editing, visual table tools including column alignment and cell line breaks, visual H1-H6 block type transforms, visual block tools, visual slash insertion, task checkbox syncing, Markdown source sync, search decoration cleanup/isolation, search/replace, and horizontal overflow.

It also verifies selected-text word/character status and the return to cursor line/column status when the selection clears.
It also verifies `Ctrl+G` go-to-line navigation from an application-level shortcut.
It also verifies source-formatting shortcuts for inline Markdown, strikethrough/highlight, paragraph/heading levels, comment toggling, lists, tasks, quotes, and block move/duplicate/delete operations.

The parser regression matrix verifies complex Markdown rendering and write-mode round trips for frontmatter, ATX headings with optional closing markers, Setext headings, thematic breaks, indented code blocks, fenced code info strings with source tilde/backtick fence preservation and line highlights, Markdown comments, protected raw HTML blocks, allow-listed safe inline HTML tags, forged inline HTML metadata hardening, HTML entity references, variable-backtick inline code spans, paragraph hard breaks, blockquote nested blocks including quoted Setext headings, indented code, fenced code, diagrams, and display math, inline formatting, inline marker variants, intraword underscore safety, escaped inline punctuation, autolinks, autolink trailing punctuation, angle autolinks, www autolinks, bare email autolinks, parenthesized inline URLs, nested and inline-formatted resource labels, angle-bracket inline destinations, full/collapsed/shortcut reference links and images, angle-bracket, multiline-title, nested-bracket, and escaped-bracket reference definitions, inline link/image title variants, callouts with aliases, collapsible markers, and structured bodies, semantic nested lists with continuation blocks, mixed list markers, aligned tables, escaped table pipes, code-span table pipes, table cell line breaks, wiki links/embeds, structured footnotes with repeated-reference backlinks, data images, diagrams, display math, fenced-definition safety, and unsafe URL neutralization.

## Current Validation

- `node --check app.js` passes.
- `node --check tests\run-smoke-cdp.mjs` passes.
- `node --check tests\run-parser-regression.mjs` passes.
- `node tests\run-smoke-cdp.mjs` passes for the WebView content layer in headless Chrome, including first-run welcome content, self-contained HTML export, Markdown/HTML clipboard copy, native file path copy, native system share, `Ctrl+S`/`Ctrl+Shift+S` save shortcuts, `Ctrl+P` print/PDF requests, application-level shortcuts including `Ctrl+Shift+T` theme switching, workspace backup import/export, local workspace reset, recent-file management, native current-file binding safety, reveal-current-file requests, toolbar accessibility, and compact-button layout checks.
- `node tests\run-parser-regression.mjs` passes for Markdown parser, sanitizer, and write-mode round-trip coverage.
- `node tests\run-validation.mjs` passes on this machine.
- `MSBuild 14` `Debug|x86`, `Debug|x64`, `Debug|ARM`, `Release|x86`, `Release|x64`, and `Release|ARM` rebuild signed UWP packages and include branded UWP assets plus `www/index.html`, `www/app.js`, and `www/styles.css`; validation verifies the generated artifact manifests, hashes, install guide, first-run welcome sample, CJK-aware document statistics, standard find/replace shortcuts, theme toggle shortcut, responsive search-panel reveal, search option controls, keyboard search/replace workflow, self-contained HTML export support, plain-text export/copy support, clipboard copy support, native file path copy support, native system share support, share-target registration, UWP suspension autosave flushing, native window-title sync, native title-bar theme sync, print workflow support, workspace backup support, workspace reset support, recent cleanup support, native current-file binding guards, reveal-current-file support, compact icon toolbar assets, package files, asset dimensions, and inner `.appx` contents.
- Package validation now checks the packaged `Ctrl+G` go-to-line command alongside the standard find/replace shortcuts.
- Selection status coverage now checks selected-text word and character counts in the status bar.
- Source-formatting shortcut coverage now checks inline Markdown wrappers plus source strikethrough, highlight, paragraph, heading, comment, list, task, quote, move, duplicate, and delete operations.
- `artifacts/uwp-debug` and `artifacts/uwp-release` contain the latest x86, x64, and ARM `.appxbundle`, `.appxsym`, `.cer`, dependency packages, hash-checking `Install.ps1` with `-VerifyOnly`, `Uninstall.ps1` with `-WhatIf`, install/verification/release notes, and SHA256 manifest outputs from validation. `artifacts/TyporaMarkdownStudio-0.1.0.0-uwp-release.zip` is the release distribution archive, and `artifacts/distribution-manifest.json` records ZIP hashes. `artifacts/toolchain-report.json` records the ARM64 toolchain audit.
- `docs/release-audit.md` records the current release gate, deliverable contents, installability status, and known limits.
- ARM64 is part of the validation audit. On this machine, newer MSBuild 18 is present but its UWP `WindowsXaml` targets are not installed, so ARM64 is reported as skipped in `artifacts/toolchain-report.json`; `tools\check-uwp-arm64-toolchain.ps1` reports the same readiness state and the suggested elevated UWP Build Tools install command.
- VS2015 launches the x86 package as `Typora Markdown Studio`; the actual UWP `WebView` passes the host DOM and native bridge readiness checks, then exposes the rendered document, toolbar, frontmatter, table, math, and footnotes through accessibility.
