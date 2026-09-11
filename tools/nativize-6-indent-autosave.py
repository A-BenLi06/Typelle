# -*- coding: utf-8 -*-
"""Nativize pass 6: indent commands in menu, autosave preference."""
import io

# 1. app.js menubar entries + settings wiring
p = "app.js"
s = io.open(p, encoding="utf-8").read()

old = '      { command: "quote" }, { command: "bullet" }, { command: "ordered" }, { command: "task" }, { command: "toggleTaskStatus" }, null,'
assert old in s, 'menubar anchor'
new = '      { command: "task" }, { command: "toggleTaskStatus" }, { command: "indentLines" }, { command: "outdentLines" }, null,'
s = s.replace(old, new)

old2 = '  var settingsThemeDark = document.getElementById("settingsThemeDark");'
assert old2 in s
new2 = old2 + '\n  var settingsAutosave = document.getElementById("settingsAutosave");'
s = s.replace(old2, new2)

old3 = "    settingsSourceLineNumbers.checked = Boolean(state.settings.sourceLineNumbers);"
assert old3 in s
new3 = old3 + "\n    settingsAutosave.checked = state.settings.autosave !== false;"
s = s.replace(old3, new3)

old4 = """    settingsThemeLight.addEventListener("click", function () { setTheme("light"); });
    settingsThemeDark.addEventListener("click", function () { setTheme("dark"); });"""
assert old4 in s
new4 = old4 + """
    settingsAutosave.addEventListener("change", function () {
      updateSetting("autosave", settingsAutosave.checked);
    });"""
s = s.replace(old4, new4)

io.open(p, "w", encoding="utf-8", newline="\n").write(s)
print("app.js wired")

# 2. index.html autosave row
p = "index.html"
s = io.open(p, encoding="utf-8").read()
old5 = '        <div class="settings-section">Markdown</div>'
assert old5 in s
new5 = """        <div class="settings-section">\u4fdd\u5b58</div>
        <label class="settings-check">
          <input id="settingsAutosave" type="checkbox" />
          <span>\u81ea\u52a8\u4fdd\u5b58\uff08\u5173\u95ed\u540e\u4ec5\u4f7f\u7528 Ctrl+S \u4fdd\u5b58\uff09</span>
        </label>
        <div class="settings-section">Markdown</div>"""
s = s.replace(old5, new5, 1)
io.open(p, "w", encoding="utf-8", newline="\n").write(s)
print("index.html autosave row added")
