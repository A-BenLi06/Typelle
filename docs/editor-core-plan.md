# Shared EdgeHTML editor implementation plan

The two products share input, selection, transaction and history mechanisms while retaining their existing parsers, EdgeHTML/UWP hosts and product-specific behavior. The current acceptance process is [editor-acceptance-workflow.md](editor-acceptance-workflow.md).

## Scope and current state

Both worktrees are authorized for shared-editor implementation and commits. The main worktree maintains the shared ES5 core; the sister worktree retains its Obsidian adapter and UI. Use the synchronization tool and hashes to keep the shared copies identical.

The initial harness, transaction, list/quote splitting, selection/history, composition lifecycle, syntax conversion and stable-block source preservation batches are implemented. Core 1.4.0 adds code editing, literal paste, multiline highlighting, paragraph/heading ranges and table cell breaks/navigation, with 40 code and 34 structural cases for both adapters. Source projections serialize affected blocks, guard generated footnote sections and dispose stale observers; untouched source and empty code lines survive mode changes. Core 1.5.0 adds sibling-item range deletion/typing/splitting, list joins/promotion and continuation editing, with 68 structural cases. The [list acceptance report](editor-list-acceptance.md) records its scope. The [code/core review and samples](editor-code-core-review.md), [implementation report](editor-core-implementation.md), [syntax/source report](editor-core-acceptance.md) and [structural report](editor-structure-acceptance.md) contain the checks actually run. Those results do not establish complete structural, multi-view or native-input coverage.

