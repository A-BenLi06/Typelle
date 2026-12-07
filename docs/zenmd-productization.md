# ZenMD UWP productization

> Historical record of the ZenMD UWP preview. See [Release and support](release-and-support.md) for Typelle.

ZenMD UWP is the final name of the former Typora Markdown Studio application. Its delivery scope is offline, single-document Markdown writing on Windows. Obsidian UWP remains a separate experimental vault application; this work does not certify its vault persistence, whole-vault backup, switching, trash restoration or migration safety.

## Implemented product behavior

| Area | Result |
| --- | --- |
| Identity | ZenMD window, Start tile, loading screen, About, exports and documentation. Product configuration supplies version/channel; generated metadata supplies source revision, UTC build time and resource identity. |
| Upgrade continuity | Existing package Name/Publisher, storage key, native bridge contract and backup schema remain compatible. Display branding changes without creating a second app family. |
| Images | Embedded bytes by default; authorized native documents can write collision-safe images into a sibling assets folder before inserting the link. Local-image preview hydration retains original Markdown references. |
| Portability | Save As, HTML, document backup and sharing resolve available local images into embedded bytes. Missing/inaccessible images block portable output with an error. Remote image URLs continue to depend on their servers. |
| Portable copy history | A successful Save As that embeds local images starts history in the new portable copy. Undo cannot resurrect paths relative to the old file's folder. Plain Save As, canceled saves and failures retain history. This boundary is explained in Help and the save status. |
| Recovery | Imported document backups remain unsaved until a file save completes. That requirement survives draft recovery and prevents silent dismissal. Image recovery bytes travel with the local draft. |
| Export promises | Word export is explicitly Word-compatible HTML in a `.doc` container, with a compatibility notice. It does not claim native `.docx` or equation/layout fidelity. Incomplete native exports report failure. |
| Language | Interface language is configurable between English, Simplified Chinese, and system language. Automatic spellcheck follows the system locale; explicit document language applies to source, rendered editor and HTML export. |
| Accessibility | Modal keyboard focus stays within the top dialog; Escape closes only that dialog. Nested dialogs and source selection restore to their invoking context. Background app content is hidden from accessibility navigation while modal. |
| Help and support | Offline user guide covers saving, images, exports, backups, upgrades and recovery. About keeps diagnostics behind a disclosure. Exported support reports omit document text/names/paths/recent-file tokens. A support URL is configuration. |
| Release assembly | Fresh per-run/per-architecture build outputs, explicit signing, complete requested targets and comparison of actual package assets prevent old local ZIPs from representing current source. Third-party notices match bundled dependencies. |
| Core reuse | Each product vendors a complete standalone Editor Core package. Loading/editing/IME/commit/disposal isolation is tested without either product's globals, storage or native bridge. |

## Verification and delivery limits

The focused checks are `tests/run-productization.mjs`, `tests/run-document-images.mjs`, `tests/run-file-lifecycle.mjs`, `tests/run-core-independence.mjs`, `tests/run-release-metadata.mjs`, the build-plan regression, parser regression and browser smoke. They exercise the real page; the file/image browser suites simulate only the Windows picker/provider boundary. Screenshots are written to a temporary directory outside source. The Browser plugin is unavailable, so UI checks use the repository's existing Chromium/CDP runner without new browser dependencies.

### Observed acceptance on 2026-11-17

The source implementation is committed as `a6d6ca1`. UI checks used the real `/index.html` on a local ephemeral HTTP server at 1280×800 and 800×640. The flow was open Settings from the source editor, navigate by keyboard, close back to the original selection, open nested Help/About, change document language, cancel the compatibility export, restore/restart a document backup, and attempt an incomplete native export.

| UI check | Result |
| --- | --- |
| Page identity | PASS — ZenMD UWP title and intended index route |
| Meaningful screen | PASS — menus and document editor rendered |
| Framework/error overlay | PASS — none; this application does not use a frontend framework |
| Console health | PASS — no relevant application errors in the focused flow |
| Screenshots | PASS — Settings and Help captured; Help fits both window sizes |
| Interaction | PASS — focus trap/restoration, nested Escape, locale parity, export cancellation/incompletion, support-report privacy and restart recovery |

The broad `SKIP_UWP_BUILD=1 node tests/run-validation.mjs` completed with exit 0: harness controls, release identity, build policy, file transactions, commands, core, highlighting/selection/input, 185 code policies, 68 structural cases, 226 visual code cases, 9 fallback code cases, 207 source code cases, deferred-source checks, 29 projection lifecycle checks, syntax/history, async rendering, native-host source checks, smoke (751 assertions) and parser (425 assertions). The focused image/productization/standalone suites also passed on the final frozen implementation and are now included in the validation entry point. Package builds were explicitly skipped in that broad run; the separately audited native build below supplies its own evidence.

An actual unsigned Debug x64 bundle built successfully. The audit compared 86 editor/core/vendor/metadata/notices files, six branding images and the managed entrypoint against current inputs. A source change during an earlier probe caused byte verification to reject that probe, as intended. The verified resource digest was `f76cdabbd681d595f087cb4d5eea3ea7c5a508b8f7a5207bdc311e5b93173e35`; managed entrypoint SHA-256 was `f4af783b7cb7af25008009ba7e3021e8af4b9b3975e93b9c04a0704c4580d1bf`.

The native launch self-test completed at `2026-11-17T06:25:18Z` (`+00:00`) in the actual EdgeHTML host. Editor readiness, image byte round-trip, collision-safe names, MIME extension normalization, completed Markdown disk write, rejected outside-folder access and unchanged user document all passed. The GUID-scoped test folder and test MRU token were removed, and the app was relaunched without test arguments. The retained private package-data backup and reports are under ignored `artifacts/`.

Native diagnostics initially targeted a stale loose `AppX/entrypoint/MarkdownStudio.Uwp.exe`; refreshing the correct managed assembly from the audited build resolved it. The root executable is the CoreCLR launcher and intentionally has a different hash. Asset-only deployment does not deploy native code. The existing Windows development registration remains version 0.1 and can still supply its old OS caption, so this is **not** installed-branding or retained-data upgrade acceptance. Signed-package fresh installation/upgrade, actual folder-picker consent/failure, Word/PDF receiver output and screen-reader/Windows IME acceptance remain separate checks. Obsidian's source/controlled browser checks do not certify real-vault safety.

Actual command results, native evidence and remaining checks are recorded with machine timestamps in [the walkthrough](../WALKTHROUGH.md). The separate [release and support process](release-and-support.md) defines fresh-device, retained-data upgrade, failed update, exported-viewer, Windows input/accessibility and independent recovery acceptance.

The current version is a preview. The machine can compile Debug x64 and produce an unsigned diagnostic bundle. A formal signed release needs an explicit authorized signing configuration; ARM64 also needs a compatible UWP toolchain. These are delivery constraints, not evidence that installation, upgrade, PDF/Word viewing, screen-reader use or failure recovery have passed. Historical ZIPs are not regenerated signed ZenMD distributions.

ZenMD's single-document backup does not include other files or folders. Obsidian's current-note backup is likewise not a vault backup. Neither localStorage snapshots nor successful core editing tests establish whole-vault data safety.
