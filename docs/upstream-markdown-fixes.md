# Upstream Markdown fixes

This report tracks fixes to the [2026-11-11 sample audit](upstream-markdown-audit.md). The original audit remains historical evidence; broad golden-profile differences are not treated as a single defect list.

## Parser and inline source integrity

Paragraph fallback consumes its first unrecognized line and uses the real fence/reference recognizers for subsequent interruption. Definition lines already consumed by the definition pass remain boundaries. Invalid prefixes therefore remain editable text instead of trapping the parser in a loop.

Link/image payloads are parsed before entity markup is introduced. Attributes decode Markdown escapes and entities once; serialization escapes title quotes and backslashes without replacing their content. Empty link destinations remain empty. Reference-definition preservation trims separator newlines without removing significant trailing code spaces. Paragraph-wide inline parsing now allows code spans across soft lines while retaining the products' existing soft-break preferences. Emphasis delimiters cannot enclose leading/trailing whitespace.

Validation in both adapters:

- All 11 previously timed-out inputs now complete the corpus evaluation with zero errors. Other golden-profile and serialization differences in these full documents remain separately recorded.
- All seven focused reproductions pass initial HTML, exact loading/no-op source, render stability and serialization idempotence. The seventh adds the original CommonMark 506 escaped link title.
- Existing parser regression passes: 425 assertions in the Typora adapter and 372 in the Obsidian adapter.
- Resource tokens regenerated; product adapters retain their UI and settings. Shared core unchanged in this batch.

Evidence per repository: `artifacts/upstream-markdown/runs/parser-fix/results.json`, `runs/parser-repros-fixed/results.json` and `parser-regression-fix.log`. Tests use Chromium; no native EdgeHTML or IME claim is made by this batch.

## Editing boundaries and history

Core 1.6.0 removes empty inline ancestors created by Range splitting and splices structural replacements between unchanged block identities. Empty insertion paragraphs can remain view boundaries without owning source. Reordered blocks or replacements crossing unowned definition text retain the definition-aware fallback. A structural splice invalidates and rebuilds its projection even if the Markdown is unchanged, so the next character preserves the original terminal newline.

Adjacent top-level lists now have separate parser/source intervals. Indenting the Sandbox unordered list therefore retains the following ordered list's separator and three-space indentation. The previous empty-link fix also makes task toggles retain unrelated empty destinations.

History idle starts at actual input and flushes pending source before capturing a checkpoint. Pending DOM edits cannot overwrite an earlier source snapshot's caret. In the Typora adapter, Enter at a formatted source boundary first restores its semantic position, and history restoration retains the rendered inline boundary until a new input gesture. The cooldown reset runs before the key handler, so it cannot erase the boundary just restored by undo.

All ten upstream interaction cases pass in both adapters, including full source, independent selection, insertion probes, history and mode changes. The strike fixture explicitly records rendered offset 0 versus raw-source offset 2; it no longer skips the Typora Enter operation. Evidence: `artifacts/upstream-markdown/runs/editing-final/editing.json` and `editing-final.log`. The runner also supports `UPSTREAM_EDIT_CASE` and `UPSTREAM_RUN`, with invalid selectors rejected.

The performance regression now accepts equivalent block replacements and empty insertion boundaries, checks projection disposal, and preserves all auxiliary-content rejection controls. Its 29 lifecycle/work checks pass. Smoke expectations now retain title quotes; title normalization for DOM attributes is separate from escaping Markdown delimiters, avoiding double escaping in reference edits.

Broader regression results are recorded in the batch walkthrough. The following batch addresses the Sandbox extensions and the empty-link regression found by the complete corpus rerun.

## Sandbox extensions and source-bearing empty links

Both adapters use the same display-math boundary rules for top-level and quoted blocks. Opening or closing `$$` can share a line with TeX. Unclosed content-bearing openers remain ordinary text; the existing standalone unclosed-block behavior is retained. The block-interruption predicate calls the same collector used to consume the block.

Single-character custom task markers such as `[?]` render as checked tasks. Their marker metadata survives serialization and edits to adjacent tasks, including uppercase `[X]`. Clearing a custom task produces `[ ]`; the original custom marker is retained while that rendered checkbox remains in the document. Multi-character `[todo]` stays text.

