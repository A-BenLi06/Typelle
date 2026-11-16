# Project Status

Current build setup and release gates are defined in [UWP build environment](uwp-build-environment.md) and [editor acceptance workflow](editor-acceptance-workflow.md). Every requested package target must now build; only explicitly partial development diagnostics may skip unavailable tools. Machine-specific results below retain their original evidence scope.

Date checked: 2026-07-03

## Current Shape

- The workspace is now a local Git repository with generated artifacts and reference clones excluded by `.gitignore`.
- The product is a static Markdown editor prototype loaded directly from `index.html`, `app.js`, and `styles.css`.
- The Windows host is a UWP project under `uwp/MarkdownStudio.Uwp.sln`.
- The UWP project links the root web assets into `www/` and loads `ms-appx-web:///www/index.html` through the classic XAML `WebView`.
- First launch opens a polished `Welcome` sample document; untouched legacy draft autosaves are migrated to that welcome sample.
- The editor can export and import JSON workspace backups containing the current document, settings, mode, theme, focus state, recent-file index, and autosave recovery diagnostics.
- Autosave startup reads include recovery diagnostics; unreadable or invalid local autosave data falls back to the welcome document and surfaces the recovery state in About and backups.
- UWP suspension takes an app lifecycle deferral and asks the WebView editor to flush pending autosave changes before Windows freezes the process.
- The command palette can reset the local workspace back to the welcome document, default settings, empty autosave storage, and no recent-file entries while clearing the UWP current-file binding and recent tokens when the bridge is available.
- Recent-file rows can be reopened, removed individually, or cleared as a group; the UWP host removes matching `MostRecentlyUsedList` tokens when the editor cleans up recent files.
- The command palette can copy the current Markdown source, a complete self-contained HTML document, or rendered plain text to the clipboard; the UWP host provides native Windows text clipboard support plus rich HTML clipboard payloads with rendered-text fallback.
- The command palette can copy the current native file path when the UWP host has a bound `StorageFile`.
- The command palette can share the current document through the Windows share UI with Markdown text, a standalone HTML payload, and a temporary `.md` file attachment when running in the UWP host.
- Focus mode keeps a stable shell grid: shell children own explicit grid rows, so hiding the format bar (focus mode) or the status bar (status-off setting) collapses that track instead of shifting the workspace into the wrong row; smoke tests assert the workspace keeps the flexible row in both normal and focus modes.
- EdgeHTML feature fallbacks: min()/max() CSS, var() inside max-width, flexbox gap, and the place-items shorthand all fail on the Windows 10 UWP WebView, so the stylesheet keeps plain-value baselines (line-width caps per skin, margin-based flex spacing, grid-gap duplicates, alignment longhands), gates the modern syntax behind `@supports (width: min(1px, 1%))`, and mirrors the user line-width/font-size settings as inline styles from `applyShellContentMetrics`/`applyInlineContentMetrics`; a resize handler pins the shell to the reported inner size because EdgeHTML can keep a stale layout viewport after host window changes.
- EdgeHTML layout safety: the Windows 10 UWP WebView collapses the whole document into zero-height boxes when a full preview `innerHTML` replacement runs while the preview is `contenteditable`, so all preview re-renders suspend editing around the markup swap (`setPreviewHtml`/`withPreviewEditingSuspended`) and restore it afterwards; visual in-place edits (append, `execCommand`, popover writes) keep the contenteditable path. The status bar falls back to adjacent-sibling margins because EdgeHTML ignores flexbox `gap`, and packaged asset URLs carry `?v=` tokens so the WebView resource cache cannot pin a stale editor after an update.
- Chrome polish layers thin styled scrollbars (`scrollbar-width` plus WebKit scrollbar rules) over the editor pane, side panels, and modals, an accent-tinted `::selection`, accent `caret-color` in the source and visual editors, `accent-color` task checkboxes, and 0.12s hover transitions on toolbar and panel buttons.
- Visual tables support `Tab`/`Shift+Tab` cell navigation with automatic row append from the last cell, the visual editor converts a pasted bare URL into a `[text](url)` link over the current selection (parity with source mode), `Ctrl+=`/`Ctrl+-` step the persisted editor font size with command palette equivalents, and `Ctrl+/` opens a keyboard shortcuts panel that renders grouped command shortcuts from the command registry inside a dedicated modal (`#shortcutsModal`).
- Typewriter scrolling is an optional persisted setting (`typewriter` in settings/backups, `data-typewriter` on the shell, Settings checkbox, command palette toggle, `Ctrl+Alt+T`) that recenters the caret line to roughly forty percent of the editor pane height on key and pointer selection changes in write mode, with a caret-block rect fallback for collapsed selection geometry.
- Visual-mode typing auto-converts completed inline marker pairs into live formatting (`**bold**`, `*italic*`, `` `code` ``, `~~strike~~`, `==mark==`, `$math$`), with a pending guard so a double-star opener does not convert as italic at its first closing star; Enter continues blockquotes (new quoted paragraph, caret split, and empty-paragraph exit), and blockquote serialization prefixes every line (including blank separators between paragraphs) so multi-paragraph quotes round-trip.
- The editor has two replicated UI skins selected in Settings or the command palette (`Switch UI style (Typora / Obsidian)`): the Typora skin mirrors the published Typora `github.css` values (white page, `#333` text, Open Sans, 1.6 line height, centered column capped at 860px, `#4183c4` links, `#eee` H1/H2 underlines, `#dfe2e5` quote/table rules, `#f3f4f4` inline code, `#f8f8f8` fences, `#fafafa` sidebar) and the Obsidian skin mirrors the published Obsidian default theme values (`#1e1e1e` editor / `#161616` chrome dark, `#ffffff` / `#f2f3f5` light, `#dadada` / `#222222` text, purple accent `#8b6cef`, workspace ribbon with sidebar/search/settings actions, tab-strip title bar, right-aligned status bar); `data-ui` drives the skin, the choice persists through autosave and workspace backups, and `.app-shell` now sets `color: var(--ink)` so dark-theme body text resolves the themed ink color.
- The UWP package registers as a Windows share target for shared `.md`, `.markdown`, and `.txt` files, common image files, plus Text, HTML, WebLink, and Bitmap payloads; incoming HTML share payloads are converted into editable Markdown, WebLink payloads open as Markdown links, image shares open as Markdown data images, and multiple shared files are merged into one sectioned unbound document.
- Browser/editor drag-and-drop keeps single Markdown/text files as a normal opened document, and merges multiple dropped Markdown/text/image files into one sectioned unbound draft so Save does not overwrite a previous native file.
- Link and image insertion paths normalize Markdown labels, destinations, and titles for pasted URLs, toolbar commands, rich HTML paste, pasted images, and dropped images.
- The command palette can export rendered plain text through browser download or a native UWP `.txt` save picker.
- The command palette can build a Markdown table of contents from the current outline, assign unique URL-encoded anchors for repeated and Unicode/CJK headings, insert it at the cursor, or copy it as Markdown links.
- The command palette can reveal the current native Markdown file's folder through the UWP host when the document was opened, activated, reopened from MRU, or saved through a native picker.
- External links in rendered preview/read surfaces open through the UWP host and Windows launcher instead of navigating the editor WebView away from the document.
- The browser document title and native UWP window title follow the current document name and add an `*` marker while file changes are unsaved. The native title sent to the UWP host is the document name plus the marker only, because the UWP caption appends the app display name itself and a browser-style product suffix would duplicate it.
- The native UWP title bar colors follow the editor light/dark theme through the WebView bridge.
- Print/PDF requests use a shared editor command and `Ctrl+P`; the browser path calls `window.print()` and the UWP path routes through the WebView bridge.
- Search supports standard `Ctrl+F`, `Ctrl+H`, `F3`, and `Shift+F3` shortcuts from editor and non-editor controls, reveals the search/replace panel on narrow layouts, supports case-sensitive, whole-word, and regex matching with capture-group replacements, plus Enter/Shift+Enter navigation in the search field and Enter/Ctrl+Enter replacement from the replace field.
- Status bar document and selected-text statistics count Latin words plus CJK readable characters, so Chinese/Japanese/Korean prose is not treated as a single word for reading-time estimates.
- File/view shortcuts such as command palette, settings, theme switching, focus, `Ctrl+S` save, `Ctrl+Shift+S` Markdown Save As, and Print/PDF route through an application-level shortcut handler so they still work outside the main editor surface.
- Source-formatting shortcuts cover inline Markdown wrappers, `Ctrl+Shift+X` strikethrough, `Ctrl+Shift+H` highlight, `Ctrl+0` paragraph conversion, `Ctrl+1` through `Ctrl+6` headings, comment toggling, bullets, ordered lists, tasks, quotes, and block move/duplicate/delete operations from the keyboard.
- Branded UWP tile, store-logo, lock-screen, and splash-screen assets live under `uwp/MarkdownStudio.Uwp/Assets` and can be regenerated with `tools/generate-uwp-assets.ps1`.
- `tools/check-uwp-arm64-toolchain.ps1` is an ARM64 preflight that reports whether a newer UWP MSBuild toolchain with WindowsXaml targets is available; add `-FailOnMissing` to use it as a gate.
- `src/` is currently empty; the active editor implementation lives in the root `app.js`.
- `.codex_references/` contains local MarkText and Milkdown reference clones and should stay out of product source history.

