# Code editing and shared-core review

This batch adds fenced-code editing and repairs adjacent paragraph, heading and table boundaries in shared core **1.4.0**. Both product adapters use the same core while retaining their existing parser, UI, settings and history. The [implementation plan](editor-core-plan.md) continues beyond this batch.

## Reference and method

The static reference is Typedown commit **`a1baeae39041b63a4950e5504e80fda650761d71`**, under `Dev/Typedown.Editor/src/components/Muya/lib`. The local reference checkout is ignored and is not shipped. The comparison examines data flow, event routing, selection, rendering, serialization and lifecycle. It is a source review, not an observation of an installed Typedown application or a claim of full behavioral parity.

Our starting revisions were `9360dc6` in the Typora line and `ccc68ed` in the Obsidian line. Relevant implementation is in [the shared core](../shared/editor-core/editor-core.js), each product's [adapter](../app.js) and [styles](../styles.css). Earlier findings remain in the [initial implementation report](editor-core-implementation.md), [syntax/source report](editor-core-acceptance.md) and [structural report](editor-structure-acceptance.md).

| Area | Typedown source findings | Our implementation and decision |
| --- | --- | --- |
| Document and rendering | [ContentState][td-state] stores a keyed block tree and an explicit cursor. `partialRender` selects a block range, collects labels across the document and restores the cursor after rendering. It is not a guarantee of constant total work. | Markdown remains authoritative in the adapters. `EditorCore.create` coordinates transactions, composition and selection. Keep both existing parsers and source-preservation behavior; use local row reconciliation and dirty source blocks where identities remain valid. |
| Code representation | [Code block control][td-code] creates separate `languageInput` and `codeContent` nodes. The code body is text, so decorative markup is not the editing model. | `EditorCore.code.text/context` reads literal code and excludes gutters. Structural keys and paste operate on text offsets, then reconcile editable rows. The old adapter path flattened the whole `pre`, discarded rows and left highlighting/selection inconsistent. |
| Fence syntax and export | `CODE_UPDATE_REP` in [code control][td-code] recognizes backticks. [ExportMarkdown.normalizeCodeBlock][td-export] emits fixed triple backticks for fenced blocks. These paths do not establish support for preserving tilde or longer fences. | Retain the parsed delimiter, metadata and source spelling for unchanged blocks. The serializer lengthens a fence when pasted content would close it. Remove opening-fence indentation from the body. Preserve `+` and `#` in identifiers such as C++ and C#. |
| Enter and indentation | [Enter control][td-enter] inserts into `codeContent`, checks paired delimiters and updates the cursor. Its indent helper examines the beginning of the supplied block text. [Tab control][td-tab] returns from the non-table Shift+Tab branch after attempting list outdent. | Compute indentation from the current line. Enter retains it; paired delimiters create an inner indented line; Shift+Enter inserts a literal newline. Tab advances to a configured stop. Multiline Tab/Shift+Tab supports either selection direction and excludes an end line selected only at column zero. |
| Deletion and structure | [Backspace][td-backspace] and [Delete][td-delete] use cursor/block context for structure boundaries and leave ordinary text changes to input handling. They contain special protections for table cells. | Handle code row joins, selected replacement, indentation Backspace, empty-code removal and block exits explicitly. Protect table-cell deletion boundaries. Paragraph/heading ranges receive explicit split/join destinations instead of relying on browser-created block markup. |
| Clipboard and tools | [Paste control][td-paste] inserts clipboard text directly into `codeContent` before HTML-to-block conversion; language input has a separate path. [Code control][td-code] copies the stored code text. | Route code paste before rich HTML, image and URL handling. Normalize clipboard CRLF without interpreting Markdown/HTML. Code copy uses the existing native/browser/fallback clipboard helper. Language changes and code-to-paragraph conversion now use transactions, retain caret/history and preserve metadata or line breaks. |
| Selection and history | [Selection utilities][td-selection] handle DOM ranges, empty blocks and boundaries around links. [ContentState][td-state] stores current/previous cursor data, and controllers return explicit destinations. | Keep stable leaf identity, anchor/focus direction, UTF-16 offsets and boundary ownership. Empty insertion paragraphs may be absent from Markdown, so exact-history restoration also records their surrounding gap. Collapsed capture reuses one endpoint. This extends the existing adapter history instead of adding a competing stack. |
| Highlighting | [Leaf rendering][td-highlight] highlights the complete code body with Prism and converts the result into virtual nodes. Multiline lexical context remains available. | Both adapters call one shared whole-block highlighter. Validate that highlighted text equals the input, split balanced spans into rows, retain true empty line boxes and update only changed fragments. Cache by live `pre`, source and language. Restore selection only while the editor owns focus, so a language field is not blurred by a delayed render. |
| Composition and deferred work | [Keyboard handling][td-keyboard] suppresses normal handling while composing and invokes input handling at composition end. [Input control][td-input] reads updated text and decides between partial/full rendering. | Retain the shared active/pending composition state and 229 guard. Code is neither normalized nor highlighted during pending composition; confirmation commits once and cancellation preserves exact source. The Obsidian highlighter loader now settles a shared promise instead of polling indefinitely. Browser lifecycle checks do not establish real Windows IME behavior. |
| Serialization and performance | [ExportMarkdown][td-export] traverses the block model and normalizes structures. Typedown's model/export path is different from preserving an untouched source slice. | `createProjection` watches DOM mutations, detects checkbox property changes and serializes affected blocks only. It ignores selection/highlighter metadata, returns original source on no-op, applies replacements in one join, and disposes old observers. Generated footnote sections are guarded separately; changed auxiliary content or structural mismatch requests the adapter's broader serialization path. |