Reference material includes [Typedown/Muya source](https://github.com/byxiaozhi/Typedown/tree/a1baeae39041b63a4950e5504e80fda650761d71/Dev/Typedown.Editor/src/components/Muya/lib). Prior reference observations used Typora 1.14.9 and Obsidian 1.13.7. When resolving a new behavior difference, record the actual installed version and relevant settings rather than requiring those versions for every task.

Core 1.6.0 adds bounded source splices for structural replacements, projection rebinding for source-neutral empty boundaries and empty inline-wrapper cleanup. The adapters align history checkpoints with actual input and preserve adjacent list source intervals. The [upstream fixes report](upstream-markdown-fixes.md) records parser fixes and ten passing upstream interaction scenarios per adapter; it does not establish all remaining mixed-structure or native-input behavior.

## Shared architecture

- Markdown document state is authoritative; DOM is an editable projection. Preserve untouched source using validated block and editable-leaf intervals.
- Selection includes anchor, focus, direction and boundary ownership, with stable node identity and UTF-16 offsets. Handle line breaks, surrogate pairs and combining characters.
- The shared interface uses EditorCore.create with root, sourceAdapter, parserAdapter, profile and onCommit; expose dispatch, flush, snapshot and dispose.
- Documents own source, version and history; views own selection, scrolling and composition. Product behavior belongs in adapter configuration.
- Normalize events into editing intent, content changes, local rendering, selection restoration and history/save notification. Route Enter, deletion, indentation, conversion, paste and commands through one transaction path.
- Native input is read back from affected regions. beforeinput enhances the route; supported behavior also works when it is absent.
- Composition manages start/update/end, isComposing and key code 229. Candidate confirmation must not trigger Enter or Markdown shortcuts; cancellation must not normalize untouched source or mark it dirty.
- Saving, undo/redo, mode/document switching and suspension resolve pending input without competing timers or duplicate transactions.
- DOM/source mapping excludes decorations such as checkboxes, line numbers and renderer glyphs. Structural changes return an explicit selection destination.
- Local edits preserve stable editable leaves. Full preview markup replacement uses withPreviewEditingSuspended to retain EdgeHTML layout compatibility.
- Selection transitions follow input gestures and transaction identity. Deferred math/diagram results check live document, node and render version.
- History restores both content and selection. Structural operations, paste and a composition commit have coherent undo boundaries; source-marker visibility alone does not create history.
- Shared modules, manifests and asset-version tokens ship in the actual packages. Preserve supported CSS and native host behavior.

## User behavior contracts

Product-specific triggers and display behavior use existing settings and explicit expectations. Reference observations resolve differences where necessary.

| Scenario | Intended result |
| --- | --- |
| Headings | A lone # does not jump lines; a supported heading marker and space convert in place, and subsequent characters enter the heading body. |
| Lists and task markers | Conversion retains the current item, ordered start/delimiter and marker semantics. |
| Enter / Shift+Enter | Start, middle, end, empty and selected-content operations distinguish paragraphs, soft breaks, continuation and exit. Splitting an item preserves both text halves. |
| Nesting and deletion | Empty-item exit follows nesting depth; Backspace, Delete, Tab and Shift+Tab merge, split or adjust depth without losing surrounding content. |
| Code and tables | Fence creation enters the body; Enter retains current-line indentation, Shift+Enter inserts a literal newline, Tab/Shift+Tab use configured stops and preserve selection. Paste stays literal. Cell navigation, row extension and cell breaks retain the intended insertion and serialization. |
| Inline editing | Emphasis, code, links and math respond correctly to typing, clicking and arrow movement into/out of source display. Incomplete syntax stays editable. |
| IME and Unicode | Confirmation, cancellation, continuous input and language switching avoid duplicate commits and unintended newlines; Unicode text remains intact. |
| Complex Markdown | Quotes, callouts, footnotes, wiki links, images, frontmatter, raw HTML, math delimiters and nested syntax retain their existing rendering/preservation contracts. |
| Continuity | Immediate undo/redo, save, mode/document switching and background updates retain the correct content, selection and focus. |

## Remaining implementation batches

The [2026-11-11 upstream sample audit](upstream-markdown-audit.md) adds concrete follow-ups from 917 inputs per adapter. Prioritize parser progress on invalid fence/reference prefixes and no-op link-title corruption, then significant code whitespace, unrelated list/link rewrites, inline transition boundaries and history selection. Sandbox display math, custom tasks and inline footnotes are compatibility gaps to resolve against the intended supported profile. The audit changed no product code and does not mark these fixes complete.

| Batch | Work to finish | Focused acceptance examples |
| --- | --- | --- |
| Structural editing | Ranges across list depths/containers or continuation-to-item boundaries, multi-item indentation, joins across existing subtrees and mixed-structure/code selections | Forward/backward replacement across mixed lists/code/paragraphs; subtree-boundary joins and multi-item indentation; exact text, next insertion and history |
| Source preservation | Source mapping across structural replacements and direct edits to rendered footnote definitions | Edit one structure while retaining untouched separators, definitions and surrounding source; successive edits and save/reopen |
| Editing transitions | Inline source/display transitions; remaining commands and paste through transactions; replace legacy tag/line caret fallbacks and timers | Enter/leave formatted boundaries through keys and pointer gestures; unfinished markers; paste/command followed immediately by undo, save or mode switch |
| Independent views | Editable split-view selection, composition, document history and background updates | Two views of one document and different documents; switching during pending input; inactive-view refresh without focus theft or source overwrite |
| Host integration | Resolve relevant EdgeHTML, Windows input and file/resource lifecycle questions | Actual candidate confirmation/cancellation, installed-resource identity and save/reopen when the changed behavior needs those observations |

Add the relevant missing cases as each batch is implemented. Existing nearby passing suites are not evidence for unimplemented scenarios. The Obsidian legacy diagnostic's two remaining math/thematic-break trigger expectations need resolution; retain their nonzero result until the intended behavior is established.

## Acceptance and delivery

Follow the [current acceptance workflow](editor-acceptance-workflow.md): define the changed behavior, reproduce it, choose focused checks, verify text and actual insertion, resolve relevant failures and record a scoped decision. Use both adapters for shared changes. Run on-device or architecture checks when the change requires that evidence.

There is no night-only window, external GUI reservation, prescribed agent arrangement, mandatory recording or fixed universal repetition count. Acceptance reports distinguish passed, failed, not run, environment unavailable and unresolved expectations. Finishing a batch does not mark the entire plan complete.

Deliver the implementation, meaningful reusable cases, actual check results and remaining scope. Include package identities or visual evidence when relevant to the claim. Keep workflow requirements out of the product UI.

Commit completed batches as **A-BenLi06 <ben_li06@outlook.com>** for both author and committer. Record changes, reasoning and checks in the root walkthrough with machine-generated UTC and local offset.

Core 1.6.1 keeps source-bearing empty inline elements in paragraph projections. Split cleanup retains pre-existing empty inline nodes while removing empty wrappers created by the split. Empty-link source, paragraph splitting, caret, probe and undo are covered by the Sandbox extension regression.