## Validation Run

These checks passed on this machine:

```powershell
node tests\run-validation.mjs
```

The validation runner checks JavaScript syntax, runs the ARM64 toolchain preflight, runs the browser smoke test, runs the Markdown parser regression matrix, rebuilds `Debug|x86`, `Debug|x64`, `Debug|ARM`, `Release|x86`, `Release|x64`, and `Release|ARM` with MSBuild 14 when the toolchain is installed, audits ARM64 toolchain availability, and archives the built bundles under `artifacts/uwp-debug` and `artifacts/uwp-release` with certificates, dependencies, `Install.ps1`, `Uninstall.ps1`, install/verification/release notes, and SHA256 manifests. It verifies generated artifact manifests against file sizes and hashes, runs `Install.ps1 -VerifyOnly` to exercise package verification without installing, opens each `.appxbundle` and inner `.appx` to verify the packaged UWP manifest, product description, branded asset dimensions, `ms-appx-web` rule, Markdown file associations with content types/icon/InfoTip, executable, first-run welcome sample, CJK-aware document statistics, standard find/replace shortcuts, responsive search-panel reveal, search option controls, keyboard search/replace workflow, Markdown TOC command support and Unicode heading anchor encoding, safe rich HTML paste conversion, plain-text export/copy support, self-contained HTML export support, clipboard copy support, native rich HTML clipboard support, external link launcher support, UWP suspension autosave flushing, native window-title sync, native title-bar theme sync, save shortcut support, print workflow support, native share Markdown file attachments, share-target HTML-to-Markdown conversion, share-target image-to-Markdown conversion, multi-file share-target merging, safe Markdown link/image formatting, dropped multi-file merge, workspace backup support including autosave diagnostics, workspace reset support, recent cleanup support, native current-file binding guards, reveal-current-file support, compact icon toolbar assets, and `www/` editor assets, then records built/skipped targets and the preflight command in `artifacts/toolchain-report.json`. It also builds and verifies `artifacts/TyporaMarkdownStudio-0.1.0.0-uwp-debug.zip`, `artifacts/TyporaMarkdownStudio-0.1.0.0-uwp-release.zip`, and `artifacts/distribution-manifest.json`; each distribution ZIP includes `toolchain-report.json` and `tools/check-uwp-arm64-toolchain.ps1`. The generated installer verifies selected package files against `manifest.json` before installing unless `-SkipHashCheck` is explicitly supplied; add `-VerifyOnly` to stop after verification. The smoke runner starts a temporary static server unless `SMOKE_URL` points at an existing server. Smoke coverage currently includes first-run welcome content, UWP suspension autosave flushing, browser/UWP window-title dirty markers, UWP title-bar theme sync, CJK-aware document statistics, standard find/replace shortcuts, responsive search-panel reveal, case-sensitive and whole-word search/replace options, keyboard search/replace, Markdown TOC generation/copy/insert with duplicate and Unicode heading anchors, plain-text export/copy, self-contained HTML export, Markdown/HTML clipboard copy, safe rich HTML paste conversion, native rich HTML clipboard copy, external link launcher requests, `Ctrl+S`/`Ctrl+Shift+S` save shortcuts, `Ctrl+P` print/PDF requests, application-level shortcuts, workspace backup import/export with autosave recovery diagnostics, local workspace reset, recent-file management, native current-file binding safety, reveal-current-file requests, undo/redo, toolbar accessibility, settings workflow behavior, about panel behavior, file workflow dirty-state handling, safe Markdown link/image formatting, dropped multi-file merge, recent-file MRU reopening, UWP bridge protocol, file activation injection, source/preview line mapping, references, footnotes, wiki links/embeds, inline math, keyboard-key markup, frontmatter, collapsible callouts, images, autolinks, Markdown shortcuts, visual list editing, visual table tools, search/replace, task toggles, fenced code line highlights, source sync, and horizontal overflow checks. Parser regression coverage currently includes complex Markdown rendering, Unicode heading anchors, and write-mode round trips for frontmatter, ATX headings with optional closing markers, Setext headings, thematic breaks, indented code blocks, fenced code info strings with line highlights, Markdown comments, protected raw HTML blocks, safe inline HTML tags, HTML entity references, variable-backtick inline code spans, paragraph hard breaks, blockquote nested blocks including quoted Setext headings, indented code, fenced code, diagrams, and display math, inline formatting, inline marker variants, intraword underscore safety, escaped inline punctuation, autolinks, autolink trailing punctuation, angle autolinks, www autolinks, bare email autolinks, parenthesized inline URLs, nested inline resource labels, angle-bracket inline destinations, full/collapsed/shortcut reference links and images, angle-bracket, multiline-title, nested-bracket, and escaped-bracket reference definitions, inline link/image title variants, callouts with aliases, collapsible markers, and structured bodies, semantic nested lists with continuation blocks, mixed list markers, aligned tables, escaped table pipes, code-span table pipes, wiki links/embeds, structured footnotes with repeated-reference backlinks, data images, diagrams, display math, fenced-definition safety, and unsafe URL neutralization.