## Fixed behavior

The user's nested example is preserved as one Rust code block; the shorter inner delimiter is literal text:

`````markdown
````rust
 ``` dai'ma'kuai代码块
````
`````

The [40 code fixtures](../tests/editor-code-cases.json) include this example, different fence lengths/characters, unknown languages, indented code/openers, code in quotes, blank lines, significant spaces, mixed tabs/spaces, C++/C#, emoji/combining text, selection in both directions, literal rich/URL paste and a colliding pasted fence. They also cover:

- Enter, Shift+Enter, Tab, Shift+Tab, Backspace, Delete and selected replacement inside code.
- ArrowUp/Down at outer code boundaries; Ctrl+Enter below and Ctrl+Shift+Enter above code; Backspace in an empty fence.
- Multiline comment highlighting, language changes without losing info-string metadata, code copy without the Clipboard API, and conversion to a paragraph without joining all lines with spaces.
- Composition confirmation/cancellation, unchanged row identity, exact Markdown, the next real insertion, undo/redo and write/read/write transitions.
- Code edits in documents with referenced, unused and interleaved footnote definitions, without changing surrounding source spelling or definition order.

Navigation and copy also update the current history selection without adding a content entry. The fallback replay found five cases where the next insertion's undo relied on `beforeinput` to remember the destination: the four code exits and clipboard fallback. Both adapters now remember the operation's final caret explicitly, including empty paragraphs whose Markdown is unchanged.

The [structural fixtures](../tests/editor-structure-cases.json) grow from 20 to **34** cases: cross-paragraph Enter/soft-break/Backspace/Delete, reverse ranges, paragraph and heading boundaries, table Shift+Enter, same-column row navigation/extension and deletion guards. A trailing `<br>` needs a separate empty line box so the next character enters the new line. Empty insertion paragraphs are retained during exact-history restoration without adding placeholder characters to Markdown.

The Typora adapter no longer classifies a code block inside a quote as inline source markup. Previously, entering that code could expose serialized gutter digits and collapse its body. Line-number rows now use flexbox, which is supported by the EdgeHTML host; gutters are non-editable and excluded from selection text. The Typora code-wrap preference applies to editable rows, and both adapters use a persisted code-indent setting.

The comprehensive sample exposed a second projection failure: the parser's footnote outline entries have no source intervals, and all definitions render in one generated section. Treating that section as an ordinary mapped block invalidated the whole document. The adapters now separate mapped blocks from generated sections. The core snapshots the latter's identity, serialized content and checkbox properties, and permits local body patches only while those sections remain unchanged. Editing, inserting, removing or replacing a generated section falls back to full serialization, so edits cannot disappear behind the optimization. Direct footnote-definition interval editing remains outside this batch.

Open [the sample document](samples/editor-cases.md) for a reusable collection of visible examples. Fixtures remain the exact oracle for invisible trailing spaces and selection offsets; the sample is not a separate claim that every historic Markdown behavior is implemented.

## Performance scope

`tests/run-editor-performance.mjs` creates 1,000 paragraphs / 208,888 source characters and uses a DOM-backed block serializer. Editing the final paragraph required **1,000 serializer calls** with baseline core `9360dc6` and **one call** after this change. Unchanged and selection-metadata-only patches require **zero calls**. Strict assertions check work counts and complete source; elapsed times are diagnostic only.

The source invalidation regression also verifies 27 behaviors: checkbox changes that do not emit attribute mutations, repeated toggles, successive edits with shifted intervals, presentation-only changes, replaced/removed blocks, stale/disposed projections, invalid replacement, editor disposal, operation without `MutationObserver`, and auxiliary-section identity/content/control guards.

This reduces DOM-to-Markdown work for stable blocks. Initial projection construction still validates every block; each patch scans block identities and known checkboxes. Selection identity scans, full parsing and adapter statistics/save work remain proportional to document size. Code text/lexing still processes the complete edited code block to keep multiline tokens correct. No constant-time editor, bounded typing latency, reference-app speed comparison or native-host speedup is claimed.

## Validation and evidence

The replay runners use real browser key events and real subsequent text insertion. Expected Markdown and selection are explicit fixture data, observed with an independent DOM model. Paste and composition lifecycle events are synthetic; clipboard fallback captures the text passed to the copy command rather than inspecting the operating-system clipboard. Layout observation used Chrome **156.0.8078.81**, a 1280 x 900 viewport and each product's default settings. It checked 43 code rows for aligned gutters and nonzero line boxes, multiline comments, the complete sample's exact no-op/mode round trip, and the Typora wrap setting. Saved screenshots were visually inspected.

| Check | Typora line | Obsidian line |
| --- | --- | --- |
| Code editing | 40 passed | 40 passed |
| Code editing without `beforeinput` | 40 passed | 40 passed |
| Structural editing | 34 passed | 34 passed |
| Source invalidation/lifecycle checks | 27 passed | 27 passed |
| DOM selection assertions | 50 passed | 50 passed |
| Syntax replay, normal / without `beforeinput` | 24 / 24 passed | 24 / 24 passed |
| Browser smoke assertions | 748 passed | 752 passed |
| Parser assertions | 425 passed | 372 passed |
| Commands: registered / visible / executed | 83 / 73 / 19; zero failures | 81 / 6 / 5; zero failures |
| Harness negative controls, core unit, input and async checks | Passed | Passed |
| Invalid code selectors | 4 rejected as expected | 4 rejected as expected |
| Complete sample and browser layout observation | Passed | Passed |
| Final broad validation | Exit 0 | Exit 0 |
| Release x64 .NET Native build, resources, Install.ps1 VerifyOnly and ZIP | Passed | Passed |

Only **Release x64** was selected for this batch. ARM64 preflight still reports missing UWP WindowsXaml targets; x86/ARM/Debug packages were not rebuilt. The Obsidian build retains the existing CS4014 warning at `MainPage.xaml.cs:1239`. Package verification does not install or launch the application.

The initial new-code baseline failed all 23 original cases; the matrix was then expanded to 40. The initial adjacent-structure baseline failed 11 of 14 added cases. Both new footnote/code cases failed before the auxiliary-section fix. These are captured defects, not counts of remaining failures. The broad run also exposed an outdated callout smoke expectation: an unedited `[!warning]` now stays lowercase because no-op synchronization preserves source. A focused reproduction verified both exact no-op preservation and explicit canonical serialization to `[!WARNING]`. Smoke now asserts both results instead of requiring normalization from every synchronization. Parser round-trip checks likewise request explicit serialization.

Final evidence is retained locally under `artifacts/`; generated browser profiles, the Typedown checkout and build output are excluded from the commits.

| Evidence | Content |
| --- | --- |
| `artifacts/editor-code-before.json` and `.log` (main) | Initial code failures |
| `artifacts/editor-code/replay.json` | Exact-source/selection observations for the final code run |
| `artifacts/editor-code-fallback.log` and `artifacts/editor-code/replay-fallback.json` | Code replay with `beforeinput` suppressed |
| `artifacts/editor-code-fallback-before.log` and `artifacts/editor-code/fallback-before.json` | Five pre-fix undo-selection failures with `beforeinput` suppressed |
| `artifacts/editor-code-syntax-fallback.log` and `artifacts/editor-syntax/replay-fallback.json` | Syntax replay with `beforeinput` suppressed |
| `artifacts/editor-structure-final.log` | Complete 34-case structural result |
| `artifacts/editor-code-validation-release-x64.log` | Broad regression and selected package output |
| `artifacts/editor-code-footnotes-before.json` and `.log` (main) | Two failing footnote/code reproducers before repair |
| `artifacts/editor-callout-sync.json` | Exact original versus canonical callout source |
| `artifacts/editor-code-selector-controls.json` | Four invalid code case selections rejected before browser startup |
| `artifacts/editor-code-layout/` | Browser version, sample/layout observations and PNGs |
| `artifacts/editor-performance/projection-baseline.json` (main) | Diagnostic baseline measurement |
| `artifacts/editor-performance/projection.json` | Current work counts, source equality and lifecycle checks |

Run the focused suites in each product:

```powershell
node tests/run-editor-code.mjs
node tests/run-editor-structure.mjs
node tests/run-editor-performance.mjs
pwsh -NoProfile -Command '$env:EDITOR_CODE_BEFOREINPUT = "0"; node tests/run-editor-code.mjs; exit $LASTEXITCODE'
pwsh -NoProfile -Command '$env:EDITOR_SYNTAX_BEFOREINPUT = "0"; node tests/run-editor-syntax.mjs; exit $LASTEXITCODE'
```

`EDITOR_CODE_CASE` accepts comma-separated fixture IDs and rejects empty, unknown or mixed valid/unknown selections before browser startup. Omit it to run the entire matrix. Set `EDITOR_PERF_BASELINE` only for a diagnostic comparison; baseline mode is not an acceptance pass.

The shared module SHA-256 is `810ea9a0e463edaadb2bfb9e6bae016dcb90100aa38ce5feaece8638d196c23a`. Product asset tokens are `assets-2344c4fcfcdd5f84d4eeca56` (Typora) and `assets-82b5552a3c46fe614eca67ea` (Obsidian).

| Verified distribution | SHA-256 |
| --- | --- |
| `artifacts/TyporaMarkdownStudio-0.1.0.0-uwp-release.zip` | `8A7F20CF5A4853091BB869AE2D41E98CD71E6DA4D6DCEC1886FE90DFF8288748` |
| `artifacts/ObsidianUwp-0.1.0.0-uwp-release.zip` | `97838DD2C0DEFFB41AB9732DA650ECC7CF3DEEF2B62083AB41BB9A1465D9BA1B` |

## Remaining scope

The original plan still includes cross-item and mixed-structure selections, additional list continuation/deletion, source mapping across arbitrary structural replacements and direct edits to rendered footnote definitions, inline source/display transitions, remaining legacy commands/paste paths, and independent editable views. The Obsidian legacy diagnostic's two math/thematic-break expectations remain unresolved; this batch does not close them.

Native EdgeHTML editing, real Windows candidate confirmation/cancellation, installed Release save/reopen and direct reference-application interaction are not established by these browser or packaging checks. Native CSS/input questions need focused on-device evidence. Follow the [current acceptance workflow](editor-acceptance-workflow.md) when that scope is exercised.

The listed behavior is implemented and accepted for the automated browser scope, with verified Release x64 distributions. The broader implementation plan and unverified native-input claims remain open.

[td-state]: https://github.com/byxiaozhi/Typedown/blob/a1baeae39041b63a4950e5504e80fda650761d71/Dev/Typedown.Editor/src/components/Muya/lib/contentState/index.js
[td-code]: https://github.com/byxiaozhi/Typedown/blob/a1baeae39041b63a4950e5504e80fda650761d71/Dev/Typedown.Editor/src/components/Muya/lib/contentState/codeBlockCtrl.js
[td-enter]: https://github.com/byxiaozhi/Typedown/blob/a1baeae39041b63a4950e5504e80fda650761d71/Dev/Typedown.Editor/src/components/Muya/lib/contentState/enterCtrl.js
[td-tab]: https://github.com/byxiaozhi/Typedown/blob/a1baeae39041b63a4950e5504e80fda650761d71/Dev/Typedown.Editor/src/components/Muya/lib/contentState/tabCtrl.js
[td-backspace]: https://github.com/byxiaozhi/Typedown/blob/a1baeae39041b63a4950e5504e80fda650761d71/Dev/Typedown.Editor/src/components/Muya/lib/contentState/backspaceCtrl.js
[td-delete]: https://github.com/byxiaozhi/Typedown/blob/a1baeae39041b63a4950e5504e80fda650761d71/Dev/Typedown.Editor/src/components/Muya/lib/contentState/deleteCtrl.js
[td-paste]: https://github.com/byxiaozhi/Typedown/blob/a1baeae39041b63a4950e5504e80fda650761d71/Dev/Typedown.Editor/src/components/Muya/lib/contentState/pasteCtrl.js
[td-selection]: https://github.com/byxiaozhi/Typedown/blob/a1baeae39041b63a4950e5504e80fda650761d71/Dev/Typedown.Editor/src/components/Muya/lib/selection/index.js
[td-highlight]: https://github.com/byxiaozhi/Typedown/blob/a1baeae39041b63a4950e5504e80fda650761d71/Dev/Typedown.Editor/src/components/Muya/lib/parser/render/renderBlock/renderLeafBlock.js
[td-keyboard]: https://github.com/byxiaozhi/Typedown/blob/a1baeae39041b63a4950e5504e80fda650761d71/Dev/Typedown.Editor/src/components/Muya/lib/eventHandler/keyboard.js
[td-input]: https://github.com/byxiaozhi/Typedown/blob/a1baeae39041b63a4950e5504e80fda650761d71/Dev/Typedown.Editor/src/components/Muya/lib/contentState/inputCtrl.js
[td-export]: https://github.com/byxiaozhi/Typedown/blob/a1baeae39041b63a4950e5504e80fda650761d71/Dev/Typedown.Editor/src/components/Muya/lib/utils/exportMarkdown.js
