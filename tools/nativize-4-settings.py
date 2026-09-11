# -*- coding: utf-8 -*-
"""Nativize pass 4: rebuild the settings modal as a Typora-style preferences panel."""
import io

p = "index.html"
s = io.open(p, encoding="utf-8").read()

start = s.find('    <div id="settingsModal"')
end_marker = '    <div id="shortcutsModal"'
end = s.find(end_marker)
assert start != -1 and end != -1

new_block = """    <div id="settingsModal" class="modal hidden" role="dialog" aria-modal="true" aria-label="\u504f\u597d\u8bbe\u7f6e">
      <div class="modal-panel settings-panel">
        <div class="settings-header">
          <div class="section-title">\u504f\u597d\u8bbe\u7f6e</div>
          <button id="settingsCloseBtn" type="button" title="\u5173\u95ed\u504f\u597d\u8bbe\u7f6e">\u5173\u95ed</button>
        </div>
        <div class="settings-section">\u5916\u89c2</div>
        <div class="settings-row">
          <span>\u4e3b\u9898</span>
          <div class="mode-switch" role="group" aria-label="\u4e3b\u9898">
            <button id="settingsThemeLight" class="segmented" type="button">GitHub\uff08\u65e5\u95f4\uff09</button>
            <button id="settingsThemeDark" class="segmented" type="button">Night\uff08\u591c\u95f4\uff09</button>
          </div>
          <output></output>
        </div>
        <label class="settings-row">
          <span>\u5b57\u4f53\u5927\u5c0f</span>
          <input id="settingsFontSize" type="range" min="14" max="22" step="1" />
          <output id="settingsFontSizeValue"></output>
        </label>
        <label class="settings-row">
          <span>\u7f16\u8f91\u533a\u5bbd\u5ea6</span>
          <input id="settingsLineWidth" type="range" min="620" max="980" step="20" />
          <output id="settingsLineWidthValue"></output>
        </label>
        <label class="settings-check">
          <input id="settingsShowPanels" type="checkbox" />
          <span>\u9ed8\u8ba4\u663e\u793a\u4fa7\u8fb9\u680f\uff08\u5927\u7eb2\uff09</span>
        </label>
        <label class="settings-check">
          <input id="settingsShowStatus" type="checkbox" />
          <span>\u663e\u793a\u72b6\u6001\u680f</span>
        </label>
        <div class="settings-section">\u7f16\u8f91\u5668</div>
        <label class="settings-check">
          <input id="settingsSpellcheck" type="checkbox" />
          <span>\u62fc\u5199\u68c0\u67e5</span>
        </label>
        <label class="settings-check">
          <input id="settingsTypewriter" type="checkbox" />
          <span>\u6253\u5b57\u673a\u6a21\u5f0f\uff08\u59cb\u7ec8\u4fdd\u8bc1\u5149\u6807\u5728\u5c4f\u5e55\u4e2d\u90e8\uff09</span>
        </label>
        <label class="settings-check">
          <input id="settingsSourceLineNumbers" type="checkbox" />
          <span>\u6e90\u4ee3\u7801\u6a21\u5f0f\u663e\u793a\u884c\u53f7</span>
        </label>
        <div class="settings-section">Markdown</div>
        <div class="settings-hint">\u6269\u5c55\u8bed\u6cd5</div>
        <label class="settings-check">
          <input id="settingsSyntaxSup" type="checkbox" />
          <span>\u4e0a\u6807\uff08\u4f8b\uff1aX^2^\uff09</span>
        </label>
        <label class="settings-check">
          <input id="settingsSyntaxSub" type="checkbox" />
          <span>\u4e0b\u6807\uff08\u4f8b\uff1aH~2~O\uff09</span>
        </label>
      </div>
    </div>

"""
s = s[:start] + new_block + s[end:]
io.open(p, "w", encoding="utf-8", newline="\n").write(s)
print("settings modal rebuilt")
