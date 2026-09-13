# -*- coding: utf-8 -*-
"""Nativize pass 13: preferences panel mirrors Typora nav exactly
(文件/编辑器/图像/Markdown/导出/外观/通用) with new wired settings."""
import io

# ---------------- app.js ----------------
p = "app.js"
s = io.open(p, encoding="utf-8").read()

# 1. element vars
anchor = '  var settingsAlwaysWordCount = document.getElementById("settingsAlwaysWordCount");'
assert anchor in s
s = s.replace(anchor, anchor + """
  var settingsHighlight = document.getElementById("settingsHighlight");
  var settingsInlineMath = document.getElementById("settingsInlineMath");
  var settingsOrderedMarker = document.getElementById("settingsOrderedMarker");
  var settingsCrlf = document.getElementById("settingsCrlf");""")

# 2. normalizeSettings
old = """      syntaxSuperscript: settings.syntaxSuperscript === true,
      syntaxSubscript: settings.syntaxSubscript === true,"""
assert old in s
new = """      syntaxSuperscript: settings.syntaxSuperscript === true,
      syntaxSubscript: settings.syntaxSubscript === true,
      syntaxHighlight: settings.syntaxHighlight !== false,
      syntaxInlineMath: settings.syntaxInlineMath !== false,
      orderedMarker: [".", ")"].indexOf(settings.orderedMarker) !== -1 ? settings.orderedMarker : ".",
      crlf: settings.crlf === true,"""
s = s.replace(old, new)

# 3. updateSettingsControls
old = "    settingsAlwaysWordCount.checked = Boolean(state.settings.alwaysWordCount);"
assert old in s
new = old + """
    settingsHighlight.checked = Boolean(state.settings.syntaxHighlight);
    settingsInlineMath.checked = Boolean(state.settings.syntaxInlineMath);
    settingsOrderedMarker.value = state.settings.orderedMarker;
    settingsCrlf.checked = Boolean(state.settings.crlf);"""
s = s.replace(old, new)

# 4. listeners
old = """    settingsAlwaysWordCount.addEventListener("change", function () {
      updateSetting("alwaysWordCount", settingsAlwaysWordCount.checked);
    });"""
assert old in s
new = old + """
    settingsHighlight.addEventListener("change", function () {
      updateSetting("syntaxHighlight", settingsHighlight.checked);
      updateAll();
    });
    settingsInlineMath.addEventListener("change", function () {
      updateSetting("syntaxInlineMath", settingsInlineMath.checked);
      updateAll();
    });
    settingsOrderedMarker.addEventListener("change", function () {
      updateSetting("orderedMarker", settingsOrderedMarker.value);
    });
    settingsCrlf.addEventListener("change", function () {
      updateSetting("crlf", settingsCrlf.checked);
    });"""
s = s.replace(old, new)

# 5. gates: highlight in both pipelines
count = s.count('content = content.replace(/==([^=]+)==/g, "<mark>$1</mark>");')
s = s.replace(
    'content = content.replace(/==([^=]+)==/g, "<mark>$1</mark>");',
    'if (state.settings && state.settings.syntaxHighlight !== false) content = content.replace(/==([^=]+)==/g, "<mark>$1</mark>");')
count2 = s.count('text = text.replace(/==([^=]+)==/g, "<mark>$1</mark>");')
s = s.replace(
    'text = text.replace(/==([^=]+)==/g, "<mark>$1</mark>");',
    'if (state.settings && state.settings.syntaxHighlight !== false) text = text.replace(/==([^=]+)==/g, "<mark>$1</mark>");')
print("highlight gates:", count, count2)

# 6. gate inline math in both pipelines
im1 = s.count('content = content.replace(/\\$([^$\\n]+)\\$/g, function (_, math) {')
im2 = s.count('text = text.replace(/\\$([^$\\n]+)\\$/g, function (_, math) {')
old = """      content = content.replace(/\\$([^$\\n]+)\\$/g, function (_, math) {
        return hold("<code class=\\"inline-math\\" data-md-inline-math=\\"" + escapeAttr(math) + "\\">" + math + "</code>");
      });"""
new = """      if (state.settings && state.settings.syntaxInlineMath !== false) content = content.replace(/\\$([^$\\n]+)\\$/g, function (_, math) {
        return hold("<code class=\\"inline-math\\" data-md-inline-math=\\"" + escapeAttr(math) + "\\">" + math + "</code>");
      });"""
assert old in s, "content inline math site"
s = s.replace(old, new)
old2 = """    text = text.replace(/\\$([^$\\n]+)\\$/g, function (_, math) {
      return hold("<code class=\\"inline-math\\" data-md-inline-math=\\"" + escapeAttr(math) + "\\">" + math + "</code>");
    });"""
assert old2 in s, "text inline math site"
new2 = """    if (state.settings && state.settings.syntaxInlineMath !== false) text = text.replace(/\\$([^$\\n]+)\\$/g, function (_, math) {
      return hold("<code class=\\"inline-math\\" data-md-inline-math=\\"" + escapeAttr(math) + "\\">" + math + "</code>");
    });"""
s = s.replace(old2, new2)
print("inline math gates done")

# 7. ordered list marker preference
old = 'run: function () { toggleLinePrefix("1. "); } },'
assert old in s
new = 'run: function () { toggleLinePrefix("1" + ((state.settings && state.settings.orderedMarker) || ".") + " "); } },'
s = s.replace(old, new)

# 8. CRLF on save
old = """  function saveNow() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        markdown: input.value,"""
assert old in s
new = """  function markdownForSave() {
    if (state.settings && state.settings.crlf) return input.value.replace(/\\n/g, "\\r\\n");
    return input.value;
  }

  function saveNow() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        markdown: markdownForSave(),"""
s = s.replace(old, new)

io.open(p, "w", encoding="utf-8", newline="\n").write(s)
print("app.js pass13 done")
