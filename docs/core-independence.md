# Plume in Typelle and Obsidian UWP

Typelle is the offline single-document writing application. Obsidian UWP is an experimental vault workspace. Each application manages its own releases, native file lifecycles, storage keys, parser adapters, UI and support. Installing or upgrading one product must not read, replace or migrate the other product's application storage.

Both applications vendor a complete copy of [Plume](../shared/editor-core/README.md). Each copy loads independently through CommonJS or browser scripts. Pure code-edit planning works without a DOM. Visual selection and editing APIs require the caller's DOM root. Disk persistence, backup and vault behavior depend on each application's own code and checks.

The package's version and file hashes define its API and implementation identity. `tools/sync-editor-core.mjs` verifies or updates all standalone package files between the authorized repositories; it does not synchronize product adapters or data. Identical vendored copies avoid accidental parser/input divergence while allowing each product to package and release on its own acceptance schedule. New product-specific document services belong outside `shared/editor-core`.

`node tests/run-core-independence.mjs` copies only the package to a temporary directory, loads it without product code in CommonJS and a browser-style VM, exercises pure edits, and verifies that separate product adapters do not share document, composition, commit or disposal state. `node tests/run-editor-core-unit.mjs` checks transaction/source-projection behavior. Run the product's additional editor and file-lifecycle checks for any affected adapter; these standalone tests cannot establish complete UWP or vault data safety.

The package is currently private and has no established redistribution license. Reuse inside this project and local consumers is supported; registry publication requires an explicit licensing decision.
