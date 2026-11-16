# Editor acceptance workflow

This is the current acceptance process for the shared editor and both product adapters. It replaces the acceptance procedure in the original plan and any process requirements attributed to `multi-agent-saas-dev`. Historical reports describe their own runs; they do not define requirements for new work.

Acceptance follows the changed user behavior. Work can run at any time, including on-device checks when useful. Agent roles, external GUI locks, recordings and a universal repetition count are not completion conditions. Actual text correctness, supported-host compatibility and truthful reporting remain necessary.

## 1. Define the result before editing

Describe the trigger, expected user-visible result and affected product/mode. State what the change claims to fix. Select relevant boundaries rather than expanding every task into a full Cartesian matrix.

For editing changes, a case includes:

- Initial Markdown, product settings, mode and selection anchor/focus/direction.
- Real input steps: keys, pointer actions, paste or composition as appropriate.
- Expected complete Markdown and editable structure after the operation.
- Expected selection and the destination of the next ordinary insertion.
- Expected undo/redo, saving or view-switch behavior when the change affects those operations.

Use explicit expectations derived from the intended behavior. Do not calculate expected text or positions with the same production mapper being tested. Where source preservation is part of the contract, compare untouched source exactly, including separators and reference definitions; a visually similar rendering is insufficient.

For example, splitting a list item in the middle must retain both text halves, place the caret in the new item and insert the next character there. Add undo/redo checks if the transaction changes. A successful screenshot alone cannot establish that result.

Reference applications help resolve product-specific behavior. Record the actual version and relevant settings only when making a comparison. An old diagnostic expectation is not automatically authoritative: reproduce the difference, establish the intended trigger, then fix either the implementation or the demonstrably incorrect expectation with the reason recorded.

## 2. Select checks from the change

| Changed area | Starting checks | Extend when the change warrants it |
| --- | --- | --- |
| Documentation or workflow | Review the diff, local links, referenced commands and walkthrough structure | Execute a documented command when its behavior is uncertain; no editor build for prose alone |
| Parsing, serialization or source preservation | Parser regression and a minimal exact-source fixture | Structure replacements, Unicode offsets, reference/footnote preservation and save/reopen |
| Transactions, caret or history | Core unit, selection and the affected input/syntax replay | Forward/backward ranges, start/middle/end, empty destinations, immediate undo/new-input/redo and cross-block selection |
| Syntax conversion or keyboard routing | Syntax replay and relevant command checks | Incomplete delimiters, continuing plain typing, missing `beforeinput`, paste and mode transitions |
| Deferred rendering or view lifecycle | Async regression and the affected view scenario | Removed/replaced nodes, superseded results, switching documents and focus/history isolation |
| CSS or EdgeHTML DOM behavior | Browser smoke and focused layout/editing observations | Actual UWP checks when EdgeHTML-specific APIs, rendering or layout are involved |
| Windows composition | Browser lifecycle tests for event/transaction logic | Actual Windows input-method confirmation, cancellation and language switching to substantiate IME claims |
| Host, resource loading, file lifecycle or packaging | Relevant host/browser checks, asset tokens and the selected package target | Installed-package resource identity, save/reopen or suspension; architecture matrix for architecture/dependency changes or release coverage |

Shared-core changes are checked through both adapters. An adapter-only change is checked in that product; expand to the other adapter if shared code or assumptions change. Some remaining behaviors have no complete runner yet: add a focused reproducer or direct observation rather than treating a nearby existing suite as coverage.

## 3. Reproduce, implement and verify

1. Capture the smallest failing example when fixing a defect. Add or extend a regression when it protects meaningful behavior; prose and other low-impact reversible changes do not need mirrored tests.
2. Fix the cause and run the selected checks. Interact through the real editing entry point. Test setup may seed a document, but calling the editing helper directly does not prove keyboard or pointer integration.
3. Check text and selection independently. Continue typing a distinguishable probe at the expected location. Use a disposable fixture or restore the baseline so the probe does not contaminate history, saving or later cases.
4. If timing or composition is involved, exercise the relevant event order. Repetition and generated sequences have a stated purpose, configurable extent and a reproducible seed where applicable; passing an arbitrary count is not proof of coverage.
5. On failure, retain the input steps and discrepancy, fix the cause, then rerun the failure and the adjacent affected checks. Widen testing when a failure reveals wider impact.

A runner exception, timeout, signal termination, wrong selected case or zero relevant cases is a failed check, not a pass. Rerun the harness negative controls when its assertions or execution logic change. Repeated green results do not justify more identical runs unless a specific uncertainty remains.

## 4. Use the actual host for host-specific questions

Chromium replay demonstrates browser integration. Synthetic composition demonstrates event handling. Neither alone demonstrates EdgeHTML behavior or real Windows candidate interaction.

