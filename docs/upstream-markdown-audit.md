# Upstream Markdown sample audit

Audit date: 2026-11-11 (UTC+08:00). Both editors completed 917 upstream cases/documents. The audit found reproducible parser hangs and source corruption; it does **not** establish editor acceptance. This batch adds testing and evidence, with no product-code changes. The [current acceptance workflow](editor-acceptance-workflow.md) still applies to subsequent fixes.

Follow-up repairs and current verification are recorded in the [fix report](upstream-markdown-fixes.md). The findings below retain the original audit results.

## Environment and sources

| Product adapter | Repository | Tested revision | Asset identity |
| --- | --- | --- | --- |
| Typora style | `obsidian-uwp` | `a7799c7743107a7221649bff009c65dccc9a4dce` | `assets-5f92911e765634f62cc9b051` |
| Obsidian style | `obsidian-uwp-wt` | `ee124746e817029d48d9ab2cd5d86551adb85033` | `assets-40d241c1ad35692691e156a3` |

Windows 10, PowerShell 7, Node.js 24.16.0, headless Chrome 156.0.8078.81. Both use shared core 1.5.0, SHA-256 `b3de90edc8dea9511f4ef98792e2c4234082e44d59d878b7c82dffbc6d9b69a0`. Each browser uses a fresh profile and the product's default settings; upstream-specific parser options are not enabled in the product.

The [source manifest](../tests/upstream-markdown-sources.json) records the exact URLs, revisions, SHA-256 hashes and imported counts for 35 original files. The fetcher verifies hashes before using the ignored local cache.

