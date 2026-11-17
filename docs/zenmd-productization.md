# ZenMD UWP productization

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
| Language | Automatic spellcheck follows the system locale; explicit document language applies to source, rendered editor and HTML export. The interface still contains existing Chinese and English labels. |
| Accessibility | Modal keyboard focus stays within the top dialog; Escape closes only that dialog. Nested dialogs and source selection restore to their invoking context. Background app content is hidden from accessibility navigation while modal. |
| Help and support | Offline user guide covers saving, images, exports, backups, upgrades and recovery. About keeps diagnostics behind a disclosure. Exported support reports omit document text/names/paths/recent-file tokens. A support URL is configuration. |
| Release assembly | Fresh per-run/per-architecture build outputs, explicit signing, complete requested targets and comparison of actual package assets prevent old local ZIPs from representing current source. Third-party notices match bundled dependencies. |
| Core reuse | Each product vendors a complete standalone Editor Core package. Loading/editing/IME/commit/disposal isolation is tested without either product's globals, storage or native bridge. |

## Verification and delivery limits

The focused checks are `tests/run-productization.mjs`, `tests/run-document-images.mjs`, `tests/run-file-lifecycle.mjs`, `tests/run-core-independence.mjs`, `tests/run-release-metadata.mjs`, the build-plan regression, parser regression and browser smoke. They exercise the real page; the file/image browser suites simulate only the Windows picker/provider boundary. Screenshots are written to a temporary directory outside source. The Browser plugin is unavailable, so UI checks use the repository's existing Chromium/CDP runner without new browser dependencies.

Actual command results, native evidence and remaining checks are recorded with machine timestamps in [the walkthrough](../WALKTHROUGH.md). The separate [release and support process](release-and-support.md) defines fresh-device, retained-data upgrade, failed update, exported-viewer, Windows input/accessibility and independent recovery acceptance.

The current version is a preview. The machine can compile Debug x64 and produce an unsigned diagnostic bundle. A formal signed release needs an explicit authorized signing configuration; ARM64 also needs a compatible UWP toolchain. These are delivery constraints, not evidence that installation, upgrade, PDF/Word viewing, screen-reader use or failure recovery have passed. Historical ZIPs are not regenerated signed ZenMD distributions.

ZenMD's single-document backup does not include other files or folders. Obsidian's current-note backup is likewise not a vault backup. Neither localStorage snapshots nor successful core editing tests establish whole-vault data safety.