Run focused on-device checks when those questions affect the change. Confirm the installed build/resource identity and use an isolated test document. Observe the same expected text, next insertion and relevant selection/history results. For file lifecycle changes, inspect the saved file after reopening it. For IME changes, use actual candidate confirmation and cancellation; pasting Chinese text does not exercise composition.

Logs and short written observations are sufficient when they establish the result. Add screenshots for layout, or a recording for a timing discrepancy when useful. A Debug observation does not establish a Release-specific packaging claim; select the actual configuration needed for that claim.

If an environment cannot run a relevant check, record the limitation and finish independent work. Do not label the unavailable check as passed or wait for an overnight window. The affected host claim remains unverified until evidence exists; unrelated completed behavior can be reported separately.

## 5. Commands available now

Run these from the applicable worktree. Select the relevant commands; this list is not a mandatory sequence.

```powershell
node tests/run-harness-regression.mjs
node tests/run-editor-core-unit.mjs
node tests/run-file-lifecycle.mjs
node tests/run-editor-selection.mjs
node tests/run-editor-input.mjs
node tests/run-editor-structure.mjs
# Check list transactions when beforeinput does not reach the editor.
pwsh -NoProfile -Command '$env:EDITOR_STRUCTURE_BEFOREINPUT = "0"; node tests/run-editor-structure.mjs; exit $LASTEXITCODE'
node tests/run-editor-code.mjs
node tests/run-editor-code-logic.mjs
node tests/run-editor-code-highlight.mjs
node tests/run-editor-source-code.mjs
# Check browser code input when beforeinput does not reach the editor.
pwsh -NoProfile -Command '$env:EDITOR_CODE_BEFOREINPUT = "0"; $env:EDITOR_CODE_CASE = "indent-rust-tabs,pair-js-interpolation,indent-make-prefix"; node tests/run-editor-code.mjs; exit $LASTEXITCODE'
node tests/run-editor-performance.mjs
node tests/run-editor-source-refresh.mjs
node tests/run-editor-syntax.mjs
node tests/run-editor-async.mjs
node tests/run-parser-regression.mjs
node tests/run-smoke-cdp.mjs
node tools/command-sweep.mjs
node tools/update-editor-version.mjs
python -X utf8 tools/walkthrough.py verify
```

From the main worktree, verify shared-core equality without writing files:

```powershell
node tools/sync-editor-core.mjs --target C:/Users/ben_l/Documents/Coding/obsidian-uwp-wt
```

Input replay supports `EDITOR_INPUT_CASE` and `EDITOR_INPUT_ROUNDS`. Syntax replay supports `EDITOR_SYNTAX_CASE` (comma-separated IDs), `EDITOR_SYNTAX_ROUNDS`, `EDITOR_SYNTAX_KEY_DELAY_MS` and `EDITOR_SYNTAX_BEFOREINPUT=0`. Obtain IDs from the existing JSON case files, and confirm the requested cases actually executed. The default runners perform one round; more rounds are a targeted diagnostic choice.

Structural replay supports `EDITOR_STRUCTURE_CASE` with comma-separated IDs from `tests/editor-structure-cases.json`. Omit the variable for the complete matrix; empty or unknown IDs fail. It verifies real keyboard integration, exact text, independent selection, next insertion and history.

The [upstream Markdown audit](upstream-markdown-audit.md) covers 917 pinned CommonMark, Obsidian Sandbox, GFM, markdown-it and Pandoc cases/documents in both adapters, plus focused editing and rendered-feature checks. Fetch with `node tools/fetch-upstream-markdown.mjs`; use `tests/run-upstream-markdown.mjs`, `tests/run-upstream-editing.mjs` and `tests/run-upstream-documents.mjs` for their separate scopes. The full corpus remains an exploratory comparison rather than an all-green gate; the focused repaired cases, interaction replays and Sandbox features have separate results in the [fix report](upstream-markdown-fixes.md). Run `node tests/run-sandbox-extensions.mjs` for the new extension and empty-link regression checks. Keep golden-profile differences, source corruption, timeouts, unsupported features and unexecuted operations distinct. The report documents filtering, isolated evidence directories and resume behavior.

Code replay supports `EDITOR_CODE_CASE` with comma-separated IDs from `tests/editor-code-cases.json` and `tests/editor-code-language-cases.json`, and `EDITOR_CODE_BEFOREINPUT=0` for fallback routing. It rejects empty/unknown selections and verifies literal paste, code structure, independent selection, insertion, history and mode transitions. `run-editor-code-logic.mjs` checks language policies without the highlighter. `run-editor-code-highlight.mjs` checks the vendor manifest, all packaged modules and aliases, and explicit token/multiline samples through each adapter.

`run-editor-source-code.mjs` exercises top-level fenced code in the source textarea with `EDITOR_SOURCE_CODE_CASE` filters from `tests/editor-code-language-cases.json` and `tests/editor-source-code-cases.json`. It also accepts `EDITOR_CODE_BEFOREINPUT=0`. These source checks cover exact full Markdown, independent caret/ranges, continued insertion, history and mode transitions; they do not establish a source-textarea coloring overlay or nested list/quote code editing. See the [language editing report](editor-code-languages.md) for the shipped language and indentation scope.

