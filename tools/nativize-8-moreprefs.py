# -*- coding: utf-8 -*-
"""Nativize pass 8: code-fence line-number toggle + indent size preference."""
import io

p = "app.js"
s = io.open(p, encoding="utf-8").read()

# 1. element vars
anchor = '  var settingsSyntaxSub = document.getElementById("settingsSyntaxSub");'
assert anchor in s
s = s.replace(anchor, anchor + """
  var settingsCodeLineNumbers = document.getElementById("settingsCodeLineNumbers");
  var settingsIndentSize = document.getElementById("settingsIndentSize");""")

# 2. normalizeSettings: two new keys
old = """      syntaxSuperscript: settings.syntaxSuperscript === true,
      syntaxSubscript: settings.syntaxSubscript === true,
      sourceLineNumbers: settings.sourceLineNumbers === true,
      autosave: settings.autosave !== false,"""
assert old in s
new = """      syntaxSuperscript: settings.syntaxSuperscript === true,
      syntaxSubscript: settings.syntaxSubscript === true,
      sourceLineNumbers: settings.sourceLineNumbers === true,
      codeLineNumbers: settings.codeLineNumbers !== false,
      indentSize: clampNumber(settings.indentSize, 2, 8, 2),
      autosave: settings.autosave !== false,"""
s = s.replace(old, new)

# 3. updateSettingsControls
old = "    settingsSourceLineNumbers.checked = Boolean(state.settings.sourceLineNumbers);"
assert old in s
new = old + """
    settingsCodeLineNumbers.checked = Boolean(state.settings.codeLineNumbers);
    settingsIndentSize.value = String(state.settings.indentSize);"""
s = s.replace(old, new)

# 4. bindEvents listeners
old = """    settingsSourceLineNumbers.addEventListener("change", function () {
      updateSetting("sourceLineNumbers", settingsSourceLineNumbers.checked);
    });"""
assert old in s
new = old + """
    settingsCodeLineNumbers.addEventListener("change", function () {
      updateSetting("codeLineNumbers", settingsCodeLineNumbers.checked);
    });
    settingsIndentSize.addEventListener("change", function () {
      updateSetting("indentSize", Number(settingsIndentSize.value));
    });"""
s = s.replace(old, new)

# 5. applyInlineContentMetrics: mirror tab-size + code line number class
old = """    preview.style.fontSize = fontSize + "px";
    preview.style.width = "auto";
    preview.style.maxWidth = Math.min(lineWidth, skinCap) + "px";
    input.style.fontSize = Math.max(12, fontSize - 2) + "px";"""
assert old in s
new = """    preview.style.fontSize = fontSize + "px";
    preview.style.width = "auto";
    preview.style.maxWidth = Math.min(lineWidth, skinCap) + "px";
    preview.classList.toggle("hide-code-line-no", !(state.settings && state.settings.codeLineNumbers));
    input.style.fontSize = Math.max(12, fontSize - 2) + "px";
    input.style.tabSize = String(state.settings.indentSize || 2);"""
s = s.replace(old, new)

io.open(p, "w", encoding="utf-8", newline="\n").write(s)
print("app.js moreprefs done")

# 6. index.html: two new controls in the editor page
p = "index.html"
s = io.open(p, encoding="utf-8").read()
old = """            <label class="settings-check">
              <input id="settingsSourceLineNumbers" type="checkbox" />
              <span>源代码模式显示行号</span>
            </label>"""
assert old in s
new = old + """
            <label class="settings-row">
              <span>代码块行号</span>
              <div class="mode-switch" role="group" aria-label="代码块行号">
                <button id="settingsCodeLineNumbers" class="segmented" type="button">显示</button>
                <button id="settingsCodeLineNumbersOff" class="segmented" type="button">隐藏</button>
              </div>
              <output></output>
            </label>
            <label class="settings-row">
              <span>默认缩进</span>
              <select id="settingsIndentSize" aria-label="默认缩进">
                <option value="2">2 空格</option>
                <option value="4">4 空格</option>
                <option value="8">8 空格</option>
              </select>
              <output></output>
            </label>"""
s = s.replace(old, new)
io.open(p, "w", encoding="utf-8", newline="\n").write(s)
print("index.html moreprefs done")
