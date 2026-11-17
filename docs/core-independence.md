# Independent product cores

ZenMD UWP is the offline single-document writing application. Obsidian UWP is an experimental vault workspace. Their release decisions, native file lifecycles, storage keys, parser adapters, UI and support boundaries are separate. Installing or upgrading one product must not read, replace or migrate the other product's application storage.

Both applications vendor the complete [Editor Core package](../shared/editor-core/README.md). Each copy is independently loadable with CommonJS or browser scripts and needs no other product installation, application singleton, localStorage or native bridge. Pure code-edit planning works without a DOM; visual selection/editing APIs require the caller's DOM root. Core is an editing library, not an assurance of either product's disk persistence, backup completeness or vault compatibility.

The package's version and file hashes define its API and implementation identity. `tools/sync-editor-core.mjs` verifies or updates all standalone package files between the authorized repositories; it does not synchronize product adapters or data. Identical vendored copies avoid accidental parser/input divergence while allowing each product to package and release on its own acceptance schedule. New product-specific document services belong outside `shared/editor-core`.

`node tests/run-core-independence.mjs` copies only the package to a temporary directory, loads it without product code in CommonJS and a browser-style VM, exercises pure edits, and verifies that separate product adapters do not share document, composition, commit or disposal state. `node tests/run-editor-core-unit.mjs` checks transaction/source-projection behavior. Run the product's additional editor and file-lifecycle checks for any affected adapter; these standalone tests cannot establish complete UWP or vault data safety.

The package is currently private and has no established redistribution license. Reuse inside this project and local consumers is supported; registry publication requires an explicit licensing decision.
