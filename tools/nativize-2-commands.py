# -*- coding: utf-8 -*-
"""Replace the commands array with the Chinese Typora-parity registry."""
import io

p = "app.js"
lines = io.open(p, encoding="utf-8").read().split("\n")
# lines list is 0-based; commands array spans file lines 242..309 -> idx 241..308
start = None
end = None
for idx, line in enumerate(lines):
    if line == "  var commands = [":
        start = idx
    if start is not None and line == "  ];":
        end = idx
        break
assert start is not None and end is not None, (start, end)

new_block = """  var commands = [
    { id: "newDocument", group: "\u6587\u4ef6", label: "\u65b0\u5efa", shortcut: "Ctrl+N", run: createNewDocument },
    { id: "openDocument", group: "\u6587\u4ef6", label: "\u6253\u5f00", shortcut: "Ctrl+O", run: handleImportClick },
    { id: "saveDocument", group: "\u6587\u4ef6", label: "\u4fdd\u5b58", shortcut: "Ctrl+S", run: handleSaveClick },
    { id: "saveDocumentAs", group: "\u6587\u4ef6", label: "\u53e6\u5b58\u4e3a", shortcut: "Ctrl+Shift+S", run: exportMarkdown },
    { id: "revealCurrentFile", group: "\u6587\u4ef6", label: "\u6253\u5f00\u6587\u4ef6\u4f4d\u7f6e", shortcut: "", run: revealCurrentFileLocation },
    { id: "copyCurrentFilePath", group: "\u6587\u4ef6", label: "\u590d\u5236\u6587\u4ef6\u8def\u5f84", shortcut: "", run: copyCurrentFilePath },
    { id: "exportHtml", group: "\u6587\u4ef6", label: "\u5bfc\u51fa HTML", shortcut: "", run: exportHtml },
    { id: "exportPlainText", group: "\u6587\u4ef6", label: "\u5bfc\u51fa\u7eaf\u6587\u672c", shortcut: "", run: exportPlainText },
    { id: "copyMarkdown", group: "\u6587\u4ef6", label: "\u590d\u5236\u4e3a Markdown", shortcut: "", run: copyMarkdown },
    { id: "copyHtml", group: "\u6587\u4ef6", label: "\u590d\u5236\u4e3a HTML \u4ee3\u7801", shortcut: "", run: copyHtml },
    { id: "copyPlainText", group: "\u6587\u4ef6", label: "\u590d\u5236\u4e3a\u7eaf\u6587\u672c", shortcut: "", run: copyPlainText },
    { id: "shareDocument", group: "\u6587\u4ef6", label: "\u5171\u4eab\u6587\u6863", shortcut: "", run: shareDocument },
    { id: "exportWorkspaceBackup", group: "\u6587\u4ef6", label: "\u5bfc\u51fa\u5de5\u4f5c\u533a\u5907\u4efd", shortcut: "", run: exportWorkspaceBackup },
    { id: "importWorkspaceBackup", group: "\u6587\u4ef6", label: "\u5bfc\u5165\u5de5\u4f5c\u533a\u5907\u4efd", shortcut: "", run: importWorkspaceBackup },
    { id: "printDocument", group: "\u6587\u4ef6", label: "\u6253\u5370", shortcut: "Ctrl+P", run: printDocument },
    { id: "clearRecentFiles", group: "\u6587\u4ef6", label: "\u6e05\u9664\u6700\u8fd1\u6587\u4ef6", shortcut: "", run: clearRecentDocuments },
    { id: "resetWorkspace", group: "\u6587\u4ef6", label: "\u91cd\u7f6e\u672c\u5730\u5de5\u4f5c\u533a", shortcut: "", run: resetWorkspace },
    { id: "insertToc", group: "\u6bb5\u843d", label: "\u5185\u5bb9\u76ee\u5f55", shortcut: "", run: insertMarkdownToc },
    { id: "copyToc", group: "\u6bb5\u843d", label: "\u590d\u5236\u5185\u5bb9\u76ee\u5f55", shortcut: "", run: copyMarkdownToc },
    { id: "refreshMath", group: "\u6bb5\u843d", label: "\u5237\u65b0\u6240\u6709\u6570\u5b66\u516c\u5f0f", shortcut: "", run: refreshAllMath },
    { id: "undo", group: "\u7f16\u8f91", label: "\u64a4\u6d88", shortcut: "Ctrl+Z", run: undoHistory },
    { id: "redo", group: "\u7f16\u8f91", label: "\u91cd\u505a", shortcut: "Ctrl+Y", run: redoHistory },
    { id: "bold", group: "\u683c\u5f0f", label: "\u52a0\u7c97", shortcut: "Ctrl+B", run: function () { wrapSelection("**", "**", "text"); } },
    { id: "italic", group: "\u683c\u5f0f", label: "\u659c\u4f53", shortcut: "Ctrl+I", run: function () { wrapSelection("_", "_", "text"); } },
    { id: "strike", group: "\u683c\u5f0f", label: "\u5220\u9664\u7ebf", shortcut: "Ctrl+Shift+X", run: function () { wrapSelection("~~", "~~", "text"); } },
    { id: "code", group: "\u683c\u5f0f", label: "\u4ee3\u7801", shortcut: "Ctrl+E", run: function () { wrapSelection("`", "`", "code"); } },
    { id: "mark", group: "\u683c\u5f0f", label: "\u9ad8\u4eae", shortcut: "Ctrl+Shift+H", run: function () { wrapSelection("==", "==", "text"); } },
    { id: "comment", group: "\u683c\u5f0f", label: "\u6ce8\u91ca", shortcut: "Ctrl+/", run: toggleComment },
    { id: "link", group: "\u6bb5\u843d", label: "\u8d85\u94fe\u63a5", shortcut: "Ctrl+L", run: insertLink },
    { id: "image", group: "\u6bb5\u843d", label: "\u56fe\u50cf", shortcut: "", run: insertImage },
    { id: "paragraph", group: "\u6bb5\u843d", label: "\u6bb5\u843d", shortcut: "Ctrl+0", run: applyParagraph },
    { id: "h1", group: "\u6bb5\u843d", label: "\u4e00\u7ea7\u6807\u9898", shortcut: "Ctrl+1", run: function () { applyHeading(1); } },
    { id: "h2", group: "\u6bb5\u843d", label: "\u4e8c\u7ea7\u6807\u9898", shortcut: "Ctrl+2", run: function () { applyHeading(2); } },
    { id: "h3", group: "\u6bb5\u843d", label: "\u4e09\u7ea7\u6807\u9898", shortcut: "Ctrl+3", run: function () { applyHeading(3); } },
    { id: "h4", group: "\u6bb5\u843d", label: "\u56db\u7ea7\u6807\u9898", shortcut: "Ctrl+4", run: function () { applyHeading(4); } },
    { id: "h5", group: "\u6bb5\u843d", label: "\u4e94\u7ea7\u6807\u9898", shortcut: "Ctrl+5", run: function () { applyHeading(5); } },
    { id: "h6", group: "\u6bb5\u843d", label: "\u516d\u7ea7\u6807\u9898", shortcut: "Ctrl+6", run: function () { applyHeading(6); } },
    { id: "headingLevelUp", group: "\u6bb5\u843d", label: "\u63d0\u5347\u6807\u9898\u7ea7\u522b", shortcut: "", run: function () { changeHeadingLevel(1); } },
    { id: "headingLevelDown", group: "\u6bb5\u843d", label: "\u964d\u4f4e\u6807\u9898\u7ea7\u522b", shortcut: "", run: function () { changeHeadingLevel(-1); } },
    { id: "quote", group: "\u6bb5\u843d", label: "\u5f15\u7528", shortcut: "Ctrl+Shift+Q", run: toggleQuote },
    { id: "bullet", group: "\u6bb5\u843d", label: "\u65e0\u5e8f\u5217\u8868", shortcut: "Ctrl+Shift+8", run: function () { toggleLinePrefix("- "); } },
    { id: "ordered", group: "\u6bb5\u843d", label: "\u6709\u5e8f\u5217\u8868", shortcut: "Ctrl+Shift+7", run: function () { toggleLinePrefix("1. "); } },
    { id: "task", group: "\u6bb5\u843d", label: "\u4efb\u52a1\u5217\u8868", shortcut: "Ctrl+Shift+9", run: function () { toggleLinePrefix("- [ ] "); } },
    { id: "toggleTaskStatus", group: "\u6bb5\u843d", label: "\u5207\u6362\u4efb\u52a1\u72b6\u6001", shortcut: "", run: toggleTaskStatusInSelection },
    { id: "table", group: "\u6bb5\u843d", label: "\u8868\u683c", shortcut: "", run: function () { openTablePicker(); } },
    { id: "codeblock", group: "\u6bb5\u843d", label: "\u4ee3\u7801\u5757", shortcut: "", run: insertCodeBlock },
    { id: "callout", group: "\u6bb5\u843d", label: "\u63d0\u9192\u5185\u5bb9", shortcut: "", run: function () { insertCallout("NOTE"); } },
    { id: "footnote", group: "\u6bb5\u843d", label: "\u811a\u6ce8", shortcut: "", run: insertFootnote },
    { id: "frontmatter", group: "\u6bb5\u843d", label: "YAML Front Matter", shortcut: "", run: insertFrontmatter },
    { id: "hr", group: "\u6bb5\u843d", label: "\u6c34\u5e73\u5206\u5272\u7ebf", shortcut: "", run: function () { insertBlock("\\n---\\n"); } },
    { id: "moveUp", group: "\u6bb5\u843d", label: "\u4e0a\u79fb\u8be5\u5757", shortcut: "Alt+Up", run: function () { moveBlock(-1); } },
    { id: "moveDown", group: "\u6bb5\u843d", label: "\u4e0b\u79fb\u8be5\u5757", shortcut: "Alt+Down", run: function () { moveBlock(1); } },
    { id: "duplicate", group: "\u6bb5\u843d", label: "\u521b\u5efa\u526f\u672c", shortcut: "Ctrl+Shift+D", run: duplicateBlock },
    { id: "deleteBlock", group: "\u6bb5\u843d", label: "\u5220\u9664\u5757", shortcut: "Ctrl+Shift+Backspace", run: deleteBlock },
    { id: "find", group: "\u7f16\u8f91", label: "\u67e5\u627e", shortcut: "Ctrl+F", run: focusSearch },
    { id: "replace", group: "\u7f16\u8f91", label: "\u66ff\u6362", shortcut: "Ctrl+H", run: focusReplace },
    { id: "findNext", group: "\u7f16\u8f91", label: "\u67e5\u627e\u4e0b\u4e00\u4e2a", shortcut: "F3", run: function () { jumpMatch(1); } },
    { id: "findPrevious", group: "\u7f16\u8f91", label: "\u67e5\u627e\u4e0a\u4e00\u4e2a", shortcut: "Shift+F3", run: function () { jumpMatch(-1); } },
    { id: "goToLine", group: "\u7f16\u8f91", label: "\u8df3\u8f6c\u5230\u884c", shortcut: "Ctrl+G", run: promptGoToLine },
    { id: "palette", group: "\u89c6\u56fe", label: "\u547d\u4ee4\u9762\u677f", shortcut: "Ctrl+K", run: openCommandPalette },
    { id: "toggleTheme", group: "\u4e3b\u9898", label: "\u5207\u6362\u6df1\u6d45\u4e3b\u9898", shortcut: "Ctrl+Shift+T", run: toggleTheme },
    { id: "typewriter", group: "\u89c6\u56fe", label: "\u6253\u5b57\u673a\u6a21\u5f0f", shortcut: "Ctrl+Alt+T", run: toggleTypewriter },
    { id: "fontLarger", group: "\u89c6\u56fe", label: "\u653e\u5927", shortcut: "Ctrl+=", run: function () { changeFontSize(1); } },
    { id: "fontSmaller", group: "\u89c6\u56fe", label: "\u7f29\u5c0f", shortcut: "Ctrl+-", run: function () { changeFontSize(-1); } },
    { id: "fontReset", group: "\u89c6\u56fe", label: "\u5b9e\u9645\u5927\u5c0f", shortcut: "", run: resetFontSize },
    { id: "shortcuts", group: "\u5e2e\u52a9", label: "\u952e\u76d8\u5feb\u6377\u952e", shortcut: "Ctrl+/", run: openShortcuts },
    { id: "focus", group: "\u89c6\u56fe", label: "\u4e13\u6ce8\u6a21\u5f0f", shortcut: "Ctrl+Shift+F", run: toggleFocus },
    { id: "settings", group: "\u6587\u4ef6", label: "\u504f\u597d\u8bbe\u7f6e", shortcut: "Ctrl+,", run: openSettings },
    { id: "about", group: "\u5e2e\u52a9", label: "\u5173\u4e8e", shortcut: "", run: openAbout },
  ];"""

lines[start:end + 1] = new_block.split("\n")
io.open(p, "w", encoding="utf-8", newline="\n").write("\n".join(lines))
print("commands array replaced, lines", start + 1, "-", end + 1)