| Source | Pinned version/revision | Scope | Imported cases/documents |
| --- | --- | --- | ---: |
| [CommonMark](https://spec.commonmark.org/0.31.2/spec.json) | 0.31.2 | Complete specification examples, including 29 fenced-code and 74 list-related examples | 652 |
| [Obsidian Sandbox](https://github.com/obsidianmd/obsidian-help/tree/24a31567c8a124aaaf95192fa49683bd35305dde/Sandbox/Formatting) | `24a31567c8a124aaaf95192fa49683bd35305dde` | All 21 Formatting Markdown documents | 21 |
| [cmark-gfm](https://github.com/github/cmark-gfm/blob/27d942c8b0a62d192f616e5bf3578f4b6a89e180/test/extensions.txt) | `27d942c8b0a62d192f616e5bf3578f4b6a89e180` | `test/extensions.txt` | 30 |
| [markdown-it](https://github.com/markdown-it/markdown-it/tree/a8c00d474ec9b304fad9b71c16d6fa8b4909279e/test/fixtures) | `a8c00d474ec9b304fad9b71c16d6fa8b4909279e` | Ten supplementary fixtures; duplicated CommonMark fixtures excluded | 212 |
| [Pandoc](https://github.com/jgm/pandoc/tree/a78ad45a7b4e71048cee3e7799450d9f5f03837b/test) | `a78ad45a7b4e71048cee3e7799450d9f5f03837b` | `markdown-reader-more.txt`, `tables.markdown` | 2 |

Only the Sandbox Formatting documents are downloaded, not a complete vault. After the application loads, corpus HTTP/HTTPS/file requests are blocked. Linked vault files, media retrieval and embeds with external dependencies are outside this audit.

## What was measured

The corpus runner loads source through the textarea input event and real mode buttons. It records exact source after loading, exact source after an unchanged write/read cycle, normalized rendered DOM versus upstream HTML where supplied, rendered stability after forced full serialization and reparse, and a second serialization for idempotence. Forced serialization uses the existing test hook: it is a diagnostic of the serializer, not evidence that every ordinary edit rewrites the full document.

The DOM comparator removes editor wrappers, code gutters and decoration, collapses insignificant HTML whitespace, normalizes default left cell alignment, empty titles/alt attributes, URL encoding and one presentation newline in code. It retains text, nesting, significant code spaces, link destinations, task state and non-default alignment. Nine positive/negative browser controls check those distinctions. It is a structural comparison, not a pixel or full-style comparison.

Golden HTML differences are **not bug counts or formal conformance scores**. Product soft-break defaults, raw HTML source cards, footnote markup, supported extensions and markdown-it's HTML/linkify/typographer profile contribute differences. Obsidian and Pandoc supply documents without golden HTML; their render/serialization stability alone cannot prove feature support. Separate Sandbox feature assertions address selected gaps.

Every timeout/error remains a failure. The corpus runner starts a fresh browser after 50 cases or a timed-out case, preserving per-case evidence. Interrupted initial attempts are not final results. Resume checks corpus/configuration fingerprints and the source/order of completed cases. Windows cleanup terminates only the process tree of the browser spawned by the harness; this prevents hung renderers from leaking into subsequent tests.

## Corpus results

Each adapter executed all 917 selected cases, with no fatal incomplete final run. The columns count successful checks; missing results from timed-out evaluations do not imply that source was already damaged on initial load. HTML columns show **matched / compared**.

| Adapter / suite | Cases | HTML | Exact load | Exact no-op | Stable render after serialization | Stable serialization | Errors |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Typora / CommonMark | 652 | 276 / 643 | 643 | 642 | 581 | 605 | 9 |
| Typora / Obsidian | 21 | N/A | 21 | 21 | 20 | 21 | 0 |
| Typora / GFM | 30 | 7 / 30 | 30 | 30 | 27 | 28 | 0 |
| Typora / markdown-it | 212 | 66 / 211 | 211 | 211 | 188 | 201 | 1 |
| Typora / Pandoc | 2 | N/A | 1 | 1 | 1 | 1 | 1 |
| Obsidian / CommonMark | 652 | 309 / 643 | 643 | 643 | 585 | 609 | 9 |
| Obsidian / Obsidian Sandbox | 21 | N/A | 21 | 21 | 20 | 21 | 0 |
| Obsidian / GFM | 30 | 8 / 30 | 30 | 30 | 27 | 28 | 0 |
| Obsidian / markdown-it | 212 | 76 / 211 | 211 | 211 | 189 | 203 | 1 |
| Obsidian / Pandoc | 2 | N/A | 1 | 1 | 1 | 1 | 1 |

At least one difference/error occurred in 564/917 Typora-adapter cases and 524/917 Obsidian-adapter cases. These totals combine the distinct checks above and must not be presented as distinct defects. Both corpus commands exited nonzero.

## Confirmed defects and compatibility gaps

### Parser progress failure

Both adapters time out on these 11 full-audit inputs: CommonMark 138, 145, 193, 195, 198, 199, 200, 347 and 546; `markdownit/commonmark_extras/35`; and `pandoc/markdown-reader-more.txt`. Five original failures were also checked in isolation. The full Pandoc reader document therefore did not complete all checks; only its hard-break excerpt was used for interactive editing.

Two tiny reproductions hang during initial load in both adapters:

````markdown
``` ```
````

```markdown
[x]:
```

These are ordinary text/code-span fallbacks under CommonMark, not reasons for an editor to become unresponsive. In the main adapter, `isBlockStarter` recognizes fence/reference prefixes more broadly than the branches that consume those blocks. For example, `parseMarkdownFenceStart` rejects a backtick in the info string, but the starter predicate still rejects that line from a paragraph. Paragraph accumulation can then collect zero lines without advancing `i`, leaving the outer loop stuck. The fix should align recognition and fallback behavior, preserving source; an arbitrary increment would hide the cause and drop content.

The minimized runner records the failing load stage. The original full-audit evaluation also includes forced reparse, so not every original timeout is attributed to initial loading. A parser-progress fix and recheck of all 11 cases is the highest-priority implementation follow-up.

### Link source corruption without editing

CommonMark 506 loads exactly in the Typora adapter but changes after the no-op write/read check. An independent one-case rerun confirms that the escaped quote/entity title leaks the internal placeholder `�0�` into source and loses the terminal LF. Original source:

```markdown
[link](/url "title \"&quot;")
```

The Obsidian adapter preserves the original source in the no-op check, but its rendered title also differs from the upstream HTML. Fix token restoration and attribute escaping before classifying remaining link-profile differences.

### Significant code whitespace and empty link targets

Both adapters initially render `    value ` (four leading spaces and one trailing space) as expected, and the no-op source stays exact. Forced serialization changes it to `    value`, losing a significant code-space on reparse. This also affects the official `Code block.md`, the only Sandbox document with changed render after forced serialization in both adapters.

The minimized empty-link case also changes `[link]()` to a `#` destination. In the full Sandbox task document, toggling an unrelated checkbox changes `[links]()` to `[links](#)`. This is source/target corruption, not insignificant HTML formatting.

### Interactive replay

Final interactive results are recorded below after fixture isolation. Expectations and complete source replacements live in [upstream-editor-cases.json](../tests/upstream-editor-cases.json). Each case has its own browser/history, checks initial source and selection, sends real CDP key/pointer input, verifies source and independent DOM selection, inserts `X`, and checks undo/redo plus a mode round trip. Source seeding and each typing checkpoint get 350 ms for the existing 320 ms history idle; history observations are taken 70 ms after the shortcut. The task-toggle case verifies pointer action, source and history rather than a text caret.

The isolated runs selected ten cases each. The Typora adapter has **5 passed, 4 operation failures and 1 changed-setup failure** (the Enter operation was not executed). The Obsidian adapter has **5 passed and 5 operation failures**. Both commands exited nonzero.

| Scenario | Typora adapter | Obsidian adapter |
| --- | --- | --- |
| Full Sandbox JavaScript code: Enter, insertion, history | Pass | Pass |
| Sandbox list: Tab indentation | Untouched-source failure | Untouched-source failure |
| Sandbox task: pointer toggle | Unrelated link rewritten | Unrelated link rewritten |
| Sandbox footnote document: ordinary `q`, then `X` | Undo caret failure | Undo caret failure |
| CommonMark backtick code: Enter | Pass | Pass |
| CommonMark tilde code: Shift+Enter | Pass | Pass |
| GFM table: Tab and cell insertion | Pass | Pass |
| markdown-it table: Tab and cell insertion | Pass | Pass |
| markdown-it strike text: Enter at start | Setup changed; operation not run | Extra literal fence markers |
| Pandoc hard-break excerpt: paragraph split | Terminal LF lost | Terminal LF lost |

- List indentation retains the requested item/caret but removes the blank separator before an adjacent ordered list and changes its unrelated three-space indentation to two spaces.
- Task toggling changes the checkbox and undo restores the original document in the isolated runs, but the untouched `[links]()` becomes `[links](#)` after toggling and redo.
- In the footnote document, `q` and `X` land at the expected positions, undo restores the expected text, and redo restores both characters. At the 70 ms observation after undoing `X`, the selection is not in the expected paragraph (`anchor`/`focus` are null in that observer). The second undo restores the original text and caret. This is a caret-restoration finding at the measured timing, not an undo-grouping failure or evidence of permanent text loss.
- In the Obsidian adapter, Enter at the start of `~~Strikeout~~` creates `~~~~\n\n\n~~Strikeout~~`; `X` then enters the retained strike text, leaving the extra markers. In the Typora adapter, source reveal changes the requested rendered offset 0 to raw-source offset 2 before the operation. The harness records a failed precondition and sends no Enter; the corresponding source-display transition needs an explicit profile-specific case before comparing its Enter result.
- The Pandoc excerpt retains text and the intended caret but loses the original terminal LF. This is an exact-source preservation failure with lower impact than parser hangs or added fence markers.

The markdown-it table case explicitly allows normalization of its edited body rows; it verifies the complete expected source rather than counting arbitrary output as acceptable.

Early shared-browser replays exposed cross-fixture undo history and were superseded by isolated runs. `editing-before-isolation.json` and `editing-before-setup-check.json` retain those diagnostics; their history failures are not final product findings. The strike fixture's probe was corrected to insert inside the retained formatting (`~~XStrikeout~~`), following the specified caret. Its empty leading paragraph follows the existing `paragraph-enter-start` contract; extra literal tildes are not expected.

### Sandbox feature assertions

Both adapters pass 4/7 selected rendered-feature checks and fail 3/7:

| Feature in original document | Expected | Actual, both adapters |
| --- | ---: | ---: |
| Code blocks | 3 | 3 |
| List items | 9 | 9 |
| Tables | 3 | 3 |
| Rendered display formula | 1 | 0 |
| Rendered inline formula | 1 | 1 |
| Task checkboxes | 6 | 5 |
| Footnote references | 3 | 2 |

The display formula beginning `$$\begin{vmatrix}` stays literal, the custom `[?]` task is not a checkbox, and the `^[...]` inline footnote is not recognized. These are Sandbox compatibility gaps, not CommonMark requirements. The math screenshot confirms the literal display formula alongside a rendered inline formula. Other extension coverage remains exploratory.

## Reproduce and inspect

Run from either repository. Node and the installed Chrome are required; `CHROME_PATH` overrides the browser executable. Fetching is the only step requiring upstream network access.

```powershell
node tools/fetch-upstream-markdown.mjs
node tests/run-upstream-harness.mjs
node tests/run-upstream-markdown.mjs
node tests/run-upstream-editing.mjs
node tests/run-upstream-documents.mjs
```

The three audit commands currently return **nonzero** for recorded differences. They are intentionally separate from the ordinary all-green validation gate. Do not invert their exit status or treat unsupported features as passed.

Use isolated child-shell environment overrides to preserve the main audit evidence:

```powershell
# All six minimized reproductions (two hangs and four other differences).
pwsh -NoProfile -Command '$env:UPSTREAM_REPRO="1"; $env:UPSTREAM_RUN="minimal-repros"; node tests/run-upstream-markdown.mjs; exit $LASTEXITCODE'

# Recheck a single upstream case without overwriting the complete results.
pwsh -NoProfile -Command '$env:UPSTREAM_CASE="commonmark/506"; $env:UPSTREAM_RUN="link-title-recheck"; node tests/run-upstream-markdown.mjs; exit $LASTEXITCODE'

# Select a suite. Both suite and case selectors reject empty/unknown IDs.
pwsh -NoProfile -Command '$env:UPSTREAM_SUITE="obsidian"; $env:UPSTREAM_RUN="sandbox"; node tests/run-upstream-markdown.mjs; exit $LASTEXITCODE'

# Resume an interrupted full corpus run only with the same configuration.
pwsh -NoProfile -Command '$env:UPSTREAM_RESUME="1"; node tests/run-upstream-markdown.mjs; exit $LASTEXITCODE'
```

Sources and detailed generated evidence remain in the ignored `artifacts/upstream-markdown/` directory of each repository. The pinned manifest, expectations, reproductions, runners and this report are committed. Important local evidence:

- [Full corpus results](../artifacts/upstream-markdown/results.json), `audit.log`, `configuration.json`, `progress.jsonl` and `current-case.json`.
- [Six minimized cases](../artifacts/upstream-markdown/runs/minimal-repros/results.json); original isolated timeouts and the title recheck are in the main repository's `runs/isolated-timeouts/` and `runs/link-title-recheck/`.
- [Final interaction results](../artifacts/upstream-markdown/editing.json) and `editing.log`; [Sandbox feature results](../artifacts/upstream-markdown/documents.json) and `documents.log`.
- [Code setup](../artifacts/upstream-markdown/screenshots/obsidian-code-enter.png), [list setup](../artifacts/upstream-markdown/screenshots/obsidian-list-indent.png), [table setup](../artifacts/upstream-markdown/screenshots/gfm-table-navigation.png) and [math rendering](../artifacts/upstream-markdown/screenshots/obsidian-math.png). Editing screenshots show the initial targets; JSON records post-operation results.
- `harness.log`: source counts/hashes, import tab/LF semantics, malformed/empty fixture rejection, five invalid selectors and a zero-execution browser-launch failure. All negative controls passed.
- `existing-harness.log` in the main repository: existing browser harness regression passed after the process-tree cleanup change. Shared-core equality also passed.

No native EdgeHTML/UWP execution, Windows IME candidate interaction, comparison against a running reference application, disk save/reopen or package rebuild is claimed. The testing batch is complete within the browser scope. Parser progress, source preservation and the confirmed editing failures remain implementation work; fixing those should precede broad compatibility-profile alignment.
