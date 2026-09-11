# -*- coding: utf-8 -*-
"""Nativize pass 7: pasteAsPlainText uses native bridge clipboard text."""
import io

p = "app.js"
s = io.open(p, encoding="utf-8").read()

old = """  function pasteAsPlainText() {
    if (!(navigator.clipboard && navigator.clipboard.readText)) return;
    navigator.clipboard.readText().then(function (text) {
      if (!text) return;
      if (state.mode === "write") {
        document.execCommand("insertText", false, text);
        syncMarkdownFromPreview();
        updateAll({ preservePreview: true });
        saveState.textContent = "Edited";
      } else {
        insertTextAtCursor(text);
      }
    }).catch(function () { /* clipboard unavailable */ });
  }"""

new = """  function pasteAsPlainText() {
    var insertPlain = function (text) {
      if (!text) return;
      if (state.mode === "write") {
        document.execCommand("insertText", false, text);
        syncMarkdownFromPreview();
        updateAll({ preservePreview: true });
        saveState.textContent = "Edited";
      } else {
        insertTextAtCursor(text);
      }
    };
    if (hasNativeBridge()) {
      callNativeBridge("getClipboardText").then(function (result) {
        if (!result || !result.ok || !result.text) return;
        insertPlain(result.text);
      }).catch(function () { /* clipboard unavailable */ });
      return;
    }
    if (navigator.clipboard && navigator.clipboard.readText) {
      navigator.clipboard.readText().then(function (text) {
        insertPlain(text);
      }).catch(function () { /* clipboard unavailable */ });
    }
  }"""

assert old in s, "pasteAsPlainText anchor missing"
s = s.replace(old, new)
io.open(p, "w", encoding="utf-8", newline="\n").write(s)
print("pasteAsPlainText updated")
