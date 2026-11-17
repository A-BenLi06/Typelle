# ZenMD UWP release and support

## Product scope and channel

ZenMD UWP is an independent single-document offline Markdown editor. The product configuration is `product.json`; the current channel is preview. It does not import Obsidian vault state, execute third-party plugins, or promise native Word layout fidelity. Obsidian UWP remains a separate experimental workspace and must not be offered as stable storage for a user's only knowledge vault.

Stable approval requires evidence below. A passing automated suite or a new product name does not supply missing installation, upgrade, device, export-viewer, or recovery evidence. Record actual results and open limitations in the root walkthrough.

## Identity and build provenance

The package identity `MarkdownStudio.Uwp` and publisher `CN=MarkdownStudio` are retained to preserve the installed app family and its application data. Only display branding changes. The public version starts at `0.2.0`, represented physically as UWP package `0.2.0.0`, which is higher than the earlier `0.1.0.0` builds. Use the same authorized publisher certificate/trust chain for an upgrade; do not uninstall first.

`node tools/release-metadata.mjs --write` derives browser/native version information and a source/resource record from configuration. It automatically increments only the final public version component when the canonical packaged-source digest changes (`0.2.0` → `0.2.1` → … → `0.2.11`); it never carries into the middle component. Migrating the old four-component public record establishes the `0.2.0` baseline without an extra bump. Repeated metadata timestamp/revision stamping, rebuilds, token-only changes, and unshipped documentation/test changes do not advance the version. If the patch reaches the UWP numeric limit, generation fails rather than rolling over.

The public UI, release notes, and distribution ZIP names use the three-component version. Native manifests, assembly versions, AppPackages folders, and bundle filenames append `.0`; for example, public `0.2.11` maps to physical package `0.2.11.0`. Generated manifests and installer verification record both `version` and `packageVersion` to prevent the two formats being confused. Run metadata generation before committing a completed source iteration so its automatic product/native version changes are included; after that commit, regenerate the clean-source provenance without advancing the version. Then `node tools/update-editor-version.mjs --write` updates every versioned editor reference and `version.txt`. `SOURCE_DATE_EPOCH`, when supplied, is the build timestamp in UTC seconds and supports reproducible metadata generation.

Formal `--release` validation requires metadata generated from the current clean source commit and verifies selected signed architectures. Each target gets a unique `AppxPackageDir` under the current validation run. Every packaged editor asset, metadata file, core file, and bundled vendor file is compared with the source bytes before hashing and archiving. Source/resource hashes normalize UTF-8 text line endings and generated asset-query tokens so a normal Git checkout has the same source identity; binary images/fonts remain byte-exact. The separate package audit compares actual packaged bytes with the checkout. Previous ZIPs and architecture outputs are never evidence for the current build.

## Fresh-device acceptance

On a Windows 10 22H2 device, use only synthetic or independently backed-up documents:

1. Extract the candidate ZIP and run its `Install.ps1 -VerifyOnly`. Confirm the public version, separately labeled UWP package version, channel, source revision, UTC build time, resource identity, publisher, and architecture match the handoff record.
2. Install with the configured certificate trust. Launch from Start, open an existing Markdown file through Explorer, save edits, close, reopen, and compare the bytes. Cancel a save picker and induce an inaccessible destination; the editor must retain the modified draft and show the failure.
3. Insert clipboard/drop images; save, reopen, Save As, and move/share the resulting document and required attachment folder. Confirm every image remains visible. Repeat relative-image opening with denied access and restore access without losing Markdown.
4. Export standalone HTML and plain text, then open them outside the app with networking disabled. Print/PDF on the intended target. Check a document with CJK text, code, tables, formulas, and diagrams; document viewer differences rather than promising identical layouts.
5. Navigate settings, help, dialogs, cancellation, and return to the original editor selection using only a keyboard. Check screen-reader labels and focus movement on the actual device.
6. Restart the app with an unsaved draft, exercise backup export/import and local recovery, and verify the saved Markdown remains independently usable after app data is cleared on a test account.

## Upgrade and recovery acceptance

1. Install the prior trusted 0.1.0.0 package in a test account. Create a saved document, a changed recovery draft, settings, and a recent-file entry. Export an independent document backup.
2. Close the app, install the higher-version candidate using `Add-AppxPackage` or the supplied installer, and keep the existing app family. Verify the saved file, settings, draft, and recent-file access. Reject an upgrade that silently replaces user source with the welcome sample.
3. Test a package installation failure and confirm the prior installation still starts with its data. Test save failure, app termination, and next-launch draft recovery separately.
4. Keep the original Markdown/attachments and an independent backup before any rollback. Windows normally rejects installing a lower package version over a higher version. Prefer a forward fix with a higher version. Do not instruct users to uninstall as a routine rollback: uninstall/reset can remove recovery drafts and settings.
5. For an unavoidable clean reinstall on a test account, restore the saved Markdown and attachments from the independent backup and explicitly verify recovery. Local autosave cannot recover data after application storage is cleared.

## Feedback and maintenance

Use Help and About in the installed app. Diagnostics include the product/channel/version, source revision and dirty status, UTC build time, resource identity, runtime, current binding, and recovery status. Reproduction reports should include Windows build, architecture, exact steps, expected/actual behavior, and a small document with personal content removed.

A public support destination is configuration (`supportUrl`), not a guessed repository or email. Until a real destination is configured and monitored, distribution stays controlled and feedback goes through the delivery maintainer. Review bundled dependency notices and license completeness before external redistribution. Do not mark the channel stable until the acceptance evidence and maintenance contact are complete.
