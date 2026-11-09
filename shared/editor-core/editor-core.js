(function (host) {
  "use strict";

  var leafSelector = "p, h1, h2, h3, h4, h5, h6, li, td, th, pre";
  var decorationSelector = "input, button, .code-line-no, .md-math-tooltip, [data-editor-decoration]";
  var nextNodeId = 0;
  var leafIds = new WeakMap();
  var typingBoundaries = new WeakMap();

  function ignored(node) {
    return node.nodeType === 1 && node.matches && node.matches(decorationSelector);
  }

  function lineBreakAfter(node) {
    return node.nodeType === 1 && node.classList && node.classList.contains("code-row") && node.nextElementSibling && node.nextElementSibling.classList.contains("code-row");
  }

  function atomicText(node) {
    return node.nodeType === 1 && node.hasAttribute("data-md-inline-math") ? node.getAttribute("data-md-inline-math") : null;
  }

  function textLength(node) {
    if (ignored(node)) return 0;
    var atomic = atomicText(node);
    if (atomic !== null) return atomic.length;
    if (node.nodeType === 3) return node.data.length;
    if (node.nodeType === 1 && node.tagName === "BR") return node.hasAttribute("data-editor-linebox") ? 0 : 1;
    var count = 0;
    for (var child = node.firstChild; child; child = child.nextSibling) count += textLength(child);
    return count + (lineBreakAfter(node) ? 1 : 0);
  }

  function textFingerprint(node) {
    var hash = 2166136261;
    function walk(current) {
      if (ignored(current)) return;
      var atomic = atomicText(current);
      var value = atomic !== null ? atomic : current.nodeType === 3 ? current.data : current.nodeType === 1 && current.tagName === "BR" ? current.hasAttribute("data-editor-linebox") ? "" : "\n" : null;
      if (value !== null) {
        for (var i = 0; i < value.length; i++) hash = ((hash * 31) ^ value.charCodeAt(i)) >>> 0;
      } else {
        for (var child = current.firstChild; child; child = child.nextSibling) walk(child);
        if (lineBreakAfter(current)) hash = ((hash * 31) ^ 10) >>> 0;
      }
    }
    walk(node);
    return node.nodeName + ":" + hash;
  }

  function offsetAt(root, node, offset) {
    if (!root || !node || !(root === node || root.contains(node))) return null;
    var count = 0, found = false;
    function walk(current) {
      if (found || ignored(current)) return;
      if (current === node) {
        if (current.nodeType === 3) count += Math.min(offset, current.data.length);
        else if (atomicText(current) !== null) count += offset > 0 ? textLength(current) : 0;
        else for (var i = 0; i < Math.min(offset, current.childNodes.length); i++) count += textLength(current.childNodes[i]);
        found = true;
        return;
      }
      if (atomicText(current) !== null || current.nodeType === 3 || (current.nodeType === 1 && current.tagName === "BR")) count += textLength(current);
      else {
        for (var child = current.firstChild; child; child = child.nextSibling) walk(child);
        if (!found && lineBreakAfter(current)) count++;
      }
    }
    walk(root);
    return found ? count : null;
  }

  function pointAt(root, offset) {
    var remaining = Math.max(0, Math.min(Number(offset) || 0, textLength(root))), found = null;
    function walk(node) {
      if (found || ignored(node)) return;
      if (atomicText(node) !== null) {
        var atomicLength = textLength(node), atomicIndex = Array.prototype.indexOf.call(node.parentNode.childNodes, node);
        if (remaining <= atomicLength) { found = { node: node.parentNode, offset: atomicIndex + (remaining > 0 ? 1 : 0) }; return; }
        remaining -= atomicLength;
      } else if (node.nodeType === 3) {
        if (remaining <= node.data.length) { found = { node: node, offset: remaining }; return; }
        remaining -= node.data.length;
      } else if (node.nodeType === 1 && node.tagName === "BR") {
        var index = Array.prototype.indexOf.call(node.parentNode.childNodes, node);
        var length = textLength(node);
        if (remaining <= length) { found = { node: node.parentNode, offset: index + remaining }; return; }
        remaining -= length;
      } else {
        for (var child = node.firstChild; child; child = child.nextSibling) walk(child);
        if (!found && lineBreakAfter(node) && remaining > 0) remaining--;
      }
    }
    walk(root);
    return found || { node: root, offset: root.childNodes.length };
  }

  function nodePath(root, node) {
    var path = [];
    while (node && node !== root) {
      path.unshift(Array.prototype.indexOf.call(node.parentNode.childNodes, node));
      node = node.parentNode;
    }
    return node === root ? path : null;
  }

  function pathNode(root, path) {
    var node = root;
    for (var i = 0; node && i < path.length; i++) node = node.childNodes[path[i]];
    return node || null;
  }

  function leafOf(root, node) {
    var element = node && (node.nodeType === 1 ? node : node.parentElement);
    var leaf = element && element.closest ? element.closest(leafSelector) : null;
    return leaf && root.contains(leaf) ? leaf : root;
  }

  function capture(root) {
    var selection = root.ownerDocument.defaultView.getSelection();
    if (!selection || !selection.rangeCount || !root.contains(selection.anchorNode) || !root.contains(selection.focusNode)) return null;
    function endpoint(node, offset) {
      var leaf = leafOf(root, node);
      if (!leafIds.has(leaf)) leafIds.set(leaf, "leaf-" + (++nextNodeId));
      leaf.setAttribute("data-editor-node", leafIds.get(leaf));
      var edge = null, previous = node.nodeType === 3 && offset === 0 ? node.previousSibling : node.nodeType === 1 && offset > 0 ? node.childNodes[offset - 1] : null;
      if (previous && previous.nodeType === 1 && previous.matches("strong, b, em, i, del, s, mark, code, a, img, [data-md-wiki-target], [data-md-footnote-ref]")) {
        edge = { side: "after", path: nodePath(leaf, previous), fingerprint: textFingerprint(previous) };
      }
      var position = leaf === root ? 0 : offsetAt(root, leaf.parentNode, Array.prototype.indexOf.call(leaf.parentNode.childNodes, leaf));
      return { id: leaf.getAttribute("data-editor-node"), path: nodePath(root, leaf), position: position, offset: offsetAt(leaf, node, offset), fingerprint: textFingerprint(leaf), edge: edge };
    }
    return { anchor: endpoint(selection.anchorNode, selection.anchorOffset), focus: endpoint(selection.focusNode, selection.focusOffset), scrollTop: root.scrollTop };
  }

  function restore(root, bookmark, exactDocument) {
    if (!bookmark) return false;
    function endpoint(value) {
      var leaf = root.getAttribute("data-editor-node") === value.id ? root : root.querySelector('[data-editor-node="' + value.id + '"]');
      // Structural paths are only valid when restoring the exact history document.
      if (!leaf && exactDocument) {
        leaf = pathNode(root, value.path);
        if (leaf && value.fingerprint !== textFingerprint(leaf)) leaf = null;
        if (!leaf && value.position !== undefined) {
          var leaves = root.querySelectorAll(leafSelector), match = null, matches = 0;
          for (var n = 0; n < leaves.length; n++) {
            var current = leaves[n];
            if (textFingerprint(current) === value.fingerprint && offsetAt(root, current.parentNode, Array.prototype.indexOf.call(current.parentNode.childNodes, current)) === value.position) { match = current; matches++; }
          }
          if (matches === 1) leaf = match;
        }
      }
      if (leaf && value.edge) {
        var token = pathNode(leaf, value.edge.path);
        if (!token || textFingerprint(token) !== value.edge.fingerprint) {
          var tokens = leaf.querySelectorAll("strong, b, em, i, del, s, mark, code, a, img, [data-md-wiki-target], [data-md-footnote-ref]");
          token = null;
          for (var i = 0; i < tokens.length; i++) {
            var candidate = tokens[i], boundary = Array.prototype.indexOf.call(candidate.parentNode.childNodes, candidate) + 1;
            if (textFingerprint(candidate) === value.edge.fingerprint && offsetAt(leaf, candidate.parentNode, boundary) === value.offset) { token = candidate; break; }
          }
        }
        if (token && textFingerprint(token) === value.edge.fingerprint) {
          return { node: token.parentNode, offset: Array.prototype.indexOf.call(token.parentNode.childNodes, token) + 1, afterInline: token };
        }
      }
      return leaf && value.offset !== null ? pointAt(leaf, value.offset) : null;
    }
    var anchor = endpoint(bookmark.anchor), focus = endpoint(bookmark.focus);
    if (!anchor || !focus) return false;
    var selection = root.ownerDocument.defaultView.getSelection();
    root.focus();
    selection.removeAllRanges();
    if (selection.setBaseAndExtent) selection.setBaseAndExtent(anchor.node, anchor.offset, focus.node, focus.offset);
    else {
      var range = root.ownerDocument.createRange();
      range.setStart(anchor.node, anchor.offset); range.collapse(true); selection.addRange(range);
      if (selection.extend) selection.extend(focus.node, focus.offset);
      else {
        var other = root.ownerDocument.createRange();
        other.setStart(focus.node, focus.offset); other.collapse(true);
        if (range.compareBoundaryPoints(0, other) <= 0) range.setEnd(focus.node, focus.offset);
        else { range.setStart(focus.node, focus.offset); range.setEnd(anchor.node, anchor.offset); }
        selection.removeAllRanges(); selection.addRange(range);
      }
    }
    root.scrollTop = bookmark.scrollTop || 0;
    if (selection.isCollapsed && anchor.afterInline && focus.afterInline === anchor.afterInline) afterInline(root, anchor.afterInline);
    return true;
  }

  function place(root, leaf, offset) {
    if (textLength(leaf) === 0 && /^(P|H[1-6]|LI|TD|TH)$/.test(leaf.tagName) && !leaf.querySelector("br")) {
      var linebox = root.ownerDocument.createElement("br"); linebox.setAttribute("data-editor-linebox", "true"); leaf.appendChild(linebox);
    }
    var point = pointAt(leaf, offset), selection = root.ownerDocument.defaultView.getSelection();
    var range = root.ownerDocument.createRange();
    range.setStart(point.node, point.offset); range.collapse(true);
    root.focus(); selection.removeAllRanges(); selection.addRange(range);
  }

  function splitLeaf(root, leaf, next) {
    var selection = root.ownerDocument.defaultView.getSelection();
    if (!selection || !selection.rangeCount) return false;
    var range = selection.getRangeAt(0);
    if (!leaf.contains(range.startContainer) || !leaf.contains(range.endContainer)) return false;
    range.deleteContents();
    var tail = range.cloneRange();
    tail.setEnd(leaf, leaf.childNodes.length);
    var contents = tail.extractContents();
    next.appendChild(contents);
    leaf.parentNode.insertBefore(next, leaf.nextSibling);
    return true;
  }

  function afterInline(root, node) {
    var text = node.nextSibling;
    if (!text || text.nodeType !== 3) {
      text = root.ownerDocument.createTextNode(""); node.parentNode.insertBefore(text, node.nextSibling);
    }
    var range = root.ownerDocument.createRange(); range.setStart(text, 0); range.collapse(true);
    var selection = root.ownerDocument.defaultView.getSelection(); selection.removeAllRanges(); selection.addRange(range);
    // The outside edge of an inline token owns subsequent plain typing. Native
    // contenteditable otherwise inherits formatting from the token on the left.
    typingBoundaries.set(root, { node: text, offset: 0 });
  }

  function textRun(root) {
    var selection = root.ownerDocument.defaultView.getSelection();
    if (!selection || !selection.isCollapsed || !selection.rangeCount) return null;
    var range = selection.getRangeAt(0), node = range.startContainer, offset = range.startOffset;
    if (node.nodeType !== 3) {
      node = node.childNodes[offset - 1];
      if (!node || node.nodeType !== 3) return null;
      offset = node.data.length;
    }
    if (!root.contains(node)) return null;
    var first = node;
    while (first.previousSibling && first.previousSibling.nodeType === 3) first = first.previousSibling;
    var prefix = range.cloneRange(); prefix.setStart(first, 0); prefix.setEnd(node, offset);
    return { range: prefix, before: prefix.toString(), node: node, offset: offset, parent: node.parentElement };
  }

  function convertInline(root, trigger, render) {
    if (trigger && !/^[*~`=$)\]_>]$/.test(trigger)) return false;
    var run = textRun(root);
    if (!run || run.parent.closest("pre, code, kbd, a, .md-raw-inline, .md-frontmatter, .md-footnotes")) return false;
    if (trigger === "*" && /\*\*[^*\s][^*]*$/.test(run.before)) return false;
    if (trigger === "$" && /\$\$[^$]*\$?$/.test(run.before)) return false;
    var holder = root.ownerDocument.createElement("span"); holder.innerHTML = render(run.before + trigger);
    if (!holder.querySelector("strong, em, del, mark, code, a, img, .image-fallback, [data-md-wiki-target], [data-md-footnote-ref]")) return false;
    var fragment = root.ownerDocument.createDocumentFragment();
    while (holder.firstChild) fragment.appendChild(holder.firstChild);
    var last = fragment.lastChild;
    run.range.deleteContents(); run.range.insertNode(fragment);
    afterInline(root, last);
    return true;
  }

  function createAutoPairs(root) {
    var pairs = [], openers = { "(": ")", "[": "]", "{": "}", '"': '"', "'": "'" };
    return function (event, enabled) {
      if (!enabled || event.ctrlKey || event.metaKey || event.altKey) return false;
      var selection = root.ownerDocument.defaultView.getSelection();
      if (!selection || !selection.isCollapsed || !selection.rangeCount) return false;
      var range = selection.getRangeAt(0), leaf = leafOf(root, range.startContainer);
      if (leaf === root || leaf.closest("pre, code, kbd, a, .md-raw-inline, .md-frontmatter, .md-footnotes")) return false;
      pairs = pairs.filter(function (pair) { return root.contains(pair.close) && pair.close.data.charAt(0) === pair.character; });
      for (var i = pairs.length - 1; i >= 0; i--) {
        var pair = pairs[i];
        if (pair.character === event.key && leaf.contains(pair.close) && offsetAt(leaf, range.startContainer, range.startOffset) === offsetAt(leaf, pair.close, 0)) {
          range.setStart(pair.close, 1); range.collapse(true); selection.removeAllRanges(); selection.addRange(range);
          pairs.splice(i, 1); return true;
        }
      }
      if (event.key === "Backspace") {
        var run = textRun(root);
        for (var j = pairs.length - 1; run && j >= 0; j--) {
          var empty = pairs[j];
          if (run.node === empty.open && run.offset === empty.open.data.length && empty.open.data.slice(-1) === empty.opening && offsetAt(leaf, range.startContainer, range.startOffset) === offsetAt(leaf, empty.close, 0)) {
            range.setStart(empty.open, empty.open.data.length - 1); range.setEnd(empty.close, 1); range.deleteContents(); range.collapse(true);
            selection.removeAllRanges(); selection.addRange(range); pairs.splice(j, 1); return true;
          }
        }
        return false;
      }
      var close = openers[event.key];
      if (!close) return false;
      var current = textRun(root);
      if ((event.key === '"' || event.key === "'") && current && /[\w\u00c0-\uffff]/.test(current.before.slice(-1))) return false;
      var opening = root.ownerDocument.createTextNode(event.key), closing = root.ownerDocument.createTextNode(close);
      range.insertNode(closing); range.insertNode(opening); range.setStart(opening, 1); range.collapse(true);
      selection.removeAllRanges(); selection.addRange(range);
      pairs.push({ open: opening, close: closing, opening: event.key, character: close });
      return true;
    };
  }

  function ensureTrailingParagraph(root, options) {
    var selection = root.ownerDocument.defaultView.getSelection(), retained = null;
    Array.prototype.forEach.call(root.querySelectorAll(".trailing-paragraph"), function (node) {
      var selected = selection && (node.contains(selection.anchorNode) || node.contains(selection.focusNode));
      if (node.textContent.length || selected && node !== root.lastElementChild) {
        node.classList.remove("trailing-paragraph"); node.removeAttribute("data-placeholder");
      } else if (options.editable && node === root.lastElementChild && !retained) retained = node;
      else node.remove();
    });
    if (!options.editable) return null;
    if (!retained) {
      retained = root.ownerDocument.createElement("p"); retained.className = "trailing-paragraph";
      var linebox = root.ownerDocument.createElement("br"); linebox.setAttribute("data-editor-linebox", "true"); retained.appendChild(linebox); root.appendChild(retained);
    }
    retained.setAttribute("data-placeholder", options.placeholder || "");
    return retained;
  }

  function createSourceProjection(root, markdown, blocks, serialize) {
    function nodes() {
      return Array.prototype.filter.call(root.children, function (node) { return !node.classList.contains("trailing-paragraph"); });
    }
    var elements = nodes(), entries = [], previousEnd = 0;
    if (elements.length !== blocks.length) return null;
    for (var i = 0; i < blocks.length; i++) {
      var block = blocks[i];
      if (!isFinite(block.sourceStart) || !isFinite(block.sourceEnd) || typeof block.sourceStart !== "number" || typeof block.sourceEnd !== "number" || block.sourceStart < previousEnd || block.sourceEnd > markdown.length || block.sourceEnd <= block.sourceStart) return null;
      var rendered = serialize(elements[i]), expected = serialize(block.rendered);
      if (rendered !== expected) return null;
      entries.push({ node: elements[i], start: block.sourceStart, end: block.sourceEnd, rendered: rendered });
      previousEnd = block.sourceEnd;
    }
    return {
      patch: function (source) {
        if (source !== markdown) return null;
        var current = nodes(), replacements = [], delta = 0, changed = false;
        if (current.length !== entries.length) return null;
        for (var n = 0; n < entries.length; n++) {
          var entry = entries[n];
          if (entry.node !== current[n]) return null;
          var value = serialize(current[n]);
          replacements.push({ start: entry.start, end: entry.end, value: value, changed: value !== entry.rendered });
          if (value !== entry.rendered) changed = true;
        }
        // Explicit no-edit serializer probes retain their existing contract.
        if (!changed) return null;
        for (var r = replacements.length - 1; r >= 0; r--) {
          var replacement = replacements[r];
          if (replacement.changed) source = source.slice(0, replacement.start) + replacement.value + source.slice(replacement.end);
        }
        for (var e = 0; e < entries.length; e++) {
          var edit = replacements[e], item = entries[e];
          item.start += delta;
          if (edit.changed) {
            item.end = item.start + edit.value.length;
            item.rendered = edit.value;
            delta += edit.value.length - (edit.end - edit.start);
          } else item.end += delta;
        }
        markdown = source;
        return source;
      }
    };
  }

  function create(options) {
    var root = options.root, adapter = options.sourceAdapter;
    var version = 0, documentId = options.documentId || "document", content = adapter.read();
    var composition = { active: false, pending: false, data: "", documentId: documentId };
    var timer = null, disposed = false, flushing = false, depth = 0;
    var removers = [];
    var autoPair = createAutoPairs(root);

    function listen(type, handler, captureEvent) {
      root.addEventListener(type, handler, !!captureEvent);
      removers.push(function () { root.removeEventListener(type, handler, !!captureEvent); });
    }
    function snapshot() {
      return { documentId: documentId, version: version, markdown: content, selection: capture(root), composition: { active: composition.active, pending: composition.pending } };
    }
    function commit(reason) {
      var next = adapter.read();
      if (next === content) return false;
      content = next; version++;
      if (options.onCommit) options.onCommit(snapshot(), reason);
      return true;
    }
    function flush(reason) {
      if (disposed || flushing) return false;
      if (composition.active && reason !== "boundary") return false;
      flushing = true;
      try {
        clearTimeout(timer); timer = null;
        composition.active = false; composition.pending = false;
        if (adapter.flush) adapter.flush(reason || "flush");
        return commit(reason || "flush");
      } finally { flushing = false; }
    }
    function dispatch(reason, operation) {
      if (disposed || composition.active || composition.pending) return false;
      if (depth) return operation();
      flush("before-" + reason);
      if (adapter.beforeEdit) adapter.beforeEdit(reason);
      depth++;
      try { return operation(); }
      finally { depth--; flush(reason); }
    }
    function composing(event) {
      return composition.active || composition.pending || !!(event && (event.isComposing || event.keyCode === 229 || event.which === 229));
    }
    listen("compositionstart", function () {
      flush("boundary");
      if (adapter.beforeEdit) adapter.beforeEdit("composition");
      composition.active = true; composition.documentId = documentId; composition.data = "";
      if (adapter.cancelPending) adapter.cancelPending();
    });
    listen("compositionupdate", function (event) { composition.data = event.data || ""; });
    listen("compositionend", function (event) {
      composition.active = false; composition.pending = true; composition.data = event.data || "";
      var expectedDocument = composition.documentId;
      clearTimeout(timer);
      timer = setTimeout(function () {
        if (!disposed && documentId === expectedDocument) flush("composition");
      }, 0);
    });
    listen("keydown", function (event) {
      if (composing(event)) event.stopImmediatePropagation();
    }, true);
    function plainInput(text, event) {
      var boundary = typingBoundaries.get(root), selection = root.ownerDocument.defaultView.getSelection();
      if (!boundary || composing(event) || !selection || !selection.isCollapsed || selection.anchorNode !== boundary.node || selection.anchorOffset !== boundary.offset || !root.contains(boundary.node)) return false;
      dispatch("plain-input", function () {
        var range = selection.getRangeAt(0), node = root.ownerDocument.createTextNode(text);
        range.insertNode(node); range.setStart(node, text.length); range.collapse(true); selection.removeAllRanges(); selection.addRange(range);
        // A delimiter begins a new editable Markdown run. Its later closing
        // key must reach the product's conversion handler.
        if (/^[*~`=$]$/.test(text)) typingBoundaries.delete(root);
        else typingBoundaries.set(root, { node: node, offset: text.length });
        if (adapter.didInput) adapter.didInput();
      });
      event.preventDefault(); return true;
    }
    listen("beforeinput", function (event) {
      if (event.cancelable && event.inputType === "insertText" && event.data) plainInput(event.data, event);
    });
    listen("keydown", function (event) {
      if (event.key && event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey && !/[()[\]{}"']/.test(event.key) && plainInput(event.key, event)) event.stopImmediatePropagation();
    }, true);
    return {
      dispatch: dispatch, flush: flush, snapshot: snapshot, isComposing: composing,
      autoPair: autoPair,
      adopt: function (key) { flush("boundary"); documentId = key || documentId; content = adapter.read(); version++; },
      dispose: function () { if (disposed) return; flush("boundary"); disposed = true; clearTimeout(timer); removers.forEach(function (remove) { remove(); }); }
    };
  }

  var api = { version: "1.2.0", create: create, source: { createProjection: createSourceProjection }, selection: { capture: capture, restore: restore, place: place, afterInline: afterInline, offsetAt: offsetAt, pointAt: pointAt, textLength: textLength }, convertInline: convertInline, textRun: textRun, splitLeaf: splitLeaf, ensureTrailingParagraph: ensureTrailingParagraph };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else host.EditorCore = api;
}(typeof window !== "undefined" ? window : this));
