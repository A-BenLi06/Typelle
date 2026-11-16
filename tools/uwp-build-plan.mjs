import childProcess from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const defaultConfigurations = ["Debug", "Release"];
export const defaultPlatforms = ["x86", "x64", "ARM", "ARM64"];

function selectedValues(value, defaults, label) {
  if (value === undefined) return defaults.slice();
  const requested = value.split(",").map((item) => item.trim());
  if (!requested.length || requested.some((item) => !item)) throw new Error(label + " must not contain empty targets.");
  return [...new Set(requested.map((item) => {
    const match = defaults.find((candidate) => candidate.toLowerCase() === item.toLowerCase());
    if (!match) throw new Error("Unknown " + label + " target: " + item);
    return match;
  }))];
}

export function getBuildRequest(env = process.env, args = process.argv.slice(2)) {
  const unknown = args.filter((arg) => !["--release", "--preflight"].includes(arg));
  if (unknown.length) throw new Error("Unknown validation arguments: " + unknown.join(", "));
  const release = args.includes("--release");
  const configurations = selectedValues(env.UWP_CONFIGURATIONS, release ? ["Release"] : defaultConfigurations, "configuration");
  const platforms = selectedValues(env.UWP_PLATFORMS, defaultPlatforms, "platform");
  const skip = env.SKIP_UWP_BUILD === "1";
  if (skip && args.includes("--preflight")) throw new Error("Toolchain preflight requires package targets; remove SKIP_UWP_BUILD.");
  const allowMissing = env.UWP_ALLOW_MISSING_TARGETS === "1";
  if (release && (skip || allowMissing)) throw new Error("Release validation requires every requested package target; SKIP_UWP_BUILD and UWP_ALLOW_MISSING_TARGETS cannot be enabled.");
  if (release && configurations.some((configuration) => configuration !== "Release")) throw new Error("Release validation accepts only the Release configuration.");
  return { release, configurations, platforms, skip, allowMissing, preflightOnly: args.includes("--preflight") };
}

function isFile(filePath, io) {
  try { return io.statSync(filePath).isFile(); } catch { return false; }
}

function readDirectories(directory, io) {
  try { return io.readdirSync(directory, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name); } catch { return []; }
}

export function discoverMsbuildCandidates(env = process.env, io = fs, run = childProcess.spawnSync) {
  const candidates = [];
  const add = (candidate) => {
    if (candidate && !candidates.some((item) => item.toLowerCase() === candidate.toLowerCase())) candidates.push(candidate);
  };
  const programRoots = [...new Set([env["ProgramFiles(x86)"], env.ProgramFiles].filter(Boolean))];
  for (const programRoot of programRoots) {
    const vswhere = path.join(programRoot, "Microsoft Visual Studio", "Installer", "vswhere.exe");
    if (isFile(vswhere, io)) {
      const result = run(vswhere, ["-all", "-products", "*", "-format", "json", "-utf8"], { encoding: "utf8", windowsHide: true });
      if (result.status !== 0) throw new Error("vswhere failed: " + (result.stderr || result.error?.message || result.status));
      let instances;
      try { instances = JSON.parse(result.stdout.replace(/^\uFEFF/, "")); } catch { throw new Error("vswhere returned invalid JSON."); }
      instances.sort((left, right) => String(right.installationVersion).localeCompare(String(left.installationVersion), undefined, { numeric: true }));
      for (const instance of instances) {
        add(path.join(instance.installationPath, "MSBuild", "Current", "Bin", "MSBuild.exe"));
        add(path.join(instance.installationPath, "MSBuild", "15.0", "Bin", "MSBuild.exe"));
      }
    }
  }
  if (env.VSINSTALLDIR) add(path.join(env.VSINSTALLDIR, "MSBuild", "Current", "Bin", "MSBuild.exe"));
  for (const directory of (env.PATH || env.Path || "").split(path.delimiter).filter(Boolean)) add(path.join(directory.replace(/^"|"$/g, ""), "MSBuild.exe"));
  for (const programRoot of programRoots) add(path.join(programRoot, "MSBuild", "14.0", "Bin", "MSBuild.exe"));
  return candidates.filter((candidate) => isFile(candidate, io));
}

export function inspectMsbuild(msbuild, io = fs) {
  const normalized = msbuild.replace(/\\/g, "/");
  const match = normalized.match(/^(.*\/MSBuild)\/(Current|\d+(?:\.\d+)*)\/Bin(?:\/amd64)?\/MSBuild\.exe$/i);
  if (!match) return { msbuild, available: isFile(msbuild, io), windowsXamlTarget: "", visualStudioVersion: "", legacy: false };
  const targetRoot = path.join(match[1], "Microsoft", "WindowsXaml");
  const versions = readDirectories(targetRoot, io).filter((version) => /^v\d+(?:\.\d+)*$/i.test(version))
    .sort((left, right) => right.localeCompare(left, undefined, { numeric: true }));
  const version = versions.find((candidate) => isFile(path.join(targetRoot, candidate, "Microsoft.Windows.UI.Xaml.CSharp.targets"), io)) || "";
  return {
    msbuild,
    available: isFile(msbuild, io),
    windowsXamlTarget: version ? path.join(targetRoot, version, "Microsoft.Windows.UI.Xaml.CSharp.targets") : "",
    visualStudioVersion: version.replace(/^v/i, ""),
    legacy: /^14(?:\.|$)/.test(match[2]),
  };
}

