(function (host) {
  "use strict";

  var leafSelector = "p, h1, h2, h3, h4, h5, h6, li, td, th, pre";
  var decorationSelector = "input, button, .code-line-no, .md-math-tooltip, [data-editor-decoration]";
  var nextNodeId = 0;

  function ignored(node) {
    return node.nodeType === 1 && node.matches && node.matches(decorationSelector);
  }

  function textLength(node) {
    if (ignored(node)) return 0;
    if (node.nodeType === 3) return node.data.length;
    if (node.nodeType === 1 && node.tagName === "BR") return 1;
    var count = 0;
    for (var child = node.firstChild; child; child = child.nextSibling) count += textLength(child);
    return count;
  }

  function textFingerprint(node) {
    var hash = 2166136261;
    function walk(current) {
      if (ignored(current)) return;
      var value = current.nodeType === 3 ? current.data : current.nodeType === 1 && current.tagName === "BR" ? "\n" : null;
      if (value !== null) {
        for (var i = 0; i < value.length; i++) hash = ((hash * 31) ^ value.charCodeAt(i)) >>> 0;
      } else for (var child = current.firstChild; child; child = child.nextSibling) walk(child);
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
        else for (var i = 0; i < Math.min(offset, current.childNodes.length); i++) count += textLength(current.childNodes[i]);
        found = true;
        return;
      }
      if (current.nodeType === 3 || (current.nodeType === 1 && current.tagName === "BR")) count += textLength(current);
      else for (var child = current.firstChild; child; child = child.nextSibling) walk(child);
    }
    walk(root);
    return found ? count : null;
  }

  function pointAt(root, offset) {
    var remaining = Math.max(0, Math.min(Number(offset) || 0, textLength(root))), found = null;
    function walk(node) {
      if (found || ignored(node)) return;
      if (node.nodeType === 3) {
        if (remaining <= node.data.length) { found = { node: node, offset: remaining }; return; }
        remaining -= node.data.length;
      } else if (node.nodeType === 1 && node.tagName === "BR") {
        var index = Array.prototype.indexOf.call(node.parentNode.childNodes, node);
        if (remaining <= 1) { found = { node: node.parentNode, offset: index + remaining }; return; }
        remaining--;
      } else for (var child = node.firstChild; child; child = child.nextSibling) walk(child);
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
      if (!leaf.getAttribute("data-editor-node")) leaf.setAttribute("data-editor-node", "leaf-" + (++nextNodeId));
      return { id: leaf.getAttribute("data-editor-node"), path: nodePath(root, leaf), offset: offsetAt(leaf, node, offset), fingerprint: textFingerprint(leaf) };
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
    return true;
  }

  function place(root, leaf, offset) {
    if (textLength(leaf) === 0 && /^(P|H[1-6]|LI|TD|TH)$/.test(leaf.tagName)) leaf.appendChild(root.ownerDocument.createElement("br"));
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
      retained.appendChild(root.ownerDocument.createElement("br")); root.appendChild(retained);
    }
    retained.setAttribute("data-placeholder", options.placeholder || "");
    return retained;
  }

  function create(options) {
    var root = options.root, adapter = options.sourceAdapter;
    var version = 0, documentId = options.documentId || "document", content = adapter.read();
    var composition = { active: false, pending: false, data: "", documentId: documentId };
    var timer = null, disposed = false, flushing = false, depth = 0;
    var removers = [];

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
    return {
      dispatch: dispatch, flush: flush, snapshot: snapshot, isComposing: composing,
      adopt: function (key) { flush("boundary"); documentId = key || documentId; content = adapter.read(); version++; },
      dispose: function () { if (disposed) return; flush("boundary"); disposed = true; clearTimeout(timer); removers.forEach(function (remove) { remove(); }); }
    };
  }

  var api = { version: "1.0.0", create: create, selection: { capture: capture, restore: restore, place: place, offsetAt: offsetAt, pointAt: pointAt, textLength: textLength }, splitLeaf: splitLeaf, ensureTrailingParagraph: ensureTrailingParagraph };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else host.EditorCore = api;
}(typeof window !== "undefined" ? window : this));
