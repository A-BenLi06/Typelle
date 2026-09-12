# -*- coding: utf-8 -*-
"""Deploy www assets with per-deploy versioned filenames.

EdgeHTML WebView caches ms-appx-web content so aggressively that even
query-string tokens can serve stale assets across process restarts.
Versioned FILENAMES make each deploy a brand-new URL: zero ambiguity.
"""
import glob
import os
import re
import subprocess
import shutil
import time

root = r"C:\Users\ben_l\Documents\Coding\obsidian-uwp"
appx = os.path.join(root, "uwp", "MarkdownStudio.Uwp", "bin", "x64", "Debug", "AppX", "www")

stamp = str(int(time.time()))

with open(os.path.join(root, "index.html"), encoding="utf-8") as f:
    main_html = f.read()

# versioned filenames for the two mutable assets
shutil.copy(os.path.join(root, "app.js"), os.path.join(appx, "app." + stamp + ".js"))
shutil.copy(os.path.join(root, "styles.css"), os.path.join(appx, "styles." + stamp + ".css"))

main_html = main_html.replace("./app.js?v=", "./app." + stamp + ".js?")
main_html = main_html.replace("./styles.css?v=", "./styles." + stamp + ".css?")

with open(os.path.join(appx, "main.html"), "w", encoding="utf-8", newline="\n") as f:
    f.write(main_html)

# remove previous stamped copies (keep base names for tooling)
for pattern in ("app.*.js", "styles.*.css"):
    for old in glob.glob(os.path.join(appx, pattern)):
        if stamp not in os.path.basename(old):
            os.remove(old)

print("deployed stamp", stamp)
print("www:", sorted(os.listdir(appx)))

subprocess.run(["powershell", "-NoProfile", "-Command",
    "Get-Process -Name MarkdownStudio.Uwp -ErrorAction SilentlyContinue | Stop-Process -Force; "
    "Start-Sleep -Seconds 2; "
    "explorer.exe 'shell:AppsFolder\\MarkdownStudio.Uwp_br028s3c2nkdt!App'; "
    "Start-Sleep -Seconds 7"], check=False)
print("relaunched")
