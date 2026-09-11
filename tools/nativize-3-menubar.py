# -*- coding: utf-8 -*-
"""Nativize pass 3: Typora-structure Chinese menubar, theme entries, obsidian cleanup."""
import io

BS = chr(92)

# ---------- app.js: MENUBAR_DEFINITIONS ----------
p = "app.js"
s = io.open(p, encoding="utf-8").read()

start = s.find("  var MENUBAR_DEFINITIONS = [")
end = s.find("  ];", start)
assert start != -1 and end != -1
end += len("  ];")

new_block = """  var MENUBAR_DEFINITIONS = [
    { name: "file", label: "\u6587\u4ef6", entries: [
      { command: "newDocument", domId: "newBtn" }, { command: "openDocument", domId: "importBtn" }, { command: "saveDocument", domId: "saveBtn" }, { command: "saveDocumentAs", domId: "exportMdBtn" }, null,
      { command: "exportHtml", domId: "exportHtmlBtn" }, { command: "exportPlainText" }, { command: "printDocument", domId: "printBtn" }, null,
      { command: "copyCurrentFilePath" }, { command: "revealCurrentFile" }, null,
      { command: "exportWorkspaceBackup" }, { command: "importWorkspaceBackup" }, null,
      { command: "settings", domId: "settingsBtn" }, null,
      { command: "resetWorkspace" } ] },
    { name: "edit", label: "\u7f16\u8f91", entries: [
      { command: "undo", domId: "undoBtn" }, { command: "redo", domId: "redoBtn" }, null,
      { command: "find" }, { command: "replace" }, { command: "goToLine" }, null,
      { command: "copyMarkdown" }, { command: "copyHtml" }, { command: "copyPlainText" } ] },
    { name: "paragraph", label: "\u6bb5\u843d", entries: [
      { command: "paragraph" }, { command: "h1" }, { command: "h2" }, { command: "h3" }, { command: "h4" }, { command: "h5" }, { command: "h6" }, null,
      { command: "headingLevelUp" }, { command: "headingLevelDown" }, null,
      { command: "quote" }, { command: "bullet" }, { command: "ordered" }, { command: "task" }, { command: "toggleTaskStatus" }, null,
      { command: "table" }, { command: "codeblock" }, { command: "callout" }, { command: "footnote" }, { command: "frontmatter" }, { command: "hr" } ] },
    { name: "format", label: "\u683c\u5f0f", entries: [
      { command: "bold" }, { command: "italic" }, { command: "strike" }, { command: "mark" }, { command: "code" }, { command: "comment" }, null,
      { command: "link" }, { command: "image" }, { command: "insertToc" }, { command: "refreshMath" } ] },
    { name: "view", label: "\u89c6\u56fe", entries: [
      { mode: "write" }, { mode: "source" }, { mode: "read" }, null,
      { command: "focus" }, { command: "typewriter" }, null,
      { command: "fontLarger" }, { command: "fontSmaller" }, { command: "fontReset" }, null,
      { panels: true }, { command: "palette" } ] },
    { name: "themes", label: "\u4e3b\u9898", entries: [
      { theme: "light" }, { theme: "dark" }, null, { command: "toggleTheme" } ] },
    { name: "help", label: "\u5e2e\u52a9", entries: [
      { command: "shortcuts" }, { command: "about", domId: "aboutBtn" } ] },
  ];"""

s = s[:start] + new_block + s[end:]

# ---------- buildMenuBar: handle theme entries ----------
old_ui = """        } else if (entry.uiStyle) {
          item.setAttribute("data-ui-style", entry.uiStyle);
          label.textContent = entry.uiStyle === "typora" ? "Typora skin" : "Obsidian skin";
          item.addEventListener("click", function (event) {
            event.stopPropagation();
            closeMenuBarMenus();
            setUiStyle(entry.uiStyle);
          });
        }"""
new_ui = """        } else if (entry.theme) {
          item.setAttribute("data-theme-entry", entry.theme);
          label.textContent = entry.theme === "light" ? "GitHub\uff08\u65e5\u95f4\uff09" : "Night\uff08\u591c\u95f4\uff09";
          item.addEventListener("click", function (event) {
            event.stopPropagation();
            closeMenuBarMenus();
            setTheme(entry.theme);
          });
        }"""
assert old_ui in s, "uiStyle branch missing"
s = s.replace(old_ui, new_ui)

# refreshMenuBarChecks: theme entries
old_chk = """    menubarRoot.querySelectorAll("[data-theme-toggle]").forEach(function (item) {
      item.classList.toggle("checked", state.theme === "dark");
    });"""
new_chk = """    menubarRoot.querySelectorAll("[data-theme-entry]").forEach(function (item) {
      item.classList.toggle("checked", item.getAttribute("data-theme-entry") === state.theme);
    });"""
assert old_chk in s, "theme toggle check missing"
s = s.replace(old_chk, new_chk)

# ---------- setTheme helper next to toggleTheme ----------
old_tt = "  function toggleTheme() {"
new_tt = """  function setTheme(theme) {
    if (theme !== "light" && theme !== "dark") return;
    if (state.theme === theme) return;
    state.theme = theme;
    applyShellState();
    scheduleSave();
  }

  function toggleTheme() {"""
assert old_tt in s, "toggleTheme missing"
s = s.replace(old_tt, new_tt, 1)

# ---------- bindEvents: drop obsidian ui-style listeners ----------
old_bind = """    document.getElementById("uiStyleTypora").addEventListener("click", function () { setUiStyle("typora"); });
    document.getElementById("uiStyleObsidian").addEventListener("click", function () { setUiStyle("obsidian"); });
"""
assert old_bind in s, "uiStyle binds missing"
s = s.replace(old_bind, "")

io.open(p, "w", encoding="utf-8", newline="\n").write(s)
print("app.js menubar nativized")

# ---------- index.html: remove the UI style row from settings ----------
p = "index.html"
s = io.open(p, encoding="utf-8").read()
start = s.find('        <div class="settings-row ui-style-row">')
end = s.find("</div>", s.find('data-ui-style="obsidian"'))
assert start != -1 and end != -1
end += len("</div>")
# consume the trailing newline
while end < len(s) and s[end] == "\n":
    end += 1
s = s[:start] + s[end:]
io.open(p, "w", encoding="utf-8", newline="\n").write(s)
print("settings ui-style row removed")
