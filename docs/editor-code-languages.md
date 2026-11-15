# Code language editing coverage

This report records the November 14, 2026 language editing batch for Typora and Obsidian UWP. Follow the [current acceptance workflow](editor-acceptance-workflow.md) when extending this work. The original batch shipped EditorCore 1.7.0. The subsequent [fifty-round shared-core refinement](core-hillclimb/final-report.md) uses EditorCore 1.8.0 and records its final automated/build checks and unavailable native keyboard acceptance. Each product retains its own adapter, settings and UI.

## Shipped behavior

The highlighter now includes all **185 language modules packaged in highlight.js 9.18.5**, expanded from the previous 34-module bundle. The generated catalog contains **161 upstream aliases**, with a small compatibility alias map for existing fence labels. The catalog and vendor manifest are the authoritative registry; this count does not include languages introduced by later upstream releases or imply 185 semantic indentation parsers.

Both adapters highlight rendered code blocks while editing. Obsidian previously deferred highlighting until read mode. Highlighting preserves literal code, line structure, fence information and surrounding Markdown. Plain text and unknown language labels retain their source without assigning a grammar. The source textarea has no coloring overlay in this batch.

The shared planner handles brackets and language-appropriate quotes, selection wrapping with preserved direction, matching closer traversal and empty-pair deletion. It observes the existing pairing and indentation preferences. Obsidian adds a persistent **Auto pair brackets and quotes** setting and honors a previously disabled legacy pairing preference. Angle brackets retain their operator behavior; Rust apostrophes remain literal because they also introduce lifetimes.

Enter preserves the existing indentation style and configured width, creates an indented body between matching delimiters, and aligns the closing delimiter. Shift+Enter inserts a literal newline. Tab and Shift+Tab handle indentation stops and selected lines. The planner uses these common syntax families:

| Family | Enter rules exercised by the implementation and fixtures |
| --- | --- |
| Braces, brackets and parentheses | Open delimiters, paired body/closer lines, closing alignment and switch labels |
| Python | Colon-terminated suites, trailing comments, inline suites and common terminating statements |
| YAML | Empty mapping values and literal/folded scalar indicators; quoted punctuation stays literal |
| CoffeeScript and Nim | Suite keywords, arrows and procedure declarations |
| Ruby/Crystal and Julia | Block starters and `end` continuations |
| Lua and shell | Function/control blocks and common closing keywords |
| PowerShell | Delimiters with PowerShell comment and escape conventions |
| HTML/XML | Opening/closing tags, self-closing tags and HTML void elements |
| SQL and BASIC | Common block starters and terminators |
| Functional/ML languages | Common arrows, bindings and block continuation keywords |
| Makefile | Recipe indentation using tabs or the document's `.RECIPEPREFIX` |

These are editing rules for common constructs. They do not perform full language parsing, formatting or syntax validation. All registered grammars supply comment/string token state when available; the fallback lexer covers the common syntax families when the bundle has not loaded. JavaScript/TypeScript interpolation remains editable code inside template strings.

Rendered code and **top-level fenced code in source mode** use the same planner. Source routing preserves the surrounding Markdown, supports backtick and tilde fences, and recognizes empty/unclosed fences. A preceding indented code block no longer prevents a later fence from receiving code editing. Nested list/quote fences and indented code in the source textarea, math/diagram editing and a colored source overlay are separate implementation scopes. Existing rendered-code regressions include quoted fences and indented code blocks.

## Implementation and resource identity

`tools/build-highlight-bundle.mjs` builds the vendor bundle and catalog from the pinned npm archive. It verifies archive integrity, recorded source hashes and Browserify 17.0.1/Terser 5.44.1 before writing files. The BSD-3-Clause license is included. Rebuilding with the recorded source and installed tool versions produced the same bundle hash:

```text
33599c75b23fe2b2b9fc415abde9d6eb2b6243fab78081df4dc25dc0b114a14b
```

The highlighter URL uses this hash as its resource token. The asset-version tool validates bundle/catalog/manifest agreement and all linked shared modules. Both shared-core copies match through `tools/sync-editor-core.mjs`.

| Final Debug x64 assets | Token |
| --- | --- |
| Typora | `assets-d17c582e18abdacd7e1497c3` |
| Obsidian | `assets-6f375b694dc9f160767e43dd` |

Shared core SHA-256: `c6ec6fa4a2db35c0e8f5956d4ca5d4991b2285c6744a0e22bc28c6e44f8c4045`.

The fallback input investigation reproduced ordinary browser text landing outside `.code-line`, a stale caret after tab indentation and reversed rapid input when `beforeinput` was suppressed. Cancellable `textInput`/`textinput` events now use the existing plain-input transaction. Code-row reconciliation runs during deferred preview synchronization, after the browser has finished moving the caret, and preserves focus after blur. The regression checks cover continued insertion and per-character undo/redo rather than only the resulting markup.

The final source-boundary reproducer placed an indented code block before a Python fence. Source lookup returned too early on the first non-fenced code block. Both adapters now continue scanning, and `source-after-indented-code` verifies Enter, exact source, selection, continued insertion and history.

## Automated and build results