function extraArguments(value, label) {
  if (!value) return [];
  if (value.trim().startsWith("[")) {
    let args;
    try { args = JSON.parse(value); } catch { throw new Error(label + " must be a JSON array of strings."); }
    if (!Array.isArray(args) || args.some((item) => typeof item !== "string")) throw new Error(label + " must be a JSON array of strings.");
    return args;
  }
  return value.trim().split(/\s+/);
}

export function resolveBuildPlan(platform, candidates, env = process.env, io = fs) {
  const arm64 = platform === "ARM64";
  const key = arm64 && env.UWP_ARM64_MSBUILD ? "UWP_ARM64_MSBUILD" : "UWP_MSBUILD";
  const explicit = env[key];
  const inspected = (explicit ? [explicit] : candidates).map((candidate) => inspectMsbuild(candidate, io));
  // Prefer the legacy toolchain for the project's project.json restore/SDK path when it is installed.
  if (!explicit && !arm64) inspected.sort((left, right) => Number(right.legacy) - Number(left.legacy));
  const supported = inspected.find((candidate) => candidate.available && candidate.windowsXamlTarget && (!arm64 || !candidate.legacy));
  if (!supported) return {
    platform,
    skipReason: explicit
      ? key + " does not identify a usable " + platform + " UWP toolchain: " + explicit
      : "No MSBuild with UWP WindowsXaml targets was discovered for " + platform + ". Install the UWP workload/required Windows SDK or configure " + key + ".",
    candidates: inspected,
  };
  return {
    ...supported,
    platform,
    args: ["/p:VisualStudioVersion=" + supported.visualStudioVersion].concat(extraArguments(env[key + "_ARGS"], key + "_ARGS")),
  };
}

export function requireSigningConfiguration(env = process.env, release = false, io = fs) {
  if (String(env.AppxPackageSigningEnabled).toLowerCase() === "false") {
    if (release) throw new Error("Release validation requires signed packages.");
    return;
  }
  const thumbprint = env.PackageCertificateThumbprint || env.UWP_SIGNING_CERTIFICATE_THUMBPRINT;
  const keyFile = env.PackageCertificateKeyFile || env.UWP_SIGNING_CERTIFICATE_KEY_FILE;
  if (!thumbprint && !keyFile) throw new Error("Set UWP_SIGNING_CERTIFICATE_THUMBPRINT or UWP_SIGNING_CERTIFICATE_KEY_FILE for package signing. See docs/uwp-build-environment.md.");
  if (keyFile && !isFile(keyFile, io)) throw new Error("The configured signing certificate file does not exist.");
}


export function isRequestedPackageArtifact(relativePath, configuration, platforms) {
  const relative = relativePath.replace(/\\/g, "/");
  return platforms.some((platform) => {
    if (relative.startsWith("Dependencies/" + platform + "/")) return /\.appx$/i.test(relative);
    if (relative.includes("/") || !/\.(appxbundle|appxsym|cer)$/i.test(relative)) return false;
    const suffix = "_" + platform + (configuration === "Debug" ? "_Debug" : "");
    return relative.replace(/\.[^.]+$/, "").toLowerCase().endsWith(suffix.toLowerCase());
  });
}

export function assertBuildAvailability(request, plans) {
  const missing = plans.filter((plan) => plan.skipReason);
  if (missing.length && !request.allowMissing) throw new Error("Required UWP targets unavailable: " + missing.map((plan) => plan.platform).join(", ") + ". " + missing.map((plan) => plan.skipReason).join(" ") + " Use UWP_ALLOW_MISSING_TARGETS=1 only for a diagnostic partial run.");
  if (plans.every((plan) => plan.skipReason)) throw new Error("No requested UWP package target can be built.");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const request = getBuildRequest();
    if (request.skip) throw new Error("Toolchain preflight requires package targets; remove SKIP_UWP_BUILD.");
    const candidates = discoverMsbuildCandidates();
    const plans = request.platforms.map((platform) => resolveBuildPlan(platform, candidates));
    console.log(JSON.stringify({ checkedAt: new Date().toISOString(), ready: plans.every((plan) => !plan.skipReason), request, candidates, plans }, null, 2));
    assertBuildAvailability(request, plans);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
