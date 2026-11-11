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

Editing/source-boundary, history-selection and Sandbox-extension findings are the next implementation scopes.
