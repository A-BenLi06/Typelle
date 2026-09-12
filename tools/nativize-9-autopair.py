# -*- coding: utf-8 -*-
"""Nativize pass 9: list marker preference + source auto-pair (Typora editor parity)."""
import io

# ---------- app.js ----------
p = "app.js"
s = io.open(p, encoding="utf-8").read()

anchor = '  var settingsIndentSize = document.getElementById("settingsIndentSize");'
assert anchor in s
s = s.replace(anchor, anchor + "\n" + '''  var settingsListMarker = document.getElementById("settingsListMarker");
  var settingsAutoPair = document.getElementById("settingsAutoPair");''')

old = """      sourceLineNumbers: settings.sourceLineNumbers === true,
      codeLineNumbers: settings.codeLineNumbers !== false,
      indentSize: clampNumber(settings.indentSize, 2, 8, 2),"""
assert old in s
new = """      sourceLineNumbers: settings.sourceLineNumbers === true,
      codeLineNumbers: settings.codeLineNumbers !== false,
      indentSize: clampNumber(settings.indentSize, 2, 8, 2),
      unorderedMarker: ["-", "*", "+"].indexOf(settings.unorderedMarker) !== -1 ? settings.unorderedMarker : "-",
      autoPair: settings.autoPair !== false,"""
s = s.replace(old, new)

old = "    settingsIndentSize.value = String(state.settings.indentSize);"
assert old in s
new = old + """
    settingsListMarker.value = state.settings.unorderedMarker;
    settingsAutoPair.checked = Boolean(state.settings.autoPair);"""
s = s.replace(old, new)

old = """    settingsIndentSize.addEventListener("change", function () {
      updateSetting("indentSize", Number(settingsIndentSize.value));
    });"""
assert old in s
new = old + """
    settingsListMarker.addEventListener("change", function () {
      updateSetting("unorderedMarker", settingsListMarker.value);
    });
    settingsAutoPair.addEventListener("change", function () {
      updateSetting("autoPair", settingsAutoPair.checked);
    });"""
s = s.replace(old, new)

old = 'run: function () { toggleLinePrefix("- "); } },\n    { id: "ordered"'
assert old in s
new = 'run: function () { toggleLinePrefix((state.settings && state.settings.unorderedMarker) || "- "); } },\n    { id: "ordered"'
s = s.replace(old, new)

old = '    input.addEventListener("keydown", handleKeydown);'
assert old in s
new = '    input.addEventListener("keydown", handleSourceAutoPair);\n    input.addEventListener("keydown", handleKeydown);'
s = s.replace(old, new, 1)

old = "  function handleKeydown(event) {"
assert old in s
new = """  var AUTO_PAIRS = { "(": ")", "[": "]", "{": "}", '"': "'", "'": "'", "`": "`" };

  function handleSourceAutoPair(event) {
    if (!(state.settings && state.settings.autoPair)) return;
    var opener = event.key;
    if (!(opener.length === 1 && Object.prototype.hasOwnProperty.call(AUTO_PAIRS, opener))) return;
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    var start = input.selectionStart;
    var end = input.selectionEnd;
    var closer = AUTO_PAIRS[opener];
    if (end !== start) {
      event.preventDefault();
      var selected = input.value.slice(start, end);
      var wrapped = opener + selected + closer;
      input.value = input.value.slice(0, start) + wrapped + input.value.slice(end);
      input.setSelectionRange(start + 1, start + 1 + selected.length);
      updateAll();
      scheduleSave();
      return;
    }
    var nextChar = input.value.charAt(end);
    if (nextChar && !/[\\s\\)\\]\\}'",;]/.test(nextChar)) return;
    event.preventDefault();
    input.value = input.value.slice(0, start) + opener + closer + input.value.slice(end);
    input.setSelectionRange(start + 1, start + 1);
    updateAll();
    scheduleSave();
  }

  function handleKeydown(event) {"""
s = s.replace(old, new, 1)

io.open(p, "w", encoding="utf-8", newline="\n").write(s)
print("app.js pass9 done")

# ---------- index.html ----------
p = "index.html"
s = io.open(p, encoding="utf-8").read()

anchor = """            <label class="settings-row">
              <span>\u9ed8\u8ba4\u7f29\u8fdb</span>
              <select id="settingsIndentSize" aria-label="\u9ed8\u8ba4\u7f29\u8fdb">
                <option value="2">2 \u7a7a\u683c</option>
                <option value="4">4 \u7a7a\u683c</option>
                <option value="8">8 \u7a7a\u683c</option>
              </select>
              <output></output>
            </label>"""
assert anchor in s, "indent row missing"
addition = anchor + """

            <label class="settings-row">
              <span>\u65e0\u5e8f\u5217\u8868\u6807\u8bb0</span>
              <select id="settingsListMarker" aria-label="\u65e0\u5e8f\u5217\u8868\u6807\u8bb0">
                <option value="-">-</option>
                <option value="*">*</option>
                <option value="+">+</option>
              </select>
              <output></output>
            </label>
            <label class="settings-check">
              <input id="settingsAutoPair" type="checkbox" checked />
              <span>\u81ea\u52a8\u914d\u5bf9\u62ec\u53f7\u4e0e\u5f15\u53f7\uff08\u6e90\u4ee3\u7801\u6a21\u5f0f\uff09</span>
            </label>"""
s = s.replace(anchor, addition)

s = s.replace('data-prefs="save" type="button">\u4fdd\u5b58</button>',
              'data-prefs="save" type="button">\u4fdd\u5b58 &amp; \u6062\u590d</button>')

io.open(p, "w", encoding="utf-8", newline="\n").write(s)
print("index.html pass9 done")
