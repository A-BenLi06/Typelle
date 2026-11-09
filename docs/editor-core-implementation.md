# Shared input core: implementation batch 1

The accepted plan is preserved in [editor-core-plan.md](editor-core-plan.md). This batch establishes trustworthy acceptance, a shared ES5 module and the first input corrections in both products. It does not mark the complete plan or native release acceptance complete.

This is a historical batch report. Later implementation and results are in [editor-core-acceptance.md](editor-core-acceptance.md); new work follows [editor-acceptance-workflow.md](editor-acceptance-workflow.md). Recorded run counts remain evidence for this batch, not future quotas.

## Implemented behavior

- The browser runner uses browser-assigned DevTools ports, isolates profiles, rejects runtime exceptions and requires actual executed assertions. Negative controls cover empty execution, text/selection mismatches, timeout, launch failure and signal termination.
- Command sweep serves the actual local editor, requires a nonempty registered/UI command set, runs safe commands and rejects runtime failures. The Obsidian legacy behavior diagnostic also has ten reversed assertion calls corrected; the broader syntax matrix remains a later batch.
- `shared/editor-core/editor-core.js` supplies the transaction boundary, composition lifecycle, document identity and DOM selection utilities. Products retain their parser and source textarea as the Markdown authority. Existing history is extended rather than introducing a competing history stack.
- List and quote Enter delete an in-leaf selection, split at its actual boundary, preserve right-hand content and return an explicit caret destination. Exiting an empty item retains the following list; nested empty items promote one level. Ordered delimiter/start and bullet markers survive shortcuts.
- Empty headings receive an editable line box, caret placement follows local updates, and repeated updates retain the empty tail and whitespace input. Probe insertion verifies the actual destination independently of the module's reported offsets.
- Selection bookmarks retain anchor, focus, stable leaf identity, UTF-16 offset and scroll. Checkboxes, line numbers and tooltips are excluded; BR contributes one unit. Structural paths may only restore an exact history document. `Selection.extend` handles older directional APIs; if neither directional API exists, Range preserves the selected extent in document order.
- Composition suppresses Markdown key handlers and intermediate history/save timers. Final browser input commits once; cancellation adds no duplicate transaction. Visual adapters compare the composition-start view with the final view so cancellation cannot rewrite untouched Markdown or mark a newly seeded note dirty. Save, undo, redo, mode and tab boundaries flush pending input. Obsidian assigns its note path as the current core document identity after activation.
- Pending visual input is tracked explicitly. Rendering and successful source synchronization clear it; save/adopt boundaries do not serialize an untouched view. This preserves the existing dirty-state contract for seeded notes.
- Both projects include the shared module and hash manifest in UWP resources. Package verification compares the shipped module with source. `tools/sync-editor-core.mjs --target <worktree>` checks identical copies; `--write` regenerates and synchronizes explicitly. The loose Typora deploy tool can copy stamped core assets with `--no-relaunch`.
- `version.txt` now ships in both packages. `tools/update-editor-version.mjs --write` derives a token from the editor assets; validation rejects stale tokens. Both hosts append the token when navigating to the top-level HTML, including the Obsidian host which previously used a bare URL.

## Reproducible checks

```powershell
node tests/run-harness-regression.mjs
node tests/run-editor-core-unit.mjs
node tests/run-editor-selection.mjs
node tests/run-editor-input.mjs
$env:EDITOR_INPUT_ROUNDS = '100'
node tests/run-editor-input.mjs
node tools/sync-editor-core.mjs --target C:/Users/ben_l/Documents/Coding/obsidian-uwp-wt
node tools/update-editor-version.mjs --write
node tests/run-validation.mjs
python -X utf8 tools/walkthrough.py verify
```

Input replay checks full Markdown, both independently read DOM endpoints, actual next-character insertion, undo and redo. It includes line start/middle, backward selection, ordered starts, quote splitting, H1/H6 and marker shortcuts, plus Chromium's composition API. Headless Chromium composition is not Windows Microsoft Pinyin evidence.

## Batch coverage

