# -*- coding: utf-8 -*-
"""Deploy www assets into the dev-deployed AppX and relaunch the app."""
import os
import subprocess
import shutil

root = r"C:\Users\ben_l\Documents\Coding\obsidian-uwp"
appx = os.path.join(root, "uwp", "MarkdownStudio.Uwp", "bin", "x64", "Debug", "AppX", "www")

for name in ("index.html", "app.js", "styles.css"):
    shutil.copy(os.path.join(root, name), os.path.join(appx, name if name != "index.html" else "main.html"))

print("deployed:", os.listdir(appx))

subprocess.run(["powershell", "-NoProfile", "-Command",
    "Get-Process -Name MarkdownStudio.Uwp -ErrorAction SilentlyContinue | Stop-Process -Force; "
    "Start-Sleep -Seconds 2; "
    "explorer.exe 'shell:AppsFolder\\MarkdownStudio.Uwp_br028s3c2nkdt!App'; "
    "Start-Sleep -Seconds 7"], check=False)
print("relaunched")