Inline `^[...]` footnotes keep their raw Markdown body on the reference. A generated body has a collision-free anchor, renders Markdown and is omitted from explicit footnote-definition serialization. Code spans, escaped brackets and escaped footnote prefixes are handled before HTML token transformations. The existing footnote popover edits the inline source; its identifier field is disabled because an inline note has no explicit label. Apply/remove reparses the generated section, and undo/redo restores the corresponding source. Generated bodies are read-only; their references provide the editing entry point.

The first complete rerun exposed a Core 1.6.0 regression: a paragraph containing only an empty link was treated as a source-neutral insertion boundary. Core 1.6.1 restricts that optimization to bare lineboxes and preserves pre-existing empty inline elements during a paragraph split. Link serialization also keeps an explicitly empty label rather than substituting `link`. CommonMark 484 and 487 extend the minimized suite to nine fixtures.

`node tests/run-sandbox-extensions.mjs` checks rendering, exact no-op source, forced serialization and idempotence, actual checkbox/footnote pointer input, popover keyboard submission, outside-source preservation and undo/redo. The empty-link split also checks the independent caret and next insertion. The test fixes the viewport to 1280 by 900 and verifies each pointer target is unobscured; an initial Obsidian-adapter click in the default narrow viewport did not hit the checkbox and was not a product-state failure.

Evidence for this batch is retained under `artifacts/upstream-markdown/`: `sandbox-extensions.json`, `runs/final-repros/results.json`, `runs/final-editing/editing.json`, `final-core.log`, `final-parser.log` and the final corpus report described below. All browser checks use Chromium. Native EdgeHTML, Windows IME and packaging were not exercised in this batch.

## Final verification

Each adapter executed all 917 pinned cases using the final working-tree assets shown below. The nine minimized regressions, ten upstream interaction replays, seven Sandbox document feature checks and 77 extension/source-preservation checks pass in each adapter. Core transaction, 50 selection, 29 projection lifecycle/work checks and corpus harness negative controls also pass. Existing parser regressions pass 425 assertions in Typora and 372 in Obsidian.

| Adapter | Asset identity |
| --- | --- |
| Typora | `assets-776206480f30e2bbe1d4618b` |
| Obsidian | `assets-da1d777039ad0cc23b642ac2` |

The following columns count successful checks; HTML is matched / compared. The corpus comparator still exits nonzero for the remaining HTML and forced-serialization differences.

| Adapter / suite | Cases | HTML | Exact load | Exact no-op | Stable render after serialization | Stable serialization | Errors |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Typora / commonmark | 652 | 300 / 652 | 652 | 652 | 596 | 621 | 0 |
| Typora / obsidian | 21 | N/A | 21 | 21 | 21 | 21 | 0 |
| Typora / gfm | 30 | 7 / 30 | 30 | 30 | 27 | 28 | 0 |
| Typora / markdownit | 212 | 68 / 212 | 212 | 212 | 194 | 205 | 0 |
| Typora / pandoc | 2 | N/A | 2 | 2 | 1 | 2 | 0 |
| Obsidian / commonmark | 652 | 335 / 652 | 652 | 652 | 598 | 621 | 0 |
| Obsidian / obsidian | 21 | N/A | 21 | 21 | 21 | 21 | 0 |
| Obsidian / gfm | 30 | 8 / 30 | 30 | 30 | 27 | 28 | 0 |
| Obsidian / markdownit | 212 | 77 / 212 | 212 | 212 | 195 | 205 | 0 |
| Obsidian / pandoc | 2 | N/A | 2 | 2 | 1 | 2 | 0 |

All 11 former timeouts are gone, and all 917 cases preserve their source during loading and an unchanged write/read cycle. All 21 Sandbox documents retain stable rendering and serialization. The original audit remains available for before/after comparison.

Remaining HTML differences mix product profiles, extension markup and parser limitations; they are not a defect count or a conformance score. Forced-serialization instability is reported separately and remains unaccepted behavior to investigate, even when an ordinary unchanged editing cycle preserves the source. This batch fixes the concrete audit reproductions and the empty-link regression; it does not claim complete CommonMark, GFM or Pandoc compatibility.

Final evidence per repository: `runs/final-full/results.json` (full inputs, expected/actual output and metrics), `runs/final-documents/documents.json` (7 features and math screenshot), `runs/final-editing/editing.json` (10 operations), `runs/final-repros/results.json` (9 reproductions), `sandbox-extensions.json` (77 checks), `final-core.log`, `final-parser.log` and `final-harness.log`, all under `artifacts/upstream-markdown/`. `runs/fixed-full/` retains the intermediate complete rerun that exposed the empty-link regression.
