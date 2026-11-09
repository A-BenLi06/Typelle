# Shared editor core: syntax and source preservation

This continues the accepted [implementation plan](editor-core-plan.md). The first two batches remain documented in [editor-core-implementation.md](editor-core-implementation.md). Complete-plan acceptance remains open.

This is the recorded syntax/source batch, not a fresh acceptance run. New work follows [editor-acceptance-workflow.md](editor-acceptance-workflow.md); the run counts and package results below describe only the recorded revision.

The subsequent core 1.3.0 changes and checks are recorded in [structural editing acceptance](editor-structure-acceptance.md), including real list movement, table navigation, paragraph operations and Obsidian write/read fixes.

## Changes

- Shared inline conversion uses each product's existing parser, including spaces in inline code, math and emphasis, links, images, wiki links and footnote references. Relative image and note destinations retain their existing safety checks.
- Empty code lines use an editable BR without adding a placeholder space. Fences, thematic breaks, tables and display math created by Enter have explicit typing destinations. Fence Enter and Tab preserve body content and indentation.
- Inline selection bookmarks retain the outside edge of a formatted token. Continuous plain typing stays outside, including the space preceding a suffix. A new delimiter releases that typing boundary so another formatted run can be created. Keyboard fallback remains usable without beforeinput.
- Redo commits pending input before checking the old redo stack. Typing after undo discards that stack immediately, including before the history idle timer fires.
- Parsed blocks expose sourceStart/sourceEnd in UTF-16 units. A projection validates ordered node identity and canonical serializer output, replaces changed intervals and rebases later offsets. Unmodified blocks, separators and interleaved reference definitions retain their original source.
- A changed block count, node identity, unsupported projection or explicit reference edit uses the established serialization path. Full preservation across arbitrary structural replacements and rendered footnote sections remains open.
- Obsidian's save buffer helper only serializes pending visual edits; a mode-change save does not normalize an untouched document.
- Rendered inline math uses its LaTeX source for logical boundary length and fingerprinting. Glyphs and renderer decorations do not change a saved formula boundary.
- Deferred diagram results must still belong to the live root/document and current node render version. Removed documents and superseded callbacks cannot paint stale results. Obsidian read splits carry their own document identity.

## Browser coverage

| Coverage | Contract |
| --- | --- |
| 24 isolated syntax cases, both visual editors | Full Markdown, rendered structure, actual X insertion, undo, redo, Y insertion after undo and immediate rejection of obsolete redo |
| H1, strong text, inline-code suffix and adjacent inline formats | 100 rounds per selected case in each worktree; rapid key dispatch without artificial per-character delays |
| No-beforeinput replay | Physical key dispatch tests the ES5 keyboard fallback; Chromium's insertText tests the normal input route separately |
| Existing list/quote input matrix | Full source, independently observed anchor/focus, insertion probes, two undo and two redo steps, browser composition/cancellation |
| Parser preservation regression | Two successive edits retain other source blocks, blank separators and an interleaved reference definition |
| Source projection unit tests | UTF-16 length changes, rebased subsequent edits, stale source rejection and structural reorder fallback |
| Formula selection regression | Source length and outside bookmark survive changed rendered decorations |
| Delayed diagram integration | Detached document rejection, same-node superseded version rejection and current callback acceptance |

The syntax runner establishes the ordinary typing idle checkpoint before its X probe. Its subsequent Y branch and immediate redo deliberately run before the new history idle timer. Test preparation uses isolated source documents; editing uses CDP events. The async renderer test supplies deferred callbacks to exercise result validation directly.

## Evidence

Final gates: artifacts/editor-validation-final.log in each worktree. Stress logs: artifacts/editor-syntax-100-final.log. Detailed replay observations: artifacts/editor-syntax/replay.json. Source before/after evidence: artifacts/editor-source-before.log and artifacts/editor-source-after.log. The original ten failing suffix rounds and ten passing corrected rounds are preserved in the sister worktree's artifacts/editor-syntax-suffix-before.log and artifacts/editor-syntax-suffix-after.log.

Both full gates include parser, smoke, command, selection, transaction, input, syntax, deferred render, asset version, shared-core hash, six x86/x64/ARM Debug/Release builds and package/ZIP verification. ARM64 is reported separately by the toolchain preflight.

| Final check | Typora line | Obsidian line |
| --- | --- | --- |
| Full validation process | Exit 0 | Exit 0 |
| Parser assertions | 425 passed | 368 passed |
| Smoke assertions | 746 passed | 750 passed |
| Selection assertions | 50 passed | 50 passed |
| Isolated syntax cases | 24 passed | 24 passed |
| Keyboard fallback without beforeinput | All 24 passed | All 24 passed |
| Four selected syntax cases at 100 rounds each | 400 sequences passed | 400 sequences passed |
| Five list/quote cases at 100 rounds each | 500 split/probe/undo/redo sequences passed | 500 split/probe/undo/redo sequences passed |
| Deferred diagram ownership | Passed | Passed |
| x86/x64/ARM Debug/Release builds and package/ZIP checks | Six targets passed | Six targets passed |
| ARM64 | Matching UWP WindowsXaml targets unavailable | Matching UWP WindowsXaml targets unavailable |
| Editor asset token | assets-553c3ab227b5094de33a1d43 | assets-b77c948ceadab396ed4380ba |

Core version 1.2.0 has identical SHA-256 `860184024867aaa42af614831261b8ed988c0fc39682d4486f2001d10d7c5bb4` in both worktrees and the verified packages. Keyboard fallback logs are artifacts/editor-syntax-fallback-final.log; current list/quote repetition logs are artifacts/editor-input-100-current.log.

The retained Obsidian legacy diagnostic now reports 14 passing and 2 failing expectations, with no runtime exceptions. Its remaining display-math and thematic-break expectations omit Enter; these are not accepted native-reference contracts. The isolated Enter cases pass. artifacts/editor-legacy-behavior-current.log preserves the nonzero result.

## Remaining acceptance

- Full structure matrices for Shift+Enter, cross-block selections, deletion/merge and real nested indentation; full table navigation and boundary coverage.
- Source mapping through arbitrary structural operations and all inline source/display transitions; remaining command and paste transaction entry points.
- Replace the legacy inline source-view timers and tag/line fallbacks with gesture and transaction identity.
- Independent editable split-view state, document history, composition and background updates without overwriting another view or stealing focus.
- Compare Typora/Obsidian and Windows input behavior when needed to resolve remaining differences. On-device checks run whenever useful; use screenshots, recordings and package save/reopen checks where they address the change.
- Choose relevant regression and continuity checks for each completed feature. Fixed repetition counts, mandatory recording and skill-specific workflows are no longer completion gates; the implementation items above still need to be finished.
