# -*- coding: utf-8 -*-
"""Deploy www assets with per-deploy versioned filenames.

EdgeHTML WebView caches ms-appx-web content so aggressively that even
query-string tokens can serve stale assets across process restarts
(PIT-012). app.js / styles.css / vendored katex files get versioned
FILENAMES, and katex.min.css is additionally INLINED into main.html:
the user-visible symptom was inline math styled but display math raw,
which points at the vendor stylesheet not applying; an inline <style>
block removes that dependency entirely.
"""
import glob
import os
import re
import subprocess
import shutil
import time
import argparse
import json
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--no-relaunch", action="store_true", help="Update loose assets without desktop automation")
options = parser.parse_args()
root = str(Path(__file__).resolve().parent.parent)
product = json.loads(Path(root, "product.json").read_text(encoding="utf-8"))
for validator in ("release-metadata.mjs", "update-editor-version.mjs"):
    subprocess.run(["node", str(Path(root, "tools", validator))], cwd=root, check=True)
appx = os.path.join(root, "uwp", "MarkdownStudio.Uwp", "bin", "x64", "Debug", "AppX", "www")
katex_vendor = os.path.join(root, "vendor", "katex")

stamp = str(int(time.time()))
Path(appx).mkdir(parents=True, exist_ok=True)
shutil.copytree(Path(root, "vendor"), Path(appx, "vendor"), dirs_exist_ok=True)
shutil.copytree(Path(root, "brand"), Path(appx, "brand"), dirs_exist_ok=True)
for name in ("release-metadata.js", "release-metadata.json", "THIRD_PARTY_NOTICES.md"):
    shutil.copy(Path(root, name), Path(appx, name))
shutil.copy(Path(root, "release-metadata.js"), Path(appx, "release-metadata." + stamp + ".js"))

with open(os.path.join(root, "index.html"), encoding="utf-8") as f:
    main_html = f.read()

# versioned filenames for the mutable assets
shutil.copy(os.path.join(root, "app.js"), os.path.join(appx, "app." + stamp + ".js"))
shutil.copy(os.path.join(root, "styles.css"), os.path.join(appx, "styles." + stamp + ".css"))
core_source = os.path.join(root, "shared", "editor-core")
core_target = os.path.join(appx, "shared", "editor-core")
shutil.copytree(core_source, core_target, dirs_exist_ok=True)
core_stamped_name = "editor-core." + stamp + ".js"
shutil.copy(os.path.join(core_source, "editor-core.js"), os.path.join(core_target, core_stamped_name))
shutil.copy(os.path.join(katex_vendor, "katex.min.css"), os.path.join(appx, "vendor", "katex", "katex." + stamp + ".min.css"))
shutil.copy(os.path.join(katex_vendor, "katex.min.js"), os.path.join(appx, "vendor", "katex", "katex." + stamp + ".min.js"))

main_html = main_html.replace("./app.js?v=", "./app." + stamp + ".js?")
main_html = main_html.replace("./release-metadata.js?v=", "./release-metadata." + stamp + ".js?")
main_html = main_html.replace("./shared/editor-core/editor-core.js?v=", "./shared/editor-core/" + core_stamped_name + "?")
main_html = main_html.replace("./styles.css?v=", "./styles." + stamp + ".css?")
main_html = main_html.replace("./vendor/katex/katex.min.js", "./vendor/katex/katex." + stamp + ".min.js")

# drop the external katex stylesheet link; it comes back inline below
main_html = re.sub(
    r'<link rel="stylesheet" href="\./vendor/katex/katex[^"]*" />',
    '<style>/* katex ' + stamp + ' */</style>',
    main_html,
    count=1,
)

# EdgeHTML truncates the MINIFIED single-line katex.min.css at ~248 rules
# (observed on-device: .katex-display / mfrac rules lost -> display math
# soup). The pretty-printed katex.full.css parses completely.
with open(os.path.join(katex_vendor, "katex.full.css"), encoding="utf-8") as f:
    katex_css = f.read()
# The CSS is inlined at the www ROOT, so its relative font URLs
# (fonts/KaTeX_*.woff2) would 404; retarget them at the vendored folder.
katex_css = katex_css.replace("url(fonts/", "url(vendor/katex/fonts/")

main_html = main_html.replace(
    "<style>/* katex " + stamp + " */</style>",
    "<style>/* katex " + stamp + " */\n" + katex_css + "\n</style>",
    1,
)

with open(os.path.join(appx, "main.html"), "w", encoding="utf-8", newline="\n") as f:
    f.write(main_html)
# The host navigates to index.html; MSBuild copies the project index.html
# (unversioned asset links) over it on every rebuild, so the stamped page
# must be written to BOTH entry points or the WebView keeps loading the
# unversioned (stale-cached) asset chain.
with open(os.path.join(appx, "index.html"), "w", encoding="utf-8", newline="\n") as f:
    f.write(main_html)
# The host appends ?v=<stamp> from this file (MainPage.BuildEditorUri), so each
# deploy busts the WebView's cached HTML instead of reusing the pinned copy.
with open(os.path.join(appx, "version.txt"), "w", encoding="ascii", newline="\n") as f:
    f.write(stamp + "\n")

# remove previous stamped copies (keep base names for tooling/packaging checks)
for pattern in ("app.*.js", "styles.*.css", "release-metadata.*.js"):
    for old in glob.glob(os.path.join(appx, pattern)):
        if stamp not in os.path.basename(old):
            os.remove(old)
for pattern in ("katex.*.min.css", "katex.*.min.js"):
    for old in glob.glob(os.path.join(appx, "vendor", "katex", pattern)):
        if stamp not in os.path.basename(old):
            os.remove(old)

print("deployed stamp", stamp)
print("katex inline bytes:", len(katex_css))

# highlight.js is vendored unversioned (content never changes per release);
# MSBuild also copies it via the vendor glob on rebuilds.
vendor_hl_dir = os.path.join(appx, "vendor", "highlight")
os.makedirs(vendor_hl_dir, exist_ok=True)
shutil.copy(
    os.path.join(root, "vendor", "highlight", "highlight.min.js"),
    os.path.join(vendor_hl_dir, "highlight.min.js"))

if not options.no_relaunch:
    launch_environment = dict(os.environ, ZENMD_PACKAGE_IDENTITY=product["packageIdentity"])
    subprocess.run(["pwsh", "-NoProfile", "-Command",
    "Import-Module Appx -UseWindowsPowerShell -WarningAction SilentlyContinue; "
    "$package = Get-AppxPackage -Name $env:ZENMD_PACKAGE_IDENTITY | Select-Object -First 1; "
    "if (-not $package) { throw 'The configured UWP package is not installed.' }; "
    "$targetExecutable = Join-Path $package.InstallLocation ($package.Name + '.exe'); "
    "Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $targetExecutable } | Stop-Process -Force; "
    "Start-Sleep -Seconds 2; "
    "explorer.exe ('shell:AppsFolder\\' + $package.PackageFamilyName + '!App'); "
    "Start-Sleep -Seconds 7"], env=launch_environment, check=True)
    print("relaunched")
