# Shared editor core: structural editing acceptance

This batch continues the [implementation plan](editor-core-plan.md) under the [current acceptance workflow](editor-acceptance-workflow.md). It adds shared structural operations and fixes the Obsidian write/read projection. The complete plan remains open.

## Implemented behavior

- List Tab moves the selected item into a real nested list beneath its previous sibling. Shift+Tab promotes an item and retains its following siblings as children. Existing sublists, descendants, ordered markers and backward selections remain usable. First-item indentation and root-level outdent do not change content or document version.
- Table Tab and Shift+Tab navigate to the next or previous cell's start. The first-cell backward boundary stays in the editor. Tab from the last cell creates a body row containing TD cells, retaining column count and alignment. Navigation does not serialize or create a content transaction.
- Enter splits an ordinary paragraph at the selection; Shift+Enter inserts a soft line break, including replacement of a backward range. Backspace at a paragraph start and Delete at its end join adjacent paragraphs and place the caret at the join.
- Structural changes use the shared dispatch route. Each adapter synchronizes source and rendering, restores the explicit target or bookmark, then records history. Empty parent list items retain their own editing line box even when they contain a sublist; ordinary input and history restoration stay in that parent item.
- Selection mapping ignores presentation whitespace between block elements, so exact-document history restoration does not depend on pretty-printed HTML spacing.
- Table body edits preserve unchanged raw header and alignment lines. Canonical comparison is retained separately from preserved source, allowing a subsequent edit to rebase correctly.
- Obsidian's write projection preserves soft-line positions; its reading projection and HTML export keep soft-line joining semantics. Mode changes only flush pending input and preserve untouched source. The obsolete code-flattening path is removed, retaining editable empty code lines when entering write mode.
- Browser startup retries a temporarily missing, locked or partially written DevToolsActivePort file within its original deadline. Unexpected errors and timeouts still fail. Regression controls cover sharing violations, partial writes, expiry and unexpected I/O failure.

## Behavior reference

The fixed source reference is MarkText/Muya commit `410871187e331cb8c6d9ff03b0ca261755d4470d`, particularly [tabCtrl.js](https://github.com/marktext/marktext/blob/410871187e331cb8c6d9ff03b0ca261755d4470d/packages/muyajs/lib/contentState/tabCtrl.js). Its list movement, promotion of following siblings and table navigation provide the structural behavior reference. This is source comparison, not a run of the original application UI.

Installed Typora 1.14.9 was launched for direct comparison. Both window-state attempts failed with `window capture timed out: timed out waiting on channel`. No reference typing, caret or history observation was obtained. The reference interaction claim remains unverified.

## Tests and tested revision

The shared ES5 core is version **1.3.0** in both worktrees, with SHA-256:

```text
eaabe788d7773248e4f55e47b7a444d8e12a743e194ec96172579474157a44f7
```

Asset tokens are `assets-e646945d24ad306340ff22a4` for the Typora line and `assets-fcab0adc4f973650244c3be9` for the Obsidian line. The gates tested the final product sources and these tokens before the documentation and case-selector review.

The [20 explicit fixtures](../tests/editor-structure-cases.json) exercise real CDP keyboard events, complete Markdown, independently observed DOM selection, an actual X insertion, undo and redo. Expected text and offsets are fixture data, not values returned by the production mapper. Fixtures cover nesting, subtree movement, following siblings, ordered markers, backward ranges, empty-item exit, table boundaries/body creation/alignment and paragraph split/break/join. The [runner](../tests/run-editor-structure.mjs) is part of broad validation and rejects empty or unknown requested IDs.

Run from each worktree:

```powershell
pwsh -NoProfile -Command '$env:SKIP_UWP_BUILD = "0"; $env:UWP_CONFIGURATIONS = "Release"; $env:UWP_PLATFORMS = "x64"; node tests/run-validation.mjs; exit $LASTEXITCODE'
pwsh -NoProfile -Command '$env:EDITOR_SYNTAX_BEFOREINPUT = "0"; node tests/run-editor-syntax.mjs; exit $LASTEXITCODE'
```

| Final check | Typora line | Obsidian line |
| --- | --- | --- |
| Broad validation | Exit 0 | Exit 0 |
| Structural editing cases | 20 passed | 20 passed |
| Selection assertions | 50 passed | 50 passed |
| Browser smoke assertions | 746 passed | 750 passed |
| Parser assertions | 425 passed | 372 passed |
| Syntax cases | 24 passed | 24 passed |
| Syntax fallback without beforeinput | 24 passed | 24 passed |
| Harness, core, commands, input and async checks | Passed | Passed |
| Release x64 .NET Native build | Passed | Passed |
| Package resources, core/assets, Install.ps1 VerifyOnly and ZIP | Passed | Passed |

The selected build target was **Release x64 only**. This batch does not claim a fresh six-target build. ARM64 remains unavailable because the modern toolchain lacks UWP WindowsXaml targets. The Obsidian build emitted the existing CS4014 warning at `MainPage.xaml.cs:1239`.

| Distribution archive | SHA-256 |
| --- | --- |
| `artifacts/TyporaMarkdownStudio-0.1.0.0-uwp-release.zip` | `8ABAA8317E3139222A0ABDD2D386071961EA1CE635FCDA75A549C2D7F29D68B1` |
| `artifacts/ObsidianUwp-0.1.0.0-uwp-release.zip` | `4481985EDBCBCF2B0820BA90E573E1E1E394F0DFEBBBAFE3CF25691BF88B5391` |

## Evidence and limitations

Both worktrees retain `artifacts/editor-structure-validation.log`, `artifacts/editor-structure-fallback.log`, `artifacts/editor-structure/replay.json`, `artifacts/distribution-manifest.json` and `artifacts/toolchain-report.json`. These generated artifacts are local run evidence. Fixtures, runner changes and this report are committed.

Selector negative controls reject an empty value, comma-only input, an unknown ID and a trailing empty ID before browser startup. Both worktrees retain `artifacts/editor-structure-selector-controls.log` for these checks.

The main line retains the initial 13 failures among 14 structural cases in `artifacts/editor-structure-before.json` and `.log`; the expanded current matrix has 20 cases. `artifacts/editor-table-source-before.log` captures the raw-alignment failure; `artifacts/editor-nested-exit-current.log` records the corrected empty parent insertion; `artifacts/editor-cdp-sharing-before.log` captures the port-file sharing violation. The Obsidian line retains `artifacts/editor-structure-validation-before-mode.log`, `artifacts/editor-soft-break-parser-before.log`, `artifacts/editor-empty-code-mode.log` and `artifacts/editor-soft-break-parser-current.log`. Its earlier failed broad gate is preserved; the final gate includes all subsequent fixes.

Actual EdgeHTML input, Windows IME candidates and installed Release save/reopen were **not run**. Existing installed packages still point to older Debug AppX directories; building and verifying an archive does not update those registrations or establish native editing behavior. Browser composition checks establish lifecycle handling only. No performance improvement is claimed.

## Scoped decision and next work

The listed structural behaviors and Obsidian projection fixes are implemented and accepted for the automated browser scope, with verified Release x64 distribution contents. Original-app interaction and native-host behavior remain unverified.

Remaining implementation includes cross-block and cross-item ranges, paragraph start/end and trailing-break boundaries, list continuation/deletion/merge, table cell newline, source preservation across arbitrary structural replacements and footnote sections, inline source/display transitions, remaining command/paste entry points and independent editable split views. The Obsidian legacy diagnostic's two math/thematic-break trigger expectations remain unresolved; these results do not close them.