| Product/mode | Applicable checks in this batch | Coverage boundary |
| --- | --- | --- |
| Both / visual | List Enter at start and middle; backward selection deletion within one item; ordered-list middle; quote middle; probe insertion; two undo and two redo steps | Five replay cases are repeated by EDITOR_INPUT_ROUNDS. Cross-block selections and all nested boundaries remain pending. |
| Both / visual | H1, H6, plus marker, ordered start/delimiter, quote shortcut; actual insertion after conversion | Five additional shortcut sequences run once per invocation; this batch does not claim 100 repetitions of every heading level or syntax. |
| Both / visual | Browser composition confirmation, cancellation on an untouched document, exact Markdown/dirty/version preservation, one-step undo | Chromium composition API; actual Microsoft Pinyin input remains pending. |
| Both / selection | 31 assertions for BR, UTF-16/emoji/combining text, actual line-number decorations, backwards restoration, exact-history protection and stable empty tails | DOM utility coverage; all syntax-to-source mappings remain pending. |
| Both / transactions | Deduplication, composition lifecycle/cancellation, 229 guard, document boundary and disposal | Unit adapter plus preserved product history; independent editable split views remain pending. |
| Both / existing behavior | Existing parser, smoke, command registration/execution and package/ZIP checks | Existing behavior contracts; the separate legacy 16-case diagnostic remains failing. |

`artifacts/editor-input/replay.json` records split/probe observations and the untouched-document cancellation check with machine UTC. The final 100-round log is `artifacts/editor-input-100-final.log` in each worktree. Full gate logs are saved as `artifacts/editor-validation-typora.log` and the sister worktree's `artifacts/editor-validation-obsidian.log`. Release tooling writes its existing architecture, package and ZIP reports. The canonical package check rejects artifacts built from a previous core revision.

## Verified build and browser results

The final `node tests/run-validation.mjs` invocation exited zero in each worktree after the untouched-document and candidate-cancellation fixes. Both gates verified all six x86/x64/ARM Debug/Release packages and their ZIP distributions against the current source assets.

| Check | Typora line | Obsidian line |
| --- | --- | --- |
| Existing parser assertions | 408 passed | 351 passed |
| Existing smoke assertions | 746 passed | 750 passed |
| Shared selection assertions | 31 passed | 31 passed |
| Command sweep: registered / visible / executed | 83 / 73 / 19; zero failures | 81 / 6 / 5; zero failures |
| Core unit and browser input/cancellation | Passed | Passed |
| Five list/quote replay cases, 100 rounds each | 500 split/probe/undo/redo sequences passed | 500 split/probe/undo/redo sequences passed |
| Debug/Release x86, x64, ARM builds and package/ZIP verification | Six targets passed | Six targets passed |
| ARM64 preflight | Missing matching UWP WindowsXaml targets | Missing matching UWP WindowsXaml targets |
| Editor asset version | assets-bee8fda9f279ee6d41c310a1 | assets-a4062a7300ef58e6825d90b3 |

The shared module SHA-256 is `1cab0e99d9f39091c89d9581d5567b8aca7c86ed1659755f1de1b11c00368937` in both worktrees and all verified packages. Separate content-derived app tokens reflect the product adapters.

## Remaining plan work

| Area | Remaining work |
| --- | --- |
| Source mapping | Parser source intervals, unchanged-fragment retention and mapping through all inline syntax transitions; all command/paste/formatting entry points into transactions. |
| Structures | Full Enter/Shift+Enter, cross-block selected replacement, Backspace/Delete merge, real nested indentation, fence and table boundary matrices. |
| WYSIWYG | Replace legacy time-based holds and tag/line restoration with transaction identity; version-check asynchronous formula/diagram results. |
| Multiple views | Independent split-view editing state, background updates and focus/scroll preservation across every activation path. |
| Host observations | Select actual Windows input, EdgeHTML, reference or save/reopen observations according to the changed behavior and current workflow. |
| Acceptance decision | Use the current workflow for relevant checks and scoped results. Recorded repetition counts do not impose new quotas; unavailable architectures are reported separately. |

Device checks run on demand, with verification selected for the affected behavior. The user has retired the previous scheduling, reservation and mandatory recording workflows. Earlier result tables remain historical evidence.

## Legacy diagnostic result

The retained Obsidian 16-case behavior diagnostic now uses the bounded browser transport and isolated document preparation. It reports 7 passing expectations and 9 failures: typed table construction, display math, inline code, horizontal rule, link, image, task, footnote and wiki syntax conversion. These failures were previously obscured by reversed assertion parameters and unbounded setup. They remain outside this batch's passing contract and must be compared with the fixed reference applications before the complete plan can be accepted. Existing parser/read-render capabilities are covered separately by the preserved parser and smoke regressions.

The footnote diagnostic now observes the renderer's actual `data-md-footnote-ref` attribute. A fresh run still reports 7/9 with no runtime exception; `artifacts/editor-legacy-behavior.log` records the nonzero exit. A DOM rendering expectation while a token is actively edited is not yet a fixed native-reference behavior contract.
