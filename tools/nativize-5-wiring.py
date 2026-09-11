# -*- coding: utf-8 -*-
"""Nativize pass 5: wire new settings, line gutter, theme buttons."""
import io

p = "app.js"
s = io.open(p, encoding="utf-8").read()

# 1. updateSettingsControls: new controls
old = """    settingsTypewriter.checked = Boolean(state.settings.typewriter);
    document.querySelectorAll("[data-ui-style]").forEach(function (button) {
      button.classList.toggle("active", button.getAttribute("data-ui-style") === state.uiStyle);
    });
  }"""
new = """    settingsTypewriter.checked = Boolean(state.settings.typewriter);
    settingsSourceLineNumbers.checked = Boolean(state.settings.sourceLineNumbers);
    settingsSyntaxSup.checked = Boolean(state.settings.syntaxSuperscript);
    settingsSyntaxSub.checked = Boolean(state.settings.syntaxSubscript);
    settingsThemeLight.classList.toggle("active", state.theme === "light");
    settingsThemeDark.classList.toggle("active", state.theme === "dark");
    updateLineGutter();
  }"""
assert old in s, "updateSettingsControls anchor"
s = s.replace(old, new)

# 2. bindEvents: new listeners
old = """    settingsTypewriter.addEventListener("change", function () {
      updateSetting("typewriter", settingsTypewriter.checked);
    });"""
new = """    settingsTypewriter.addEventListener("change", function () {
      updateSetting("typewriter", settingsTypewriter.checked);
    });
    settingsSourceLineNumbers.addEventListener("change", function () {
      updateSetting("sourceLineNumbers", settingsSourceLineNumbers.checked);
    });
    settingsSyntaxSup.addEventListener("change", function () {
      updateSetting("syntaxSuperscript", settingsSyntaxSup.checked);
    });
    settingsSyntaxSub.addEventListener("change", function () {
      updateSetting("syntaxSubscript", settingsSyntaxSub.checked);
    });
    settingsThemeLight.addEventListener("click", function () { setTheme("light"); });
    settingsThemeDark.addEventListener("click", function () { setTheme("dark"); });
    input.addEventListener("scroll", function () {
      if (lineGutter) lineGutter.scrollTop = input.scrollTop;
    });
    input.addEventListener("input", updateLineGutter);"""
assert old in s, "typewriter bind anchor"
s = s.replace(old, new)

# 3. Line gutter implementation + source-mode visibility, near applyInlineContentMetrics
old = "  function applyInlineContentMetrics() {"
new = """  function updateLineGutter() {
    if (!lineGutter) return;
    var visible = state.mode === "source" && state.settings && state.settings.sourceLineNumbers;
    lineGutter.classList.toggle("hidden", !visible);
    if (!visible) return;
    var lines = input.value.split("\\n").length;
    var html = "";
    for (var i = 1; i <= lines; i += 1) html += i + "<br>";
    lineGutter.innerHTML = html;
    lineGutter.scrollTop = input.scrollTop;
  }

  function applyInlineContentMetrics() {"""
assert old in s, "metrics anchor"
s = s.replace(old, new, 1)

# 4. applyShellState: refresh gutter on mode change
old = """    document.querySelectorAll("button[data-mode]").forEach(function (button) {
      button.classList.toggle("active", button.getAttribute("data-mode") === state.mode);
    });
    syncPreviewEditable();
  }"""
new = """    document.querySelectorAll("button[data-mode]").forEach(function (button) {
      button.classList.toggle("active", button.getAttribute("data-mode") === state.mode);
    });
    syncPreviewEditable();
    updateLineGutter();
  }"""
assert old in s, "applyShellState tail anchor"
s = s.replace(old, new)

# 5. keep gutter scroll synced on resize
old = """  window.addEventListener("resize", function () {
    window.clearTimeout(hostResizeTimer);
    hostResizeTimer = window.setTimeout(handleHostResize, 120);
  });"""
new = """  window.addEventListener("resize", function () {
    window.clearTimeout(hostResizeTimer);
    hostResizeTimer = window.setTimeout(handleHostResize, 120);
  });
  window.addEventListener("resize", function () {
    window.setTimeout(updateLineGutter, 130);
  });"""
assert old in s, "resize anchor"
s = s.replace(old, new)

io.open(p, "w", encoding="utf-8", newline="\n").write(s)
print("pass5 app.js done")

# ---------- index.html: line gutter element in source pane ----------
p = "index.html"
s = io.open(p, encoding="utf-8").read()
old = '''          <section class="editor-pane source-pane" aria-label="Markdown editor">
            <textarea id="markdownInput" spellcheck="true" aria-label="Markdown source"></textarea>'''
new = '''          <section class="editor-pane source-pane" aria-label="Markdown editor">
            <div id="lineGutter" class="line-gutter hidden" aria-hidden="true"></div>
            <textarea id="markdownInput" spellcheck="true" aria-label="Markdown source"></textarea>'''
assert old in s, "source pane anchor"
s = s.replace(old, new)
io.open(p, "w", encoding="utf-8", newline="\n").write(s)
print("pass5 index.html done")
