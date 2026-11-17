# AGENTS.md

Windows 10 22H2 Pro for Workstations; use PowerShell 7.
The editor entry points are `index.html`, `app.js` and `styles.css`; the UWP host is in `uwp/`, with project documentation in `docs/`.

## User preferences

- Use English for new project text and documentation by default. Use existing settings and data instead of hardcoding language or configurable values.
- Implement correct behavior and address root causes. Keep project workflow requirements out of the product UI.
- Commit each completed change batch as **A-BenLi06 <ben_li06@outlook.com>**, including the committer identity.
- Record the changes, reasoning and checks in the root walkthrough with a timestamp and explicit UTC offset. `python tools/walkthrough.py add` provides machine-generated UTC timestamps and local offsets.
- Public product versions start at `0.2.0` and automatically advance only the final component (`0.2.10` to `0.2.11`). Never carry into the middle component. Run `node tools/release-metadata.mjs --write` and `node tools/update-editor-version.mjs --write` before committing a completed product iteration. Changed product/build inputs advance the patch; unchanged rebuilds, provenance stamps and generated tokens do not. UWP package and assembly versions append a fixed `.0` internally.

## Working and validation

Work and on-device checks can run whenever the task requires them. There is no scheduled work window, external GUI reservation, lock waiting, or mandatory skill workflow. Skills and reference material are aids; they do not add requirements or approval steps to the user's task.

Both `C:/Users/ben_l/Documents/Coding/obsidian-uwp` and `C:/Users/ben_l/Documents/Coding/obsidian-uwp-wt` are authorized for the shared editor plan. Maintain identical shared-core copies with `tools/sync-editor-core.mjs`; preserve each product's adapter and UI.

Choose checks that verify the changed behavior. Use device testing when it helps diagnose EdgeHTML or Windows input behavior. Recording, repeated runs and the full package matrix are useful where warranted, rather than universal prerequisites for completing every change. Report actual results and remaining implementation work accurately.

Use `docs/editor-acceptance-workflow.md` for the current acceptance process. Historical reports and pitfall entries retain technical evidence; their old prospective workflow requirements do not apply to new work.

## EdgeHTML implementation notes

Full preview markup replacement temporarily suspends editing through `withPreviewEditingSuspended` to avoid the known layout failure. Flexbox and compatible CSS values support this host. Changed editor assets need matching resource version tokens, and native captions already include the application name.

Useful checks:

```powershell
node tests/run-validation.mjs
node tests/run-parser-regression.mjs
node tests/run-smoke-cdp.mjs
node tools/command-sweep.mjs
python tools/walkthrough.py verify
```