Environment: Windows 10 22H2, PowerShell 7.6.9, VS2015 14.0.25420.1 and the existing SDK 10.0.10586.0 target. Browser replay uses Chromium through the test harness; it is distinct from EdgeHTML native input.

| Check | Typora | Obsidian |
| --- | --- | --- |
| Packaged highlighter registry | 185 modules, 161 aliases, 25 token/multiline samples passed | Same coverage passed |
| Planner without highlighter | 86 cases plus composition/shortcut guards passed | Same coverage passed |
| Rendered code keyboard/clipboard integration | 126 cases passed | 126 cases passed |
| Rendered input with `beforeinput` suppressed | 9 selected cases and 2 rapid-input/blur guards passed | Same coverage passed |
| Final source-mode integration | 107 cases passed | 107 cases passed |
| Final source fallback routing | 11 selected cases passed | 11 selected cases passed |
| Structural integration | 68 cases passed | 68 cases passed |
| Selection / source cache lifecycle | 50 assertions / 29 checks passed | Same coverage passed |
| Browser smoke | 748 assertions passed | 752 assertions passed |
| Parser regression | 425 assertions passed | 372 assertions passed |
| VS2015 final Debug x64 build | 1 succeeded, 0 failed | 1 succeeded, 0 failed |
| AppX/source file comparison | All 10 selected resources matched | All 10 selected resources matched |

The broad `SKIP_UWP_BUILD=1` validations also passed harness negative controls, core transactions, input, syntax, async, command and host-source checks. Those complete runs preceded the final two-line source lookup fix and recorded 106 source cases with the preceding asset tokens. After that source-only change, both complete **107-case source matrices**, both **11-case source fallback selections**, the final Debug x64 builds, shared equality and resource identity were rechecked. The unrelated green suites were not repeated after that change.

Strict ES5 parsing passed for the shipped shared core, generated catalog and full highlighter. This is not a whole-app ES5 result: the existing app contains a pre-existing Unicode code-point escape. No Release or additional architecture build was performed for this batch. Earlier Release results in the [VS2015 report](vs2015-native-debug.md) belong to the earlier assets.

Commands for the new coverage, from either repository:

```powershell
node tests/run-editor-code-logic.mjs
node tests/run-editor-code-highlight.mjs
node tests/run-editor-code.mjs
node tests/run-editor-source-code.mjs
pwsh -NoProfile -Command '$env:EDITOR_CODE_BEFOREINPUT = "0"; $env:EDITOR_CODE_CASE = "pair-js-interpolation,indent-rust-tabs,indent-make-prefix"; node tests/run-editor-code.mjs; exit $LASTEXITCODE'
pwsh -NoProfile -Command '$env:EDITOR_CODE_BEFOREINPUT = "0"; $env:EDITOR_SOURCE_CODE_CASE = "source-after-indented-code,source-empty-fence,indent-python-suite"; node tests/run-editor-source-code.mjs; exit $LASTEXITCODE'
```

The case filters and broad runner are described in the [acceptance workflow](editor-acceptance-workflow.md). The source runner combines 86 language fixtures with 21 source-specific fixtures and rejects unknown or empty filters.

Evidence is retained locally in each repository's ignored `artifacts/code-editor-languages/`: `validation-final.log`, `source-complete.log`, `source-fallback-complete.log`, `vs2015-debug-complete.log` and `native-final-resource-audit.json`. The original fallback and indented-predecessor failures remain available, including `code-fallback-initial.json` and `source-indented-predecessor-initial.log`. Browser result details are also in `artifacts/editor-code/`.

## Native launch and remaining verification

After the final builds, both registered Debug packages reported `Status: Ok`. Their installed paths and running executable paths match the corresponding Debug AppX directories. Both AUMIDs were cold-launched independently, and their original document titles returned. The final `www` copies of `index.html`, `app.js`, `styles.css`, `version.txt`, both shared modules, the shared manifest, highlighter, vendor manifest and license matched the source files byte for byte. This establishes launch and packaged resource identity, not an in-page runtime grammar/caret measurement.

Native editing was unavailable. Computer Use returned **Accessibility state unavailable** for both fresh application windows, and screenshot capture returned **window capture timed out: timed out waiting on channel**. Earlier rebinding/reset attempts also failed. No native keyboard fixture or code edit was applied. Native pairing, indentation, caret placement, undo/redo, real Windows IME, runtime grammar count and layout remain **unverified**.

Before restarting the final builds, the DOMStore XML files and complete storage records were backed up. After restart, every Typora storage value remained exact, also matching its actual pre-test baseline. Obsidian's document/settings and complete vault record remained exact. Obsidian's snapshot store rotated at its existing 24-record limit, so its timestamps and complete snapshot list are not identical; all distinct snapshot file contents remain represented (one distinct file version before and after). The original records remain in the ignored backup. This audit covers persisted data; runtime undo history is outside that comparison. Private baseline payloads are not committed.

The implemented scope and automated checks are complete. Native keyboard acceptance remains pending a working capture/focus/readback path. The separate source-container and overlay scopes above, and unrelated work from the [editor plan](editor-core-plan.md), remain open.