Parser regression and package-content checks now also cover inline-formatted direct/reference link labels and direct inline link title round trips.

Smoke, parser regression, and package-content checks now also cover unique URL-encoded anchors for repeated and Unicode/CJK Markdown headings in rendered output and generated TOC links.

Smoke, parser regression, and package-content checks now also cover Obsidian-style wiki embeds, including `![[target|alias]]` render metadata, image embed previews, visual edit round trips, and Markdown serialization.

Smoke, parser regression, and package-content checks now also cover fenced code line highlights from info strings such as `{1,3-4}`, including rendered highlighted rows, export styling, source tilde/backtick fence metadata, and Markdown serialization.

Smoke, parser regression, and package-content checks now also cover Markdown table cell line breaks, including source `<br>` rendering, visual table-cell break synchronization, escaped pipes, code-span pipes, and alignment marker serialization.

Parser regression and package-content checks now also cover the safe inline HTML allowlist, including raw `<ins>`, `<u>`, `<s>`, `<del>`, and `<mark>` round trips plus visual-sync hardening that refuses forged unsafe inline HTML metadata.

Smoke and package-content checks now also cover regex search and replace, including rendered search highlights, invalid-regex status feedback, and capture-group replacement text.

Smoke and package-content checks now also cover the UI style skins: the default `data-ui="typora"` attribute, segmented-button switching to `data-ui="obsidian"`, ribbon panel/search/settings actions, and workspace backup round trips that carry the `uiStyle` value.

