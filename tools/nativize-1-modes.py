# -*- coding: utf-8 -*-
"""Nativize pass 1: split mode -> source mode (fullscreen textarea)."""
import io

# 1. app.js
p = "app.js"
s = io.open(p, encoding="utf-8").read()
n = 0

repl_app = [
    ('{ mode: "write" }, { mode: "split" }, { mode: "read" }, null,',
     '{ mode: "write" }, { mode: "source" }, { mode: "read" }, null,'),
    ('label.textContent = entry.mode === "write" ? "Write mode" : (entry.mode === "split" ? "Split mode" : "Read mode");',
     'label.textContent = entry.mode === "write" ? "\u7f16\u8f91\u6a21\u5f0f" : (entry.mode === "source" ? "\u6e90\u4ee3\u7801\u6a21\u5f0f" : "\u53ea\u8bfb\u6a21\u5f0f");'),
    ('if (state.syncLock || state.mode !== "split") return;',
     'if (state.syncLock || state.mode !== "source") return;'),
    ('state.mode = stored.mode || "write";',
     'state.mode = stored.mode === "split" ? "source" : (stored.mode || "write");'),
]
for old, new in repl_app:
    if old in s:
        s = s.replace(old, new)
        n += 1
io.open(p, "w", encoding="utf-8", newline="\n").write(s)
print("app.js:", n, "replacements")

# 2. index.html
p = "index.html"
s = io.open(p, encoding="utf-8").read()
n = 0
repl_html = [
    ('<button class="segmented active" data-mode="write" title="Write">Write</button>',
     '<button class="segmented active" data-mode="write" title="\u7f16\u8f91\u6a21\u5f0f">\u7f16\u8f91</button>'),
    ('<button class="segmented" data-mode="split" title="Split">Split</button>',
     '<button class="segmented" data-mode="source" title="\u6e90\u4ee3\u7801\u6a21\u5f0f">\u6e90\u4ee3\u7801</button>'),
    ('<button class="segmented" data-mode="read" title="Read">Read</button>',
     '<button class="segmented" data-mode="read" title="\u53ea\u8bfb\u6a21\u5f0f">\u53ea\u8bfb</button>'),
]
for old, new in repl_html:
    if old in s:
        s = s.replace(old, new)
        n += 1
io.open(p, "w", encoding="utf-8", newline="\n").write(s)
print("index.html:", n, "replacements")
