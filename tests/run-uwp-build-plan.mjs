import assert from "node:assert/strict";
import childProcess from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { assertBuildAvailability, discoverMsbuildCandidates, getBuildRequest, inspectMsbuild, isRequestedPackageArtifact, requireSigningConfiguration, resolveBuildPlan } from "../tools/uwp-build-plan.mjs";

let assertions = 0;
function check(actual, expected, message) { assert.deepEqual(actual, expected, message); assertions += 1; }
function rejects(action, pattern) { assert.throws(action, pattern); assertions += 1; }
const files = new Set();
const directories = new Map();
const normalize = (value) => value.replace(/\\/g, "/").toLowerCase();
const io = {
  statSync(filePath) {
    if (!files.has(normalize(filePath))) throw new Error("Missing fixture");
    return { isFile: () => true };
  },
  readdirSync(directory) { return (directories.get(normalize(directory)) || []).map((name) => ({ name, isDirectory: () => true })); },
};
function toolchain(base, version, targets) {
  const exe = path.join(base, "MSBuild", version, "Bin", "MSBuild.exe");
  files.add(normalize(exe));
  const targetRoot = path.join(base, "MSBuild", "Microsoft", "WindowsXaml");
  directories.set(normalize(targetRoot), targets.map((target) => "v" + target));
  for (const target of targets) files.add(normalize(path.join(targetRoot, "v" + target, "Microsoft.Windows.UI.Xaml.CSharp.targets")));
  return exe;
}
const legacy = toolchain("C:/Fixture/Legacy", "14.0", ["14.0"]);
const modern = toolchain("D:/Custom Location/Enterprise", "Current", ["16.0", "17.0"]);
const incomplete = toolchain("D:/Custom Location/BuildTools", "Current", []);
check(inspectMsbuild(modern, io).visualStudioVersion, "17.0", "Newest installed XAML target is selected independently of install directory naming");
check(resolveBuildPlan("x64", [modern, legacy], {}, io).msbuild, legacy, "Legacy restore path remains preferred when installed");
check(resolveBuildPlan("x86", [modern], {}, io).msbuild, modern, "Non-ARM64 platforms can use a discovered modern installation");
check(resolveBuildPlan("ARM64", [legacy, modern], {}, io).msbuild, modern, "ARM64 skips MSBuild 14");
check(Boolean(resolveBuildPlan("ARM64", [legacy, incomplete], {}, io).skipReason), true, "Executable without XAML workload is insufficient");
check(Boolean(resolveBuildPlan("x64", [legacy], { UWP_MSBUILD: "D:/Missing.exe" }, io).skipReason), true, "Invalid explicit override does not silently fall back");
check(resolveBuildPlan("x64", [legacy], { UWP_MSBUILD: modern }, io).msbuild, modern, "Generic override applies to non-ARM64 targets");
check(resolveBuildPlan("ARM64", [legacy], { UWP_MSBUILD: legacy, UWP_ARM64_MSBUILD: modern }, io).msbuild, modern, "ARM64-specific override takes precedence");
check(resolveBuildPlan("x64", [], { UWP_MSBUILD: modern, UWP_MSBUILD_ARGS: '["/p:Extra=has spaces"]' }, io).args, ["/p:VisualStudioVersion=17.0", "/p:Extra=has spaces"], "Structured extra arguments preserve spaces");
rejects(() => resolveBuildPlan("x64", [], { UWP_MSBUILD: modern, UWP_MSBUILD_ARGS: "[false]" }, io), /JSON array of strings/);
const vswhere = path.join("C:/Programs", "Microsoft Visual Studio", "Installer", "vswhere.exe");
files.add(normalize(vswhere));
let discoveryCalls = 0;
const discovered = discoverMsbuildCandidates({ ProgramFiles: "C:/Programs" }, io, (command, args) => {
  check(command, vswhere, "vswhere uses the configured ProgramFiles root");
  check(args.includes("*"), true, "All Visual Studio editions can be discovered");
  discoveryCalls += 1;
  return { status: 0, stdout: JSON.stringify([{ installationVersion: "17.0", installationPath: "D:/Custom Location/Enterprise" }]) };
});
check(discoveryCalls, 1);
check(discovered, [modern], "Discovery supports arbitrary install paths and editions");
rejects(() => discoverMsbuildCandidates({ ProgramFiles: "C:/Programs" }, io, () => ({ status: 1, stderr: "fixture failure" })), /vswhere failed/);
rejects(() => discoverMsbuildCandidates({ ProgramFiles: "C:/Programs" }, io, () => ({ status: 0, stdout: "invalid" })), /invalid JSON/);
check(getBuildRequest({}, ["--release"]).configurations, ["Release"]);
check(getBuildRequest({ UWP_PLATFORMS: "X64,x64,arm" }, []).platforms, ["x64", "ARM"]);
rejects(() => getBuildRequest({ UWP_PLATFORMS: "x64," }, []), /empty targets/);
rejects(() => getBuildRequest({ UWP_PLATFORMS: "mips" }, []), /Unknown platform/);
rejects(() => getBuildRequest({ UWP_CONFIGURATIONS: "" }, []), /empty targets/);
rejects(() => getBuildRequest({ SKIP_UWP_BUILD: "1" }, ["--release"]), /requires every requested/);
rejects(() => getBuildRequest({ UWP_ALLOW_MISSING_TARGETS: "1" }, ["--release"]), /requires every requested/);
rejects(() => getBuildRequest({ UWP_CONFIGURATIONS: "Debug" }, ["--release"]), /configuration/);
rejects(() => getBuildRequest({}, ["--typo"]), /Unknown validation/);
const partial = [{ platform: "x64", msbuild: modern }, { platform: "ARM64", skipReason: "No workload" }];
rejects(() => assertBuildAvailability(getBuildRequest({}, []), partial), /Required UWP targets unavailable: ARM64/);
assertBuildAvailability(getBuildRequest({ UWP_ALLOW_MISSING_TARGETS: "1" }, []), partial); assertions += 1;
rejects(() => assertBuildAvailability(getBuildRequest({ UWP_ALLOW_MISSING_TARGETS: "1" }, []), [partial[1]]), /No requested UWP/);
rejects(() => requireSigningConfiguration({}, false, io), /SIGNING_CERTIFICATE/);
requireSigningConfiguration({ UWP_SIGNING_CERTIFICATE_THUMBPRINT: "fixture-store-identity" }, true, io); assertions += 1;
rejects(() => requireSigningConfiguration({ AppxPackageSigningEnabled: "false" }, true, io), /requires signed packages/);
requireSigningConfiguration({ AppxPackageSigningEnabled: "false" }, false, io); assertions += 1;
rejects(() => requireSigningConfiguration({ UWP_SIGNING_CERTIFICATE_KEY_FILE: "D:/Missing.pfx" }, false, io), /does not exist/);
check(isRequestedPackageArtifact("Studio_0.1.0.0_ARM.appxbundle", "Release", ["ARM"]), true);
check(isRequestedPackageArtifact("Studio_0.1.0.0_ARM64.appxbundle", "Release", ["ARM"]), false, "Stale ARM64 packages cannot enter an ARM-only release");
check(isRequestedPackageArtifact("Studio_0.1.0.0_x64_Debug.appxbundle", "Release", ["x64"]), false, "Debug bundles cannot enter Release metadata");
check(isRequestedPackageArtifact("Studio_0.1.0.0_x86.appxbundle", "Release", ["x64"]), false, "Previously built unrequested platforms are excluded");
check(isRequestedPackageArtifact("Dependencies/x64/Framework.appx", "Release", ["x64"]), true);
check(isRequestedPackageArtifact("Dependencies/ARM64/Framework.appx", "Release", ["ARM"]), false);
rejects(() => getBuildRequest({ SKIP_UWP_BUILD: "1" }, ["--preflight"]), /preflight requires package/);
const workspaceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
for (const environment of [{ SKIP_UWP_BUILD: "1" }, { UWP_ALLOW_MISSING_TARGETS: "1" }, { UWP_PLATFORMS: "mips" }]) {
  const result = childProcess.spawnSync(process.execPath, ["tests/run-validation.mjs", "--release"], {
    cwd: workspaceRoot, encoding: "utf8", windowsHide: true,
    env: { ...process.env, SKIP_UWP_BUILD: "0", UWP_ALLOW_MISSING_TARGETS: "0", UWP_PLATFORMS: "x64", UWP_CONFIGURATIONS: "Release", ...environment },
  });
  check(result.status, 1, "Invalid release configuration must make the real validation entry point fail");
  check((result.stdout || "").includes("Verify acceptance harness"), false, "Rejected release settings fail before unrelated checks");
}
console.log("UWP build-plan regression passed: " + assertions + " assertions.");