Smoke and package-content checks now also cover the writing productivity layer: visual table `Tab`/`Shift+Tab` navigation with row append and source sync, visual paste-URL-as-link over a selection, `Ctrl+=`/`Ctrl+-` font size steps, and the keyboard shortcuts panel open/close with grouped command rows.

Smoke and package-content checks now also cover typewriter scrolling: the default-off shell attribute, settings toggle, workspace-backup persistence, and pane scrolling that pulls a far-down caret toward the upper third.

Smoke and package-content checks now also cover visual inline markdown auto-converts (bold, italic, inline code, strikethrough, highlight, inline math, pending-pair guards, non-collapsed selections, and source sync) plus visual blockquote continuation (caret splits, empty-paragraph exit, and multi-paragraph `>` serialization).

Smoke, parser regression, and package-content checks now also cover Obsidian-style callout aliases and collapsible `+`/`-` markers, including rendered fold state, visual editing, exported HTML toggles, and Markdown serialization.

Parser regression and package-content checks now also cover structured callout bodies with nested task lists, tables, and nested callouts while preserving Markdown serialization.

Parser regression and package-content checks now also cover structured footnote definitions with task lists and tables while preserving raw Markdown serialization when the rendered body is unchanged.

Parser regression, smoke, and package-content checks now also cover semantic nested list rendering and Markdown serialization, including mixed child list types, nested tasks, ordered task markers and start numbers, visual ordered-list continuation, list item continuation blocks with indented code, fenced code, and diagram fences, plus list source-line wrappers.

