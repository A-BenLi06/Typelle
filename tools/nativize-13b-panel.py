# -*- coding: utf-8 -*-
"""Nativize pass 13b: rebuild prefs panel nav to Typora structure."""
import io

p = "index.html"
s = io.open(p, encoding="utf-8").read()

start = s.find('    <div id="settingsModal"')
end_marker = '    <div id="shortcutsModal"'
end = s.find(end_marker)
assert start != -1 and end != -1

new_block = """    <div id="settingsModal" class="modal hidden" role="dialog" aria-modal="true" aria-label="\u504f\u597d\u8bbe\u7f6e">
      <div class="modal-panel prefs-panel">
        <div class="prefs-nav">
          <div class="prefs-title">\u504f\u597d\u8bbe\u7f6e</div>
          <button class="prefs-nav-item" data-prefs="file" type="button">\u6587\u4ef6</button>
          <button class="prefs-nav-item" data-prefs="editor" type="button">\u7f16\u8f91\u5668</button>
          <button class="prefs-nav-item" data-prefs="images" type="button">\u56fe\u50cf</button>
          <button class="prefs-nav-item active" data-prefs="markdown" type="button">Markdown</button>
          <button class="prefs-nav-item" data-prefs="export" type="button">\u5bfc\u51fa</button>
          <button class="prefs-nav-item" data-prefs="appearance" type="button">\u5916\u89c2</button>
          <button class="prefs-nav-item" data-prefs="general" type="button">\u901a\u7528</button>
          <button id="settingsCloseBtn" class="prefs-close" type="button" title="\u5173\u95ed\u504f\u597d\u8bbe\u7f6e">\u5173\u95ed</button>
        </div>
        <div class="prefs-content">
          <div class="prefs-page hidden" data-prefs-page="file">
            <div class="settings-hint">\u81ea\u52a8\u4fdd\u5b58\u4e0e\u6062\u590d</div>
            <label class="settings-check">
              <input id="settingsAutosave" type="checkbox" />
              <span>\u81ea\u52a8\u4fdd\u5b58\uff08\u5173\u95ed\u540e\u4ec5\u4f7f\u7528 Ctrl+S \u4fdd\u5b58\uff09</span>
            </label>
            <div class="settings-hint">\u672a\u4fdd\u5b58\u7684\u8349\u7a3f\u4f1a\u5728\u4e0b\u6b21\u542f\u52a8\u65f6\u81ea\u52a8\u6062\u590d\uff08\u9ed8\u8ba4\u5f00\u542f\uff09\u3002</div>
          </div>
          <div class="prefs-page hidden" data-prefs-page="editor">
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
            <label class="settings-check">
              <input id="settingsCodeLineNumbers" type="checkbox" checked />
              <span>\u4ee3\u7801\u5757\u663e\u793a\u884c\u53f7</span>
            </label>
            <label class="settings-row">
              <span>\u9ed8\u8ba4\u7f29\u8fdb</span>
              <select id="settingsIndentSize" aria-label="\u9ed8\u8ba4\u7f29\u8fdb">
                <option value="2">2 \u7a7a\u683c</option>
                <option value="4">4 \u7a7a\u683c</option>
                <option value="8">8 \u7a7a\u683c</option>
              </select>
              <output></output>
            </label>
            <label class="settings-check">
              <input id="settingsAutoPair" type="checkbox" checked />
              <span>\u81ea\u52a8\u914d\u5bf9\u62ec\u53f7\u4e0e\u5f15\u53f7\uff08\u6e90\u4ee3\u7801\u6a21\u5f0f\uff09</span>
            </label>
          </div>
          <div class="prefs-page hidden" data-prefs-page="images">
            <div class="settings-hint">\u56fe\u7247\u63d2\u5165</div>
            <label class="settings-check">
              <input id="settingsImageRefs" type="checkbox" />
              <span>\u7c98\u8d34/\u62d6\u5165\u56fe\u7247\u65f6\u4fdd\u7559\u6587\u4ef6\u540d\u5f15\u7528\uff08\u4e0d\u5185\u5d4c base64\uff09</span>
            </label>
          </div>
          <div class="prefs-page" data-prefs-page="markdown">
            <div class="settings-hint">Markdown \u6269\u5c55\u8bed\u6cd5</div>
            <label class="settings-check">
              <input id="settingsInlineMath" type="checkbox" checked />
              <span>\u5185\u8054\u516c\u5f0f\uff08\u4f8b\uff1a $\\LaTeX$ \uff09</span>
            </label>
            <label class="settings-check">
              <input id="settingsSyntaxSub" type="checkbox" />
              <span>\u4e0b\u6807\uff08\u4f8b\uff1a H~2~O \uff09</span>
            </label>
            <label class="settings-check">
              <input id="settingsSyntaxSup" type="checkbox" />
              <span>\u4e0a\u6807\uff08\u4f8b\uff1a X^2^ \uff09</span>
            </label>
            <label class="settings-check">
              <input id="settingsHighlight" type="checkbox" checked />
              <span>\u9ad8\u4eae\uff08\u4f8b\uff1a ==key== \uff09</span>
            </label>
            <div class="settings-hint">Markdown \u8bed\u6cd5\u504f\u597d\uff08\u53ea\u5bf9\u83dc\u5355/\u5feb\u6377\u952e\u751f\u6210\u7684\u5217\u8868\u6709\u6548\uff09</div>
            <label class="settings-row">
              <span>\u65e0\u5e8f\u5217\u8868\u6807\u8bb0</span>
              <select id="settingsListMarker" aria-label="\u65e0\u5e8f\u5217\u8868\u6807\u8bb0">
                <option value="-">-</option>
                <option value="*">*</option>
                <option value="+">+</option>
              </select>
              <output></output>
            </label>
            <label class="settings-row">
              <span>\u6709\u5e8f\u5217\u8868\u6807\u8bb0</span>
              <select id="settingsOrderedMarker" aria-label="\u6709\u5e8f\u5217\u8868\u6807\u8bb0">
                <option value=".">1 . 2 . 3</option>
                <option value=")">1 ) 2 ) 3</option>
              </select>
              <output></output>
            </label>
            <div class="settings-hint">\u7a7a\u683c\u4e0e\u6362\u884c</div>
            <label class="settings-check">
              <input id="settingsFirstLineIndent" type="checkbox" />
              <span>\u9996\u884c\u7f29\u8fdb\uff08\u6bb5\u843d\u9996\u884c\u7f29\u8fdb 2em\uff09</span>
            </label>
          </div>
          <div class="prefs-page hidden" data-prefs-page="export">
            <div class="settings-hint">\u5bfc\u51fa\u5165\u53e3\u5728\u300c\u6587\u4ef6\u300d\u83dc\u5355\uff1a</div>
            <div class="settings-hint">\u5bfc\u51fa HTML\uff08Ctrl+Shift+E \u83dc\u5355\u9879\uff09\u3001\u5bfc\u51fa\u7eaf\u6587\u672c\u3001\u6253\u5370 / \u5bfc\u51fa PDF\uff08Ctrl+P\uff09\u3002</div>
          </div>
          <div class="prefs-page hidden" data-prefs-page="appearance">
            <div class="settings-row">
              <span>\u4e3b\u9898</span>
              <div class="mode-switch" role="group" aria-label="\u4e3b\u9898">
                <button id="settingsThemeLight" class="segmented" type="button">GitHub</button>
                <button id="settingsThemeDark" class="segmented" type="button">Night</button>
                <button id="settingsThemeNewsprint" class="segmented" type="button">Newsprint</button>
                <button id="settingsThemePixyll" class="segmented" type="button">Pixyll</button>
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
            <label class="settings-check">
              <input id="settingsAlwaysWordCount" type="checkbox" checked />
              <span>\u663e\u793a\u5b57\u7b26\u6570\u4e0e\u9605\u8bfb\u65f6\u957f</span>
            </label>
          </div>
          <div class="prefs-page hidden" data-prefs-page="general">
            <label class="settings-row">
              <span>\u8bed\u8a00</span>
              <span>\u7b80\u4f53\u4e2d\u6587</span>
              <output></output>
            </label>
            <label class="settings-check">
              <input id="settingsSpellcheck" type="checkbox" />
              <span>\u62fc\u5199\u68c0\u67e5</span>
            </label>
            <label class="settings-check">
              <input id="settingsCrlf" type="checkbox" />
              <span>\u9ed8\u8ba4\u6362\u884c\u7b26\u4e3a CRLF\uff08\u65b0\u6587\u4ef6\u4fdd\u5b58\u65f6\u751f\u6548\uff09</span>
            </label>
          </div>
        </div>
      </div>
    </div>

"""
s = s[:start] + new_block + s[end:]
io.open(p, "w", encoding="utf-8", newline="\n").write(s)
print("prefs panel rebuilt to Typora nav")
