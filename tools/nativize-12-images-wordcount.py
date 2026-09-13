# -*- coding: utf-8 -*-
"""Nativize pass 12: images-insert + word-count preferences (Typora parity)."""
import io

# ---------- app.js ----------
p = "app.js"
s = io.open(p, encoding="utf-8").read()

anchor = '  var settingsFirstLineIndent = document.getElementById("settingsFirstLineIndent");'
assert anchor in s
s = s.replace(anchor, anchor + '\n  var settingsImageRefs = document.getElementById("settingsImageRefs");\n  var settingsAlwaysWordCount = document.getElementById("settingsAlwaysWordCount");')

old = "      firstLineIndent: settings.firstLineIndent === true,"
assert old in s
new = """      firstLineIndent: settings.firstLineIndent === true,
      imageRefs: settings.imageRefs === true,
      alwaysWordCount: settings.alwaysWordCount !== false,"""
s = s.replace(old, new)

old = "    settingsFirstLineIndent.checked = Boolean(state.settings.firstLineIndent);"
assert old in s
new = old + """
    settingsImageRefs.checked = Boolean(state.settings.imageRefs);
    settingsAlwaysWordCount.checked = Boolean(state.settings.alwaysWordCount);"""
s = s.replace(old, new)

old = """    settingsFirstLineIndent.addEventListener("change", function () {
      updateSetting("firstLineIndent", settingsFirstLineIndent.checked);
    });"""
assert old in s
new = old + """
    settingsImageRefs.addEventListener("change", function () {
      updateSetting("imageRefs", settingsImageRefs.checked);
    });
    settingsAlwaysWordCount.addEventListener("change", function () {
      updateSetting("alwaysWordCount", settingsAlwaysWordCount.checked);
    });"""
s = s.replace(old, new)

# real behavior: hide char/read-time when word count "always" is off
old = "    preview.classList.toggle(\"first-line-indent\", Boolean(state.settings && state.settings.firstLineIndent));"
assert old in s
new = old + '\n    var wc = document.getElementById("wordCount");\n    var cc = document.getElementById("charCount");\n    var rt = document.getElementById("readTime");\n    var statsOn = !(state.settings && state.settings.alwaysWordCount === false);\n    if (cc) cc.classList.toggle("hidden", !statsOn);\n    if (rt) rt.classList.toggle("hidden", !statsOn);'
s = s.replace(old, new)

io.open(p, "w", encoding="utf-8", newline="\n").write(s)
print("app.js pass12 done")

# ---------- index.html ----------
p = "index.html"
s = io.open(p, encoding="utf-8").read()

anchor = """            <label class="settings-check">
              <input id="settingsFirstLineIndent" type="checkbox" />
              <span>\u9996\u884c\u7f29\u8fdb\uff08\u6bb5\u843d\u9996\u884c\u7f29\u8fdb 2em\uff09</span>
            </label>"""
assert anchor in s, "first line indent row missing"
addition = anchor + """
            <label class="settings-check">
              <input id="settingsAlwaysWordCount" type="checkbox" checked />
              <span>\u663e\u793a\u5b57\u7b26\u6570\u4e0e\u9605\u8bfb\u65f6\u957f</span>
            </label>
            <label class="settings-check">
              <input id="settingsImageRefs" type="checkbox" />
              <span>\u7c98\u8d34/\u62d6\u5165\u56fe\u7247\u65f6\u4fdd\u7559\u6587\u4ef6\u540d\u5f15\u7528\uff08\u4e0d\u5185\u5d4c base64\uff09</span>
            </label>"""
s = s.replace(anchor, addition)

# nav label: add an Images-like section under Markdown via rename of Markdown group hint
io.open(p, "w", encoding="utf-8", newline="\n").write(s)
print("index.html pass12 done")
