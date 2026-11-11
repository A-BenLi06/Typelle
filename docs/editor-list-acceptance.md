# List ranges and continuation editing

This batch continues the shared editor plan with core 1.5.0. Both adapters use the same list operations and retain their own marker and task-item factory. Acceptance follows [the current workflow](editor-acceptance-workflow.md).

## Behavior and implementation

Selections between sibling item heads now use an explicit shared transaction for Enter, Shift+Enter, Backspace, Delete and ordinary text replacement. The start item's prefix and the end item's suffix survive. Selected intervening items and subtrees are removed; descendants after the selection remain attached to the resulting item. Forward and backward selections have the same content result and preserve their direction on undo. New ordered markers follow the adapter's existing increment rule; new task items are unchecked.

Flat sibling items join at Backspace/Delete boundaries. Backspace at the start of a nested item promotes it one level, retaining following children. At the first root item, Backspace creates a paragraph outside the list wrapper, promotes its remaining descendants, and retains the following list and its ordered start. Keeping a paragraph inside the list-only wrapper had concatenated its text with the following marker during serialization.

Continuation paragraphs resolve to their owning item for Tab/Shift+Tab. Enter can split a continuation into the head of a new item; remaining continuation content and children move with its suffix. Backspace/Delete joins adjacent text segments. Shift+Enter in an item head creates a continuation paragraph, while Shift+Enter within that paragraph adds a line break. All destinations go through the existing selection/history adapter. The task-item factory no longer inserts a literal space after the checkbox: parser-rendered tasks have no such text node, and the extra space changed subsequent insertion and undo offsets.

An empty continuation has no Markdown content until the user types. Its history bookmark records the missing wrapper's location, indentation and owner fingerprint. Exact-document restoration reconstructs that insertion boundary only when the owner still matches. This extends the existing empty-paragraph history mechanism without adding placeholder characters to saved Markdown. An empty prefix left by splitting a continuation is removed when it has no remaining content.

Stable list-wrapper edits continue through the source projection, retaining surrounding source spelling, blank separators and unused/interleaved footnote definitions. Replacements that change the top-level block structure still use the adapter's broader serialization path; arbitrary structural source preservation is a separate open scope.

## Typedown comparison

The local reference checkout was verified at `a1baeae39041b63a4950e5504e80fda650761d71`. This is static source comparison, not observation of the installed application.

| Reference | Relevant design and local decision |
| --- | --- |
| [inputCtrl.js](https://github.com/byxiaozhi/Typedown/blob/a1baeae39041b63a4950e5504e80fda650761d71/Dev/Typedown.Editor/src/components/Muya/lib/contentState/inputCtrl.js) | Reconciles a previously selected model range when input spans blocks. Our DOM projection must explicitly remove the selected item structure before ordinary insertion; relying on native merging left an empty parent around the retained subtree. |
| [backspaceCtrl.js](https://github.com/byxiaozhi/Typedown/blob/a1baeae39041b63a4950e5504e80fda650761d71/Dev/Typedown.Editor/src/components/Muya/lib/contentState/backspaceCtrl.js) | Distinguishes first/only items, previous items and container boundaries. Our implementation likewise separates promotion, root unlisting and text joining, with explicit resulting selection. |
| [deleteCtrl.js](https://github.com/byxiaozhi/Typedown/blob/a1baeae39041b63a4950e5504e80fda650761d71/Dev/Typedown.Editor/src/components/Muya/lib/contentState/deleteCtrl.js) | Joins adjacent text blocks and removes redundant containers while recording the join offset. Shared list operations preserve that offset before serialization and history capture. |
| [tabCtrl.js](https://github.com/byxiaozhi/Typedown/blob/a1baeae39041b63a4950e5504e80fda650761d71/Dev/Typedown.Editor/src/components/Muya/lib/contentState/tabCtrl.js) | Resolves paragraph/list-item/list ancestry and retains following children during promotion. Our continuation paragraphs now resolve the same ownership relation instead of requiring the immediate editable leaf to be an `li`. |

The core moves affected DOM fragments and retains unrelated nodes. Whole-document parsing and adapter work remain as described in [the previous performance review](editor-code-core-review.md); this batch makes no new latency or native performance claim.

## Verification

The structural suite expands from 34 to 68 explicit cases, adding 34 list cases. It uses browser key events, independent selection observations, a subsequent `X` insertion, undo/redo and write/read/write source checks. Cases include task state, ordered markers, descendants, Unicode, reversed ranges, quoted lists, continuation indentation, empty insertion boundaries and exact surrounding source. Ordinary replacement is tested through key events as well as the existing next-insertion path.

The first 17 new cases all failed against the previous implementation through the Typora adapter, with discrepancies in content, structure or history. Those results are retained in `artifacts/editor-list-before.json` and `.log` in the main worktree. Further reproducers for ordinary range replacement are in `artifacts/editor-list-expanded-before.json` and `.log`. These counts describe captured regressions, not remaining failures.

| Check | Typora adapter | Obsidian adapter |
| --- | --- | --- |
| Structural cases | 68 passed | 68 passed |
| New list cases without `beforeinput` | 34 passed | 34 passed |
| Code cases | 40 passed | 40 passed |
| Selection assertions | 50 passed | 50 passed |
| Syntax cases | 24 passed | 24 passed |
| Source projection/lifecycle checks | 27 passed | 27 passed |
| Browser smoke assertions | 748 passed | 752 passed |
| Parser assertions | 425 passed | 372 passed |
| Core unit, harness controls, input, commands and async checks | Passed | Passed |
| Broad validation with `SKIP_UWP_BUILD=1` | Exit 0 | Exit 0 |
| Native editing and package rebuild | Not run | Not run |

The scope above is accepted for browser integration. Broad output is in `artifacts/editor-list-validation.log` in each worktree. Complete structural observations are in `artifacts/editor-structure/replay-normal.json`; the 34-case fallback results are in `artifacts/editor-structure/replay-fallback.json` and `artifacts/editor-list-fallback.log`. The runner supports `EDITOR_STRUCTURE_BEFOREINPUT=0` to suppress the event. The final fallback run also asserts that both mode controls exist and each requested mode is actually entered. All 34 previous fixture expectations were retained unchanged.

Both shared modules have SHA-256 `b3de90edc8dea9511f4ef98792e2c4234082e44d59d878b7c82dffbc6d9b69a0`. The current resource tokens are `assets-5f92911e765634f62cc9b051` (Typora) and `assets-40d241c1ad35692691e156a3` (Obsidian). Previously built distributions have not been updated by this batch.

## Remaining scope

Ranges spanning different list depths, continuation-to-item boundaries, multiple list containers or mixed code/table/paragraph structures still need explicit handling. Multi-item indentation, joins across existing child subtrees and cross-structure paste are also open. The broader plan retains arbitrary structural source mapping, direct footnote-definition editing, inline source/display transitions, remaining commands and independent editable views.

No installed-reference interaction, real Windows IME or native EdgeHTML editing result is claimed by this browser batch. Packaging and on-device results must be recorded separately if run.