Parser regression and package-content checks now also cover repeated footnote references with unique reference anchors, indexed metadata, accessible per-reference backlinks, and Markdown round trips.

Parser regression and package-content checks now also cover multiline reference-link definition titles while preserving the original multi-line raw definition through visual synchronization.

Parser regression and package-content checks now also cover nested-bracket and escaped-bracket reference definition labels while preserving the original raw definitions through visual synchronization.

Validation now also checks that generated `Install.ps1` scripts can verify SHA256 hashes with a .NET fallback when `Get-FileHash` is unavailable.

Current editor validation also covers selected-text status statistics, `Ctrl+G` go-to-line navigation, source-formatting shortcuts including strikethrough, highlight, paragraph, H1-H6 heading, and `Ctrl+/` comment toggling, plus block move/duplicate/delete shortcuts, and asserts that the packaged editor includes the matching command and shortcut handlers.

It also verifies `Ctrl+Shift+T` theme switching from non-editor controls and checks that the packaged editor includes the matching command and shortcut.

It also verifies write-mode visual block toolbar transforms across the full H1-H6 heading range and checks that the packaged editor exposes the H6 block transform.

It also verifies native system share bridge requests and checks that the packaged UWP host exposes the Windows share UI with HTML share payload support.

It also verifies native share Markdown file attachments and checks that the UWP host writes a temporary `.md` file into the share payload.

It also verifies native rich HTML clipboard bridge requests, checks that pasted rich HTML wins over plain-text fallbacks and becomes Markdown with normalized embedded links/images, and checks that the packaged UWP host writes the Windows HTML clipboard format.

It also verifies native current-file path copy requests and checks that the packaged UWP host exposes the bound `StorageFile.Path`.

It also verifies external link launcher bridge requests and checks that the packaged UWP host uses `Launcher.LaunchUriAsync`.

It also verifies browser/UWP window-title sync for clean and dirty documents and checks that the packaged UWP host uses `ApplicationView.GetForCurrentView().Title`.

It also verifies UWP title-bar theme sync and checks that the packaged UWP host uses `ApplicationView.GetForCurrentView().TitleBar`.

It also verifies UWP suspension autosave flushing and checks that the UWP app takes a suspension deferral before invoking the editor save script.

It also verifies `.md`/`.markdown`/`.txt` plus image share-target file registration, StorageItems/Text/HTML/WebLink/Bitmap share-target registration, HTML-to-Markdown conversion for incoming HTML shares, WebLink-to-Markdown conversion for incoming link shares, image-to-Markdown conversion for file and Bitmap shares, multi-file share-target merging, and UWP share-target activation source handling.

The current handoff gate and known release limits are recorded in `docs/release-audit.md`.

## Immediate Cleanup

- Configure a remote repository or backup target if this local handoff baseline should be shared outside this machine.
- Keep generated UWP output and browser scratch profiles ignored.
- Decide whether old generated folders should be deleted locally after confirming no package artifacts need to be preserved.
- Keep `project.lock.json` until the VS2015 UWP restore path is intentionally replaced.

## Improvement Priorities

1. Product structure: move the static prototype toward a normal app structure when the toolchain decision is made, or keep the current static shape but split `app.js` into focused modules.
2. Editor core: decide whether the production path is still Milkdown/Crepe, or whether this custom renderer/editor should be hardened.
3. Test depth: keep extending `tests/parser-regression.html` with focused parser edge cases as the editor core expands.
4. UWP packaging: keep VS2015 `x86`, `x64`, and `ARM` package validation green, keep the artifact self-checks passing, then install/use a newer UWP toolchain with `WindowsXaml` targets for real ARM64 package generation.
5. UX polish: continue tightening responsive behavior and icon affordances while preserving the current UWP WebView compatibility constraints.
