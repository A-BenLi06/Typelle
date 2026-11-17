# ZenMD UWP native host

This Windows 10 UWP host packages the editor under `www/` and opens `ms-appx-web:///www/index.html` in the EdgeHTML WebView. It supplies native file pickers, transactional document saves, recent-file binding, attachment access, clipboard, sharing, external links, and printing.

Build configuration and explicit signing setup are documented in [UWP build environment](../docs/uwp-build-environment.md). Product identity and the public three-component version come from `product.json`; physical package/assembly versions append `.0` (`0.2.11` → `0.2.11.0`). Automatic iteration increments only the final public component. Generate metadata before the completed-source commit to include any automatic version advance; generate `release-metadata.js`/JSON and editor asset tokens before compiling. The MSBuild project verifies these inputs before it builds.

The public name is ZenMD UWP. `MarkdownStudio.Uwp` remains the native namespace, executable, and package identity to preserve update compatibility. Keep the existing publisher and use the matching signing identity. Changing the app family, publisher, or signing trust creates a migration problem and is not part of a display-name change.

The project declares x86, x64, ARM, and ARM64 platforms, targeting Windows SDK 10.0.10586.0 with package minimum 10.0.10240.0. Product acceptance is scoped to Windows 10 22H2 until another device/version is actually verified. VS2015 supports the first three architecture builds here; ARM64 needs a newer UWP workload and cannot be claimed from the VS2015 build alone.

Use `node tools/uwp-build-plan.mjs --preflight` to inspect the machine. For a signed selected candidate, configure the certificate, set `UWP_PLATFORMS` and `UWP_CONFIGURATIONS`, and run `node tests/run-validation.mjs --release`. Strict release validation rejects skipped targets, unsigned delivery, stale metadata, stale resources, and incomplete requested matrices. It archives only fresh packages produced under the current run's unique output directories.

See [Release and support](../docs/release-and-support.md) for upgrade, recovery, rollback, acceptance, and support requirements. Package installation and hash verification alone do not prove the editor works on a user's device.
