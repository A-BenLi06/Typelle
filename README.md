# Typelle

Typelle is an offline Markdown writing app for Windows 10. It edits one document at a time and uses the Plume editing engine. Open a file, write, keep images with the document, and share the finished work.

The current channel is **preview**. See the device and maintenance checks for stable releases in [Release and support](docs/release-and-support.md). ZIPs bearing earlier product names are historical local builds.

## Use the editor

Open `index.html` locally, or serve this directory with `python -m http.server 4173 --bind 127.0.0.1` and visit `http://127.0.0.1:4173/`. The browser version supports Markdown editing and downloads; Windows file binding, native pickers, sharing, and printing use the UWP host.

- Write, source/split, and reading views; visual Markdown editing, search/replace, outline, code highlighting, offline math and diagrams.
- Native open, save, and Save As with explicit completion/error handling; recent documents, recovery draft, and document backup import/export.
- Images, standalone HTML, plain text, and printing/PDF. Help in the installed app explains actual portability and export limits.
- Keyboard shortcuts, focus mode, configurable typography, and accessible modal navigation.

A recovery draft is stored in application data. It supplements the Markdown file and does not replace independent backups. Keep important documents and attachments in a location you back up. See the in-app Help for save, image, recovery, and export guidance.

## Build and verify

The repository has two product development branches.

| Product | Branch | Working checkout |
| --- | --- | --- |
| Typelle | `master` | `obsidian-uwp` |
| Obsidian UWP Experimental | `obsidian-uwp` | `obsidian-uwp-wt` |

Make app UI, adapter, and packaging changes on the product's branch. Use `tools/sync-editor-core.mjs --target <other-checkout>` to verify the shared Plume package, and add `--write` for intentional Core updates. Merged topics can be recorded with archive tags. Use detached validation checkouts and their packages as evidence for the source revision in their release metadata.

The native host is `uwp/MarkdownStudio.Uwp.sln`. Typelle retains the package name and publisher used by ZenMD UWP so a correctly signed higher-version package can upgrade an existing installation and keep its app data. Display branding and the three-component public version come from `product.json`. Public versions start at `0.2.0`; each changed packaged-source iteration increments only the last component (`0.2.1`, `0.2.2`, …, `0.2.11`). The middle component stays `2`. UWP requires four numeric components, so the physical package and assembly version append `.0` (public `0.2.11` becomes package `0.2.11.0`).

Read [UWP build environment](docs/uwp-build-environment.md) before building. Signing requires an explicitly configured publisher certificate. No private key or machine-specific certificate identity is committed.

```powershell
node tools/release-metadata.mjs --write
node tools/update-editor-version.mjs --write
node tests/run-release-metadata.mjs
node tests/run-uwp-build-plan.mjs
node tests/run-distribution-version.mjs
$env:SKIP_UWP_BUILD = '1'
node tests/run-validation.mjs
```

`release-metadata.mjs --write` automatically advances the last public component when packaged source changes; repeated timestamp/revision stamping, rebuilds, and asset-token updates keep that version. Run it before committing a completed source iteration so its automatic version and native manifest changes are included. After the source commit, regenerate the clean-source metadata and resource tokens, select exactly the delivery architectures, remove the skip flag, and run `node tests/run-validation.mjs --release` for a signed candidate. This is package validation, not stable release approval. Every selected architecture must build. The current machine has VS2015 UWP tools for x86/x64/ARM; ARM64 requires a compatible newer UWP workload. Architecture support is established by a successful build and device acceptance, not by a project configuration entry.

`release-metadata.json` and its browser companion carry the public version, separate UWP package version, channel, source revision, working-change status, UTC build time, and source/resource hashes. Fresh per-run package output and byte-for-byte source checks prevent old bundles from entering a new distribution. A generated artifact manifest records ZIP/package hashes.

## Reuse and contribute

Plume is a self-contained package in `shared/editor-core`, with its own API, manifest, example, and unit checks. Typelle and the experimental Obsidian UWP workspace each hold a complete copy. Product persistence, file access, UI, and release policy remain adapter responsibilities. See [Core independence](docs/core-independence.md).

Use `node tools/sync-editor-core.mjs` to verify synchronized package copies and `--write` when intentionally updating the shared package. See [Editor acceptance workflow](docs/editor-acceptance-workflow.md) for targeted checks.

Third-party attributions and distribution checks are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). For a reproducible issue, provide the About diagnostics, Windows version, steps, and a minimal document with private content removed. The maintainer's configured support URL, when available, is exposed in the installed app; no unverified contact destination is invented.

Help → Open-source licenses provides offline access to the bundled licenses, including Mermaid's transitive notices and DOMPurify's terms. About identifies Typelle and the Plume engine and includes publisher and platform information, version copying, and support report export. These screens follow the selected interface language. License documents retain their original wording.

After changing bundled notices or dependency manifests, run `node tools/build-third-party-notices.mjs --write` to regenerate the offline viewer. Builds verify the generated text against its source files. Run `npm ci` and `npm run lint` for the pinned JavaScript checks.