`run-editor-performance.mjs` asserts source serialization work counts and cache invalidation/lifecycle behavior; its timings are diagnostic. `EDITOR_PERF_BASELINE=<revision>` selects a diagnostic baseline rather than an acceptance run.

`run-file-lifecycle.mjs` uses the real page and confirmation dialog with a delayed native bridge. It verifies canceled/failed/incomplete writes, edits and title changes during saving, queued Save after Save As, stale callbacks after document replacement, independent document history, native open cancellation, picker latency, backup confirmation and re-reading a file after saving in the open dialog. Save requests are serialized and addressed to an explicit file token; only a complete write advances the saved snapshot. The host acknowledges asynchronous open acceptance through `completeDocumentOpen`, rather than interpreting an immediate JavaScript Promise as acceptance. The current StorageFile remains usable when its recent-file entry is removed. Browser downloads cannot acknowledge a completed filesystem write and therefore leave the document dirty. These browser checks do not prove StorageFile permissions, EdgeHTML transport or physical disk updates; confirm those in the installed host before claiming native acceptance.

`run-editor-source-refresh.mjs` checks the full source-input path with a large document: ordinary typing performs no synchronous full parse or preview replacement, while text, dirty state and undo availability update immediately. Derived parsing and panels share a refresh after 100 ms of idle time, with a 400 ms maximum wait during continuous typing. Code editing, mode changes, exports, TOC generation and persistence flush pending work at their read boundaries. The runner checks actual code key input, immediate undo/redo and cancellation of flushed tasks; its input timings are diagnostic rather than a UWP speed benchmark.

The existing broad runner remains available. It checks the harness, shared manifest, assets, commands, core, code policies/languages, selection, input, structure, rendered/source code, selected fallback code input, source-work bounds, syntax, async, host source, browser and parser before building packages. It also performs ARM64 toolchain preflight. The following commands isolate environment choices in a child PowerShell process and propagate the runner's exit status:

```powershell
# Broad automated checks without building packages; this is not native acceptance.
pwsh -NoProfile -Command '$env:SKIP_UWP_BUILD = "1"; node tests/run-validation.mjs; exit $LASTEXITCODE'

# Broad checks plus the selected Release x64 package and archive verification.
pwsh -NoProfile -Command '$env:SKIP_UWP_BUILD = "0"; $env:UWP_CONFIGURATIONS = "Release"; $env:UWP_PLATFORMS = "x64"; node tests/run-validation.mjs; exit $LASTEXITCODE'
```

Without overrides, `node tests/run-validation.mjs` requests Debug/Release and x86/x64/ARM/ARM64 and requires every requested target. Missing toolchains fail the run. Only an explicit development diagnostic with `UWP_ALLOW_MISSING_TARGETS=1` permits a partial matrix; `--release` rejects that option and `SKIP_UWP_BUILD=1`. Use `node tests/run-validation.mjs --release` for formal signed-package validation, selecting the delivered `UWP_PLATFORMS` explicitly. `--preflight` validates the selected tools and signing configuration before running editor checks. See [UWP build environment](uwp-build-environment.md) for toolchain discovery, pinned dependencies, certificate configuration and clean-checkout setup. Packaging checks do not launch the installed application.

## 6. Record a scoped decision and continue

A change is accepted for its stated scope when the expected behavior and relevant regressions pass, no relevant known defect remains unresolved, and evidence supports any host or package claim being made. Separate implementation completion, automated verification and on-device verification. A completed fix does not imply the entire editor plan is complete.

Use this compact report in the batch walkthrough or a linked report:

```text
Scope: product/mode, changed trigger and expected result
Revision/environment: tested revision, settings and relevant runtime/build
Checks: commands or input steps; actual cases and package targets executed
Results: passed / failed / not run / environment unavailable / expectation unresolved
Evidence: log or fixture path; expected versus actual for any failure
Decision: accepted scope, remaining claim or defect, and next implementation step
```

Record machine-generated UTC and local offset with `tools/walkthrough.py add`, then commit the completed batch as `A-BenLi06 <ben_li06@outlook.com>` for both author and committer. Retain old run results as history; link this workflow wherever an old report contained prospective acceptance requirements.

The next implementation scopes are remaining structural boundaries, source/display transitions and remaining transaction entry points, followed by independent editable views. Their specific cases are described in the [implementation plan](editor-core-plan.md). The [list range/continuation report](editor-list-acceptance.md), [code/core review](editor-code-core-review.md), [structural batch report](editor-structure-acceptance.md) and [previous syntax/source report](editor-core-acceptance.md) record their actual verification scope. The reusable [sample document](samples/editor-cases.md) complements the exact regression fixtures.
