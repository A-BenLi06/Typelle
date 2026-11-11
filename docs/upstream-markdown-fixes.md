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

Sandbox-extension findings remain the next implementation scope. Broader regression results are recorded in the batch walkthrough.
