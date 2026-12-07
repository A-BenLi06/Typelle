(function (host) {
  "use strict";

  var leafSelector = "p, h1, h2, h3, h4, h5, h6, li, td, th, pre";
  var decorationSelector = "input, button, .code-line-no, .md-math-tooltip, [data-editor-decoration]";
  var nextNodeId = 0;
  var leafIds = new WeakMap();
  var typingBoundaries = new WeakMap();
  var codeHighlights = new WeakMap();
  var sourceProjections = new WeakMap();
  var codeLanguageCatalog = host.EditorCodeLanguages || (typeof module !== "undefined" && module.exports ? require("./code-language-catalog.js") : { languages: [], aliases: {} });
  var codeLanguageAliases = { node: "javascript", py3: "python", golang: "go", posh: "powershell", "f#": "fsharp", htm: "xml", vue: "xml", xaml: "xml", "shell-script": "bash", make: "makefile", toml: "ini", vb: "vbnet", dotnet: "vbnet", asm: "x86asm", nasm: "x86asm" };
  var codeOpeners = { "(": ")", "[": "]", "{": "}" };

  function ignored(node) {
    if (node.nodeType === 3 && !node.data.trim()) {
      var previous = node.previousSibling, next = node.nextSibling;
      var blocks = /^(P|H[1-6]|UL|OL|LI|BLOCKQUOTE|PRE|TABLE|DIV|SECTION)$/;
      if ((previous && previous.nodeType === 1 && blocks.test(previous.tagName)) || (next && next.nodeType === 1 && blocks.test(next.tagName))) return true;
    }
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
    offset = Math.max(0, Math.floor(Number(offset) || 0));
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
    var remaining = Math.floor(Math.max(0, Math.min(Number(offset) || 0, textLength(root)))), found = null;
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
      var gap = leaf.tagName === "P" && textLength(leaf) === 0 ? {
        parent: nodePath(root, leaf.parentNode), index: Array.prototype.indexOf.call(leaf.parentNode.children, leaf),
        previous: leaf.previousElementSibling ? textFingerprint(leaf.previousElementSibling) : null,
        next: leaf.nextElementSibling ? textFingerprint(leaf.nextElementSibling) : null
      } : null;
      if (gap && leaf.parentNode.getAttribute("data-md-list-continuation") === "true" && leaf.parentNode.children.length === 1) {
        var container = leaf.parentNode, owner = container.parentNode;
        gap.container = { parent: nodePath(root, owner), index: Array.prototype.indexOf.call(owner.childNodes, container),
          fingerprint: textFingerprint(owner), indent: container.getAttribute("data-md-indent") };
      }
      var emptyBefore = 0, sibling = leaf.previousElementSibling;
      while (sibling && sibling.tagName === "P" && textLength(sibling) === 0) { emptyBefore++; sibling = sibling.previousElementSibling; }
      return { id: leaf.getAttribute("data-editor-node"), path: nodePath(root, leaf), position: position, offset: offsetAt(leaf, node, offset), fingerprint: textFingerprint(leaf), edge: edge, gap: gap, emptyBefore: emptyBefore };
    }
    var anchor = endpoint(selection.anchorNode, selection.anchorOffset);
    return { anchor: anchor, focus: selection.isCollapsed ? anchor : endpoint(selection.focusNode, selection.focusOffset), scrollTop: root.scrollTop };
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
        // An empty paragraph is an insertion boundary before it has Markdown
        // content. History may need to reconstruct it between unchanged blocks.
        if (!leaf && value.gap) {
          var parent = pathNode(root, value.gap.parent);
          if (parent && parent.nodeType !== 1) parent = null;
          // An empty list continuation is a view insertion boundary, just like
          // an empty paragraph. Its wrapper has no serialized source yet.
          if (value.gap.container && (!parent || !parent.hasAttribute("data-md-list-continuation"))) {
            var saved = value.gap.container, owner = pathNode(root, saved.parent);
            if (owner && owner.tagName === "LI" && textFingerprint(owner) === saved.fingerprint) {
              parent = root.ownerDocument.createElement("div"); parent.className = "md-list-continuation";
              parent.setAttribute("data-md-list-continuation", "true"); parent.setAttribute("data-md-indent", saved.indent);
              owner.insertBefore(parent, owner.childNodes[saved.index] || null);
            }
          }
          var next = parent && parent.children[value.gap.index];
          var previous = parent && (next ? next.previousElementSibling : parent.lastElementChild);
          if (parent && (previous ? textFingerprint(previous) : null) === value.gap.previous && (next ? textFingerprint(next) : null) === value.gap.next) {
            leaf = root.ownerDocument.createElement("p"); parent.insertBefore(leaf, next || null);
            leaf.setAttribute("data-editor-node", value.id); leafIds.set(leaf, value.id);
          }
        }
      }
      if (leaf && exactDocument && value.emptyBefore) {
        var existing = 0, beforeLeaf = leaf.previousElementSibling;
        while (beforeLeaf && beforeLeaf.tagName === "P" && textLength(beforeLeaf) === 0) { existing++; beforeLeaf = beforeLeaf.previousElementSibling; }
        while (existing++ < value.emptyBefore) {
          var empty = root.ownerDocument.createElement("p"); leaf.parentNode.insertBefore(empty, leaf); editablePoint(root, empty, 0);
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
      return leaf && value.offset !== null ? editablePoint(root, leaf, value.offset) : null;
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

  function editablePoint(root, leaf, offset) {
    var emptyBody = textLength(leaf) === 0, linebox = null;
    if (leaf.tagName === "LI") {
      var body = leaf.cloneNode(true);
      Array.prototype.forEach.call(body.querySelectorAll("ul, ol, [data-md-list-continuation]"), function (node) { node.parentNode.removeChild(node); });
      emptyBody = textLength(body) === 0;
    }
    if (emptyBody && /^(P|H[1-6]|LI|TD|TH)$/.test(leaf.tagName)) {
      for (var i = 0; i < leaf.childNodes.length; i++) if (leaf.childNodes[i].nodeName === "BR") { linebox = leaf.childNodes[i]; break; }
      if (!linebox) {
        linebox = root.ownerDocument.createElement("br"); linebox.setAttribute("data-editor-linebox", "true"); leaf.insertBefore(linebox, leaf.firstChild);
      }
    }
    if (!emptyBody && /^(P|H[1-6]|LI|TD|TH)$/.test(leaf.tagName)) {
      var last = leaf.lastChild;
      while (last && last.nodeType === 3 && !last.data) last = last.previousSibling;
      if (last && last.nodeName === "BR" && !last.hasAttribute("data-editor-linebox")) {
        var trailing = root.ownerDocument.createElement("br"); trailing.setAttribute("data-editor-linebox", "true"); leaf.appendChild(trailing);
      }
    }
    return linebox ? { node: leaf, offset: Array.prototype.indexOf.call(leaf.childNodes, linebox) } : pointAt(leaf, offset);
  }

  function revealTableCell(cell) {
    var scroller = cell.closest(".md-table-scroll");
    if (!scroller || scroller.scrollWidth <= scroller.clientWidth) return;
    var viewport = scroller.getBoundingClientRect(), bounds = cell.getBoundingClientRect();
    var scale = (viewport.right - viewport.left) / scroller.offsetWidth;
    if (!scale) return;
    var left = viewport.left + scroller.clientLeft * scale, right = left + scroller.clientWidth * scale;
    if (bounds.left < left) scroller.scrollLeft -= (left - bounds.left) / scale;
    else if (bounds.right > right) scroller.scrollLeft += Math.min(bounds.left - left, bounds.right - right) / scale;
  }

  function place(root, leaf, offset) {
    var point = editablePoint(root, leaf, offset), selection = root.ownerDocument.defaultView.getSelection();
    var range = root.ownerDocument.createRange();
    range.setStart(point.node, point.offset); range.collapse(true);
    root.focus(); selection.removeAllRanges(); selection.addRange(range);
    if (/^(TD|TH)$/.test(leaf.tagName)) revealTableCell(leaf);
  }

  function splitLeaf(root, leaf, next) {
    var selection = root.ownerDocument.defaultView.getSelection();
    if (!selection || !selection.rangeCount) return false;
    var range = selection.getRangeAt(0);
    if (!leaf.contains(range.startContainer) || !leaf.contains(range.endContainer)) return false;
    var originalEmpty = new WeakMap();
    Array.prototype.forEach.call(leaf.querySelectorAll("strong, b, em, i, del, s, mark, code, a, u, sup, sub"), function (node) {
      if (!textLength(node)) originalEmpty.set(node, true);
    });
    range.deleteContents();
    var tail = range.cloneRange();
    tail.setEnd(leaf, leaf.childNodes.length);
    var contents = tail.extractContents();
    next.appendChild(contents);
    // Range extraction clones inline ancestors at the split. Empty clones
    // are insertion boundaries, not literal pairs of Markdown delimiters.
    [leaf, next].forEach(function (part) {
      var inline = part.querySelectorAll("strong, b, em, i, del, s, mark, code, a, u, sup, sub");
      for (var i = inline.length - 1; i >= 0; i--) {
        var node = inline[i];
        if (!originalEmpty.has(node) && !textLength(node) && !node.querySelector("img, [data-md-inline-math]") && !node.hasAttribute("id")) node.parentNode.removeChild(node);
      }
    });
    if (textLength(leaf) === 0) editablePoint(root, leaf, 0);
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

  function listContext(root, node) {
    var leaf = leafOf(root, node), item = leaf.closest && leaf.closest("li");
    if (!item || !root.contains(item) || leaf.closest("table, pre, .md-footnotes") || !/^(UL|OL)$/.test(item.parentNode.tagName)) return null;
    if (leaf !== item && !(leaf.tagName === "P" && leaf.parentNode.getAttribute("data-md-list-continuation") === "true" && leaf.parentNode.parentNode === item)) return null;
    return { leaf: leaf, item: item };
  }

  function listChild(node) {
    return node.nodeType === 1 && (node.matches("ul, ol") || node.hasAttribute("data-md-list-continuation"));
  }

  function listBodyEnd(item) {
    for (var i = 0; i < item.childNodes.length; i++) if (listChild(item.childNodes[i])) return i;
    return item.childNodes.length;
  }

  function listBodyLength(item) {
    return offsetAt(item, item, listBodyEnd(item));
  }

  function hasListRange(root, range) {
    var start = listContext(root, range.startContainer), end = listContext(root, range.endContainer);
    return !!(start && end && start.item !== end.item && start.leaf === start.item && end.leaf === end.item && start.item.parentNode === end.item.parentNode);
  }

  function updateListDepths(root, item, delta) {
    Array.prototype.forEach.call(item.querySelectorAll("[data-md-list-continuation]"), function (node) {
      node.setAttribute("data-md-indent", String(Math.max(0, (Number(node.getAttribute("data-md-indent")) || 0) + delta)));
    });
    [item].concat(Array.prototype.slice.call(item.querySelectorAll("li"))).forEach(function (node) {
      if (node.tagName !== "LI") return;
      var depth = 0;
      for (var parent = node.parentElement; parent && parent !== root; parent = parent.parentElement) if (parent.tagName === "LI") depth++;
      node.setAttribute("data-md-indent", String(depth)); node.style.marginLeft = "";
    });
  }

  function listIndent(root, outdent) {
    var selection = root.ownerDocument.defaultView.getSelection();
    if (!selection || !selection.rangeCount) return null;
    var range = selection.getRangeAt(0), start = listContext(root, range.startContainer), end = listContext(root, range.endContainer);
    if (!start || !end || start.item !== end.item) return null;
    var item = start.item;
    var list = item.parentElement, parentItem = list && list.parentElement;
    if (!list || !/^(UL|OL)$/.test(list.tagName)) return null;
    var bookmark = capture(root), oldDepth = Number(item.getAttribute("data-md-indent")) || 0;
    if (outdent) {
      if (!parentItem || parentItem.tagName !== "LI") return { changed: false };
      // Following siblings remain children of the promoted item, preserving order.
      var following = list.cloneNode(false);
      while (item.nextSibling) following.appendChild(item.nextSibling);
      parentItem.parentNode.insertBefore(item, parentItem.nextSibling);
      if (following.children.length) item.appendChild(following);
      if (!list.children.length) list.parentNode.removeChild(list);
    } else {
      var previous = item.previousElementSibling;
      if (!previous || previous.tagName !== "LI") return { changed: false };
      var nested = previous.lastElementChild;
      if (!nested || nested.tagName !== list.tagName) {
        nested = list.cloneNode(false);
        if (nested.tagName === "OL") {
          var marker = item.getAttribute("data-md-marker") || "", number = /^([0-9]+)[.)]$/.exec(marker);
          if (number) nested.setAttribute("start", number[1]);
        }
        previous.appendChild(nested);
      }
      nested.appendChild(item);
    }
    function depth(node) {
      var value = 0;
      for (var parent = node.parentElement; parent && parent !== root; parent = parent.parentElement) if (parent.tagName === "LI") value++;
      return value;
    }
    var delta = depth(item) - oldDepth;
    updateListDepths(root, item, delta);
    return { changed: true, bookmark: bookmark };
  }

  function listKey(root, event, options) {
    var selection = root.ownerDocument.defaultView.getSelection();
    if (!selection || !selection.rangeCount || !/^(Enter|Backspace|Delete)$/.test(event.key)) return null;
    var range = selection.getRangeAt(0), start = listContext(root, range.startContainer), end = listContext(root, range.endContainer);
    if (!start || !end) return null;
    var item = start.item, leaf = start.leaf, doc = root.ownerDocument;
    var offset = offsetAt(leaf, range.startContainer, range.startOffset), tail, target, wrapper;
    function result(node, position) { return { changed: true, target: node, offset: position }; }
    function newItem() { return options.createItem(item); }
    function clearLineboxes(node) {
      Array.prototype.forEach.call(node.querySelectorAll("br[data-editor-linebox]"), function (br) {
        if (leafOf(root, br) === node) br.parentNode.removeChild(br);
      });
    }
    function headInto(from, to) {
      while (from.firstChild && !listChild(from.firstChild)) {
        var child = from.firstChild;
        if (ignored(child)) from.removeChild(child); else to.appendChild(child);
      }
    }
    function softTail(fragment) {
      var paragraph = doc.createElement("p"), continuation = doc.createElement("div");
      continuation.className = "md-list-continuation"; continuation.setAttribute("data-md-list-continuation", "true");
      continuation.setAttribute("data-md-indent", String((Number(item.getAttribute("data-md-indent")) || 0) + 1));
      headInto(fragment, paragraph); continuation.appendChild(paragraph); item.appendChild(continuation); item.appendChild(fragment);
      editablePoint(root, item, 0);
      return result(paragraph, 0);
    }
    if (start.item !== end.item) {
      // Item heads in one list own the range. Delete selected subtrees and keep
      // the ending item's unselected descendants, without native DOM merging.
      if (leaf !== item || end.leaf !== end.item || item.parentNode !== end.item.parentNode) return null;
      var last = end.item, after = range.cloneRange(); after.setEnd(last, last.childNodes.length); after.setStart(range.endContainer, range.endOffset);
      tail = after.extractContents();
      var head = range.cloneRange(); head.setEnd(item, item.childNodes.length); head.deleteContents();
      var cursor = item.nextSibling;
      while (cursor) { var next = cursor.nextSibling; cursor.parentNode.removeChild(cursor); if (cursor === last) break; cursor = next; }
      if (event.key === "Enter" && event.shiftKey) return softTail(tail);
      if (event.key === "Enter") {
        target = newItem(); target.appendChild(tail); item.parentNode.insertBefore(target, item.nextSibling);
        editablePoint(root, item, 0); return result(target, 0);
      }
      item.appendChild(tail); return result(item, offset);
    }
    if (leaf !== end.leaf) return null;
    if (event.key === "Enter") {
      if (leaf === item) {
        if (!event.shiftKey) return null;
        range.deleteContents();
        var remaining = range.cloneRange(); remaining.setEnd(item, item.childNodes.length);
        return softTail(remaining.extractContents());
      }
      if (event.shiftKey) {
        range.deleteContents(); range.insertNode(doc.createElement("br")); return result(leaf, offset + 1);
      }
      range.deleteContents();
      var remainder = range.cloneRange(); remainder.setEnd(leaf, leaf.childNodes.length);
      target = newItem(); target.appendChild(remainder.extractContents());
      wrapper = leaf.parentNode;
      var following = wrapper.cloneNode(false);
      while (leaf.nextSibling) following.appendChild(leaf.nextSibling);
      if (following.childNodes.length) target.appendChild(following);
      while (wrapper.nextSibling) target.appendChild(wrapper.nextSibling);
      item.parentNode.insertBefore(target, item.nextSibling);
      if (textLength(leaf) === 0) {
        wrapper.removeChild(leaf); if (!wrapper.children.length) item.removeChild(wrapper);
      }
      return result(target, 0);
    }
    if (!selection.isCollapsed) return null;
    var previous, followingLeaf;
    if (leaf !== item) {
      wrapper = leaf.parentNode;
      if (event.key === "Backspace" && offset === 0) {
        previous = leaf.previousElementSibling || (wrapper === item.childNodes[listBodyEnd(item)] ? item : null);
        followingLeaf = leaf;
      } else if (event.key === "Delete" && offset === textLength(leaf)) {
        previous = leaf; followingLeaf = leaf.nextElementSibling;
      }
    } else {
      var bodyEnd = listBodyEnd(item), child = item.childNodes[bodyEnd];
      if (event.key === "Backspace" && offset === 0) {
        if (item.parentNode.parentNode.tagName === "LI") return listIndent(root, true);
        previous = item.previousElementSibling; followingLeaf = item;
        if (!previous) {
          target = doc.createElement("p"); headInto(item, target);
          var list = item.parentNode, container = list.parentNode.matches(".md-list-block") ? list.parentNode : list, parent = container.parentNode;
          parent.insertBefore(target, container);
          while (item.firstChild) { var extra = item.firstChild; parent.insertBefore(extra, container); updateListDepths(root, extra, -1); }
          item.parentNode.removeChild(item);
          if (!list.children.length) parent.removeChild(container);
          else if (list.tagName === "OL") {
            var number = /^([0-9]+)[.)]$/.exec(list.firstElementChild.getAttribute("data-md-marker") || "");
            if (number) list.setAttribute("start", number[1]);
          }
          return result(target, 0);
        }
        if (listBodyEnd(previous) !== previous.childNodes.length) return null;
      } else if (event.key === "Delete" && offset === listBodyLength(item)) {
        previous = item;
        if (child && child.nodeType === 1 && child.hasAttribute("data-md-list-continuation")) followingLeaf = child.firstElementChild;
        else if (!child) followingLeaf = item.nextElementSibling;
      }
    }
    if (!previous || !followingLeaf || !/^(LI|P)$/.test(followingLeaf.tagName)) return null;
    var position = previous.tagName === "LI" ? listBodyLength(previous) : textLength(previous);
    clearLineboxes(previous);
    var insertion = previous.tagName === "LI" ? previous.childNodes[listBodyEnd(previous)] : null;
    var content = doc.createDocumentFragment(); headInto(followingLeaf, content);
    previous.insertBefore(content, insertion || null);
    if (followingLeaf.tagName === "LI") while (followingLeaf.firstChild) previous.appendChild(followingLeaf.firstChild);
    wrapper = followingLeaf.parentNode; wrapper.removeChild(followingLeaf);
    if (wrapper.hasAttribute("data-md-list-continuation") && !wrapper.children.length) wrapper.parentNode.removeChild(wrapper);
    return result(previous, position);
  }

  function tableTab(root, backwards) {
    var selection = root.ownerDocument.defaultView.getSelection();
    if (!selection || !selection.rangeCount) return null;
    var cell = leafOf(root, selection.anchorNode);
    if (!cell || !/^(TD|TH)$/.test(cell.tagName) || cell.closest(".md-footnotes, .md-frontmatter")) return null;
    var table = cell.closest("table"), cells = Array.prototype.filter.call(table.querySelectorAll("td, th"), function (node) { return node.closest("table") === table; });
    var index = cells.indexOf(cell), target = cells[index + (backwards ? -1 : 1)];
    if (target) return { changed: false, target: target, offset: 0 };
    if (backwards) return { changed: false };
    var row = root.ownerDocument.createElement("tr"), sourceCells = cell.parentElement.children;
    Array.prototype.forEach.call(sourceCells, function (sourceCell) {
      var next = root.ownerDocument.createElement("td");
      ["style", "align", "data-md-align"].forEach(function (attribute) { if (sourceCell.hasAttribute(attribute)) next.setAttribute(attribute, sourceCell.getAttribute(attribute)); });
      row.appendChild(next);
    });
    var body = table.tBodies[0];
    if (!body) { body = root.ownerDocument.createElement("tbody"); table.appendChild(body); }
    body.appendChild(row);
    return { changed: true, target: row.firstElementChild, offset: 0 };
  }

  function tableKey(root, event) {
    var selection = root.ownerDocument.defaultView.getSelection();
    if (!selection || !selection.rangeCount) return null;
    var range = selection.getRangeAt(0), cell = leafOf(root, range.startContainer);
    if (!/^(TD|TH)$/.test(cell.tagName) || leafOf(root, range.endContainer) !== cell || cell.closest(".md-footnotes, .md-frontmatter")) return null;
    var offset = offsetAt(cell, range.startContainer, range.startOffset);
    if (event.key !== "Enter") {
      if (selection.isCollapsed && (event.key === "Backspace" && offset === 0 || event.key === "Delete" && offset === textLength(cell))) return { changed: false };
      return null;
    }
    if (event.shiftKey) {
      range.deleteContents();
      var br = root.ownerDocument.createElement("br"); br.setAttribute("data-md-html-inline", "br"); range.insertNode(br);
      return { changed: true, target: cell, offset: offset + 1 };
    }
    var table = cell.closest("table"), rows = Array.prototype.filter.call(table.rows, function (row) { return row.closest("table") === table; });
    var column = Array.prototype.indexOf.call(cell.parentNode.children, cell), nextRow = rows[rows.indexOf(cell.parentNode) + 1];
    if (nextRow) return { changed: false, target: nextRow.cells[column], offset: 0 };
    // Reuse the row-extension path, starting from the final cell of this table.
    var last = rows[rows.length - 1].lastElementChild;
    place(root, last, textLength(last));
    var appended = tableTab(root, false);
    appended.target = appended.target.parentNode.cells[column];
    return appended;
  }

  function paragraphKey(root, event) {
    var selection = root.ownerDocument.defaultView.getSelection();
    if (!selection || !selection.rangeCount) return null;
    var range = selection.getRangeAt(0), leaf = leafOf(root, range.startContainer);
    var endLeaf = leafOf(root, range.endContainer);
    if (!leaf || !/^(P|H[1-6])$/.test(leaf.tagName) || leaf.closest("li, table, pre, .md-footnotes, .md-frontmatter") || endLeaf.parentNode !== leaf.parentNode) return null;
    var offset = offsetAt(leaf, range.startContainer, range.startOffset);
    if (endLeaf !== leaf) {
      var cursor = leaf.nextElementSibling;
      while (cursor && cursor !== endLeaf && /^(P|H[1-6])$/.test(cursor.tagName)) cursor = cursor.nextElementSibling;
      if (cursor !== endLeaf || !/^(P|H[1-6])$/.test(endLeaf.tagName)) return null;
      if (event.key === "Enter" && !event.shiftKey && leaf.closest("blockquote")) return null;
      var after = range.cloneRange(); after.selectNodeContents(endLeaf); after.setStart(range.endContainer, range.endOffset);
      var tail = after.extractContents();
      var head = range.cloneRange(); head.setEnd(leaf, leaf.childNodes.length); head.deleteContents();
      cursor = leaf.nextElementSibling;
      while (cursor) { var nextSibling = cursor.nextElementSibling; cursor.parentNode.removeChild(cursor); if (cursor === endLeaf) break; cursor = nextSibling; }
      if (event.key === "Enter" && !event.shiftKey) {
        var split = root.ownerDocument.createElement("p"); split.appendChild(tail); leaf.parentNode.insertBefore(split, leaf.nextSibling);
        return { changed: true, target: split, offset: 0 };
      }
      if (event.key === "Enter") { leaf.appendChild(root.ownerDocument.createElement("br")); offset++; }
      leaf.appendChild(tail);
      return { changed: true, target: leaf, offset: offset };
    }
    if (event.key === "Enter") {
      if (!event.shiftKey && leaf.closest("blockquote")) return null;
      if (event.shiftKey) {
        range.deleteContents();
        var br = root.ownerDocument.createElement("br"); range.insertNode(br);
        return { changed: true, target: leaf, offset: offset + 1 };
      }
      var next = root.ownerDocument.createElement("p");
      if (/^H[1-6]$/.test(leaf.tagName) && selection.isCollapsed && offset === 0) {
        leaf.parentNode.insertBefore(next, leaf); return { changed: true, target: next, offset: 0 };
      }
      if (!splitLeaf(root, leaf, next)) return null;
      return { changed: true, target: next, offset: 0 };
    }
    if (!selection.isCollapsed) return null;
    var previous, following;
    if (event.key === "Backspace" && offset === 0) { previous = leaf.previousElementSibling; following = leaf; }
    else if (event.key === "Delete" && offset === textLength(leaf)) { previous = leaf; following = leaf.nextElementSibling; }
    if (!previous || !following || previous.tagName !== "P" || following.tagName !== "P") return null;
    var joinOffset = textLength(previous);
    Array.prototype.forEach.call(previous.querySelectorAll("br[data-editor-linebox]"), function (node) { node.parentNode.removeChild(node); });
    while (following.firstChild) previous.appendChild(following.firstChild);
    following.parentNode.removeChild(following);
    return { changed: true, target: previous, offset: joinOffset };
  }

  function codeText(node) {
    if (ignored(node)) return "";
    if (node.nodeType === 3) return node.data;
    if (node.nodeName === "BR") return node.hasAttribute("data-editor-linebox") ? "" : "\n";
    var lines = node.nodeName === "PRE" ? node.querySelectorAll(".code-row") : [];
    if (lines.length) return Array.prototype.map.call(lines, codeText).join("\n");
    var value = "";
    for (var child = node.firstChild; child; child = child.nextSibling) value += codeText(child);
    return value;
  }

  function codeContext(root) {
    var selection = root.ownerDocument.defaultView.getSelection();
    if (!selection || !selection.rangeCount) return null;
    var pre = leafOf(root, selection.anchorNode);
    if (pre.tagName !== "PRE" || pre.closest(".md-math, .md-diagram, .md-raw-block, .md-frontmatter, .md-footnotes") || !pre.contains(selection.focusNode)) return null;
    var anchor = offsetAt(pre, selection.anchorNode, selection.anchorOffset), focus = offsetAt(pre, selection.focusNode, selection.focusOffset);
    if (anchor === null || focus === null) return null;
    return { pre: pre, ownerDocument: pre.ownerDocument, language: pre.getAttribute("data-lang") || "", text: codeText(pre), anchor: anchor, focus: focus };
  }

  function reconcileCode(pre, value) {
    var doc = pre.ownerDocument, lines = String(value).split("\n"), elements = Array.prototype.slice.call(pre.querySelectorAll(".code-line"));
    var code = pre.querySelector("code"), prefix = 0, suffix = 0;
    if (!code || !elements.length) {
      code = doc.createElement("code");
      while (pre.firstChild) pre.removeChild(pre.firstChild);
      pre.appendChild(code); elements = [];
    }
    while (prefix < elements.length && prefix < lines.length && codeText(elements[prefix]) === lines[prefix]) prefix++;
    while (suffix < elements.length - prefix && suffix < lines.length - prefix && codeText(elements[elements.length - 1 - suffix]) === lines[lines.length - 1 - suffix]) suffix++;
    var oldCount = elements.length - prefix - suffix, newCount = lines.length - prefix - suffix;
    var before = suffix ? elements[elements.length - suffix].parentNode : null;
    for (var i = 0; i < Math.max(oldCount, newCount); i++) {
      var line = i < oldCount ? elements[prefix + i] : null;
      if (i >= newCount) { line.parentNode.parentNode.removeChild(line.parentNode); continue; }
      if (!line) {
        var row = doc.createElement("span"), number = doc.createElement("span");
        row.className = "code-row"; number.className = "code-line-no";
        line = doc.createElement("span"); line.className = "code-line";
        row.appendChild(number); row.appendChild(line); code.insertBefore(row, before);
      }
      line.textContent = lines[prefix + i];
      if (!line.firstChild) { var br = doc.createElement("br"); br.setAttribute("data-editor-linebox", "true"); line.appendChild(br); }
    }
    var highlights = (pre.getAttribute("data-md-code-highlight") || "").split(",");
    Array.prototype.forEach.call(code.children, function (row, index) {
      pruneCodeRow(row, row.querySelector(".code-line"));
      var number = row.querySelector(".code-line-no");
      if (number) {
        if (number.textContent !== String(index + 1)) number.textContent = String(index + 1);
        if (number.getAttribute("contenteditable") !== "false") number.setAttribute("contenteditable", "false");
        if (number.getAttribute("aria-hidden") !== "true") number.setAttribute("aria-hidden", "true");
      }
      var highlighted = highlights.indexOf(String(index + 1)) >= 0;
      if (row.classList.contains("is-highlighted") !== highlighted) row.classList.toggle("is-highlighted", highlighted);
    });
    pre.removeAttribute("data-hl-state");
  }

  function pruneCodeRow(row, line) {
    Array.prototype.slice.call(row.childNodes).forEach(function (child) {
      if (child !== line && !(child.nodeType === 1 && child.classList.contains("code-line-no"))) row.removeChild(child);
    });
  }

  function reconcileCodeInput(root) {
    var context = codeContext(root);
    if (!context) return false;
    var rows = context.pre.querySelectorAll(".code-row"), changed = Array.prototype.some.call(rows, function (row) {
      return Array.prototype.some.call(row.childNodes, function (child) {
        return child.nodeType !== 1 || !child.classList.contains("code-line") && !child.classList.contains("code-line-no");
      });
    });
    if (!changed) return false;
    var active = root.ownerDocument.activeElement, ownsFocus = active === root || root.contains(active);
    reconcileCode(context.pre, context.text);
    if (ownsFocus) selectCode(root, context.pre, context.anchor, context.focus);
    return true;
  }

  function selectCode(root, pre, anchorOffset, focusOffset) {
    var anchor = pointAt(pre, anchorOffset), focus = pointAt(pre, focusOffset), selection = root.ownerDocument.defaultView.getSelection();
    root.focus();
    if (selection.setBaseAndExtent) selection.setBaseAndExtent(anchor.node, anchor.offset, focus.node, focus.offset);
    else {
      var range = root.ownerDocument.createRange(); range.setStart(anchor.node, anchor.offset); range.collapse(true);
      selection.removeAllRanges(); selection.addRange(range);
      if (selection.extend) selection.extend(focus.node, focus.offset);
      else {
        var start = anchorOffset <= focusOffset ? anchor : focus, end = anchorOffset <= focusOffset ? focus : anchor;
        range.setStart(start.node, start.offset); range.setEnd(end.node, end.offset);
      }
    }
  }

  function applyCodeEdit(root, context, text, anchor, focus) {
    if (text === context.text) return { changed: false };
    reconcileCode(context.pre, text);
    selectCode(root, context.pre, anchor, focus);
    return { changed: true, bookmark: capture(root), codeBlock: context.pre };
  }

  function insertCodeText(root, text) {
    var context = codeContext(root);
    if (!context) return null;
    var start = Math.min(context.anchor, context.focus), end = Math.max(context.anchor, context.focus);
    text = String(text).replace(/\r\n?/g, "\n");
    return applyCodeEdit(root, context, context.text.slice(0, start) + text + context.text.slice(end), start + text.length, start + text.length);
  }

  function codeLanguageName(info) {
    var match = String(info || "").trim().match(/^([A-Za-z0-9_+#.-]+)/);
    return match ? match[1].toLowerCase() : "plaintext";
  }

  function codeLanguage(info) {
    var name = codeLanguageName(info);
    var aliases = codeLanguageCatalog.aliases;
    if (Object.prototype.hasOwnProperty.call(aliases, name)) return aliases[name];
    return Object.prototype.hasOwnProperty.call(codeLanguageAliases, name) ? codeLanguageAliases[name] : name;
  }

  function codePolicy(info) {
    var raw = codeLanguageName(info), language = codeLanguage(raw);
    var kind = "braces", lineComment = "//", blockStart = "/*", blockEnd = "*/", quotes = "\"'", escape = "\\";
    if (language === "python") { kind = "python"; lineComment = "#"; blockStart = blockEnd = ""; }
    else if (language === "coffeescript") { kind = "coffee"; lineComment = "#"; blockStart = "###"; blockEnd = "###"; }
    else if (language === "nimrod") { kind = "nim"; lineComment = "#"; blockStart = "#["; blockEnd = "]#"; }
    else if (language === "julia") { kind = "julia"; lineComment = "#"; blockStart = "#="; blockEnd = "=#"; }
    else if (language === "yaml") { kind = "yaml"; lineComment = "#"; blockStart = blockEnd = ""; }
    else if (/^(ruby|crystal)$/.test(language)) { kind = "ruby"; lineComment = "#"; blockStart = "=begin"; blockEnd = "=end"; }
    else if (language === "lua") { kind = "lua"; lineComment = "--"; blockStart = "--[["; blockEnd = "]]"; }
    else if (/^(bash|shell)$/.test(language)) { kind = "shell"; lineComment = "#"; blockStart = blockEnd = ""; quotes += "`"; }
    else if (language === "powershell") { lineComment = "#"; blockStart = "<#"; blockEnd = "#>"; escape = "`"; }
    else if (language === "matlab") { lineComment = "%"; blockStart = "%{"; blockEnd = "%}"; }
    else if (language === "fortran") { lineComment = "!"; blockStart = blockEnd = ""; }
    else if (language === "php") lineComment = ["//", "#"];
    else if (language === "dockerfile") { lineComment = "#"; blockStart = blockEnd = ""; }
    else if (language === "xml") { kind = "markup"; lineComment = ""; blockStart = "<!--"; blockEnd = "-->"; }
    else if (/^(sql|pgsql)$/.test(language)) { kind = "sql"; lineComment = "--"; }
    else if (/^(vbnet|vbscript|basic)$/.test(language)) { kind = "basic"; lineComment = "'"; blockStart = blockEnd = ""; quotes = "\""; }
    else if (/^(haskell|elm|fsharp|ocaml|sml)$/.test(language)) {
      kind = "functional"; lineComment = language === "fsharp" ? "//" : /^(ocaml|sml)$/.test(language) ? "" : "--";
      blockStart = /^(haskell|elm)$/.test(language) ? "{-" : "(*"; blockEnd = /^(haskell|elm)$/.test(language) ? "-}" : "*)";
    }
    else if (/^(lisp|scheme|clojure|hy)$/.test(language)) { lineComment = ";"; blockStart = blockEnd = ""; quotes = "\""; }
    else if (language === "makefile") { kind = "make"; lineComment = "#"; blockStart = blockEnd = ""; }
    else if (/^(r|perl|tcl|ini|properties)$/.test(language)) lineComment = "#";
    if (/^(javascript|typescript|php|go|r)$/.test(language)) quotes += "`";
    if (language === "rust") quotes = "\""; // Apostrophes also introduce lifetimes.
    if (language === "plaintext" || codeLanguageCatalog.languages.indexOf(language) < 0) { kind = "plain"; lineComment = blockStart = blockEnd = ""; }
    return { language: language, kind: kind, quotes: quotes, escape: escape, lineComment: lineComment, blockStart: blockStart, blockEnd: blockEnd,
      regexpLiterals: /^(javascript|typescript)$/.test(language),
      blockCommentsOnOwnLine: language === "matlab",
      lineCommentsAtLineStart: language === "dockerfile",
      nestedComments: /^(rust|ocaml|sml|fsharp|haskell|elm)$/.test(language) || /^(nim|julia)$/.test(kind),
      html: /^(html|htm|xhtml|vue)$/.test(raw) };
  }

  function codeTokenMask(container) {
    var code = "", comments = "";
    function walk(node, inactive) {
      if (node.nodeType === 3) {
        code += inactive ? node.data.replace(/[^\n]/g, " ") : node.data;
        comments += node.data.replace(/[^\n]/g, inactive === "comment" ? "c" : " "); return;
      }
      if (node.nodeType === 1) {
        var classes = node.getAttribute("class") || "";
        if (/(?:^|\s)hljs-subst(?:\s|$)/.test(classes)) inactive = "";
        else if (/(?:^|\s)hljs-comment(?:\s|$)/.test(classes)) inactive = "comment";
        else if (/(?:^|\s)hljs-(?:string|regexp)(?:\s|$)/.test(classes)) inactive = "string";
      }
      for (var child = node.firstChild; child; child = child.nextSibling) walk(child, inactive);
    }
    walk(container, ""); return { code: code, comments: comments };
  }

  function regexpMayStart(code) {
    var previous = code.replace(/\s+$/, ""), last = previous.charAt(previous.length - 1);
    if (!previous || /[({[=,:;!?&|*%^~<>]/.test(last)) return true;
    if (last === "+" || last === "-") return previous.charAt(previous.length - 2) !== last;
    return /(?:^|[^\w.$])(?:return|throw|case|yield|await|void|typeof|delete|new|in|instanceof|of|else|do)$/.test(previous);
  }

  function codeCommentStartsLine(text, position) {
    var start = position > 0 ? text.lastIndexOf("\n", position - 1) + 1 : 0;
    return /^[ \t\r]*$/.test(text.slice(start, position));
  }

  function codeCommentMarkerMatches(text, position, marker, ownLine) {
    if (!marker || text.slice(position, position + marker.length) !== marker) return false;
    if (!ownLine) return true;
    var end = text.indexOf("\n", position + marker.length);
    return codeCommentStartsLine(text, position) && /^[ \t\r]*$/.test(text.slice(position + marker.length, end < 0 ? text.length : end));
  }

  function codeLineCommentMarker(text, position, policy) {
    var markers = typeof policy.lineComment === "string" ? [policy.lineComment] : policy.lineComment || [];
    for (var index = 0; index < markers.length; index++) {
      if (codeCommentMarkerMatches(text, position, markers[index], false) && (!policy.lineCommentsAtLineStart || codeCommentStartsLine(text, position))) return markers[index];
    }
    return "";
  }

  function fallbackCodeMask(text, position, policy) {
    var code = "", comments = "", mode = "", closer = "", inactive = "", activeCloser = "", rawString = false, activeRaw = false, doubledQuote = false, canClose = false, regexp = false, regexpClass = false, commentDepth = 0, templates = [], i = 0;
    while (i < text.length) {
      if (i === position) {
        inactive = mode; activeCloser = closer; activeRaw = rawString;
        canClose = mode === "string" && text.slice(i, i + closer.length) === closer &&
          (!doubledQuote || text.charAt(i + 1) !== closer) && (!regexp || !regexpClass);
      }
      var size = 1, ch = text.charAt(i), activePart = false, templateOpen = false, commentPart = mode === "comment", commentCloser = closer, lineMarker;
      var rawMatch = policy.language === "rust" && !/[\w\u00c0-\uffff]/.test(text.charAt(i - 1)) && /^(?:br|r)(#*)"/.exec(text.slice(i));
      if (mode === "comment") {
        if (closer === "\n" && ch === "\n") { mode = ""; closer = ""; }
        else if (closer !== "\n" && policy.nestedComments && codeCommentMarkerMatches(text, i, policy.blockStart, policy.blockCommentsOnOwnLine)) { commentDepth++; size = policy.blockStart.length; }
        else if (closer !== "\n" && codeCommentMarkerMatches(text, i, closer, policy.blockCommentsOnOwnLine)) { size = closer.length; if (--commentDepth === 0) { mode = ""; closer = ""; } }
      } else if (mode === "string") {
        if (ch === policy.escape && !rawString) size = Math.min(2, text.length - i);
        else if (regexp && ch === "[") regexpClass = true;
        else if (regexp && ch === "]") regexpClass = false;
        else if (regexp && ch === "/" && !regexpClass) { mode = ""; closer = ""; regexp = false; }
        else if (doubledQuote && ch === closer && text.charAt(i + 1) === closer) size = 2;
        else if (closer === "\x60" && /^(javascript|typescript)$/.test(policy.language) && ch === "$" && text.charAt(i + 1) === "{") {
          templates.push({ depth: 1 }); size = 2; templateOpen = true; mode = ""; closer = "";
        }
        else if (!regexp && text.slice(i, i + closer.length) === closer) { size = closer.length; mode = ""; closer = ""; }
      } else if (codeCommentMarkerMatches(text, i, policy.blockStart, policy.blockCommentsOnOwnLine)) {
        mode = "comment"; closer = policy.blockEnd; size = policy.blockStart.length; commentDepth = 1;
      } else if ((lineMarker = codeLineCommentMarker(text, i, policy))) {
        mode = "comment"; closer = "\n"; size = lineMarker.length;
      } else if (policy.regexpLiterals && ch === "/" && regexpMayStart(code)) {
        mode = "string"; closer = "/"; rawString = false; doubledQuote = false; regexp = true; regexpClass = false;
      } else if (rawMatch) {
        mode = "string"; closer = '"' + rawMatch[1]; rawString = true; doubledQuote = false; size = rawMatch[0].length;
      } else if (policy.language === "rust" && ch === "'" && /^'(?:\\(?:u\{[0-9A-Fa-f_]+\}|x[0-9A-Fa-f]{2}|[^\r\n])|[\uD800-\uDBFF][\uDC00-\uDFFF]|[^\r\n'\\])'/.test(text.slice(i))) {
        mode = "string"; closer = "'"; rawString = false; doubledQuote = false;
      } else if (policy.quotes.indexOf(ch) >= 0) {
        mode = "string"; closer = ch; doubledQuote = policy.language === "cs" && ch === '"' && text.charAt(i - 1) === "@" || policy.language === "powershell" && ch === "'";
        rawString = doubledQuote || policy.language === "go" && ch === "\x60" || policy.kind === "shell" && ch === "'" && text.charAt(i - 1) !== "$";
        if (policy.kind === "python" && text.slice(i, i + 3) === ch + ch + ch) { closer = ch + ch + ch; size = 3; }
      } else if (templates.length) {
        var template = templates[templates.length - 1];
        if (ch === "{") template.depth++;
        else if (ch === "}" && --template.depth === 0) {
          templates.pop(); mode = "string"; closer = "\x60"; activePart = true;
        }
      }
      var part = text.slice(i, i + size), maskedComment = commentPart || mode === "comment";
      code += maskedComment || mode && !activePart ? part.replace(/[^\n]/g, " ") : part;
      comments += part.replace(/[^\n]/g, maskedComment ? "c" : " ");
      if (i < position && i + size > position) { inactive = commentPart ? "comment" : templateOpen ? "string" : mode; activeCloser = commentPart ? commentCloser : templateOpen ? "\x60" : closer; activeRaw = rawString; canClose = false; }
      i += size;
    }
    if (position === text.length) { inactive = mode; activeCloser = closer; activeRaw = rawString; }
    return { code: code, comments: comments, inactive: inactive, rawString: inactive === "string" && activeRaw, blockComment: inactive === "comment" && activeCloser !== "\n",
      closingQuote: canClose ? activeCloser.charAt(0) : "" };
  }

  function codeLexicalState(context, position, policy) {
    var text = context.text, cached = codeHighlights.get(context.pre), mask, inactive = "", closingQuote = "", rawString = false;
    if (!policy.regexpLiterals && !policy.blockCommentsOnOwnLine && !policy.lineCommentsAtLineStart && host.hljs && host.hljs.getLanguage(policy.language)) {
      try {
        if (cached && cached.source === text && cached.language === policy.language) mask = cached.tokens;
        if (!mask) {
          var holder = context.ownerDocument.createElement("code"); holder.innerHTML = host.hljs.highlight(policy.language, text, true).value;
          if (holder.textContent === text) mask = codeTokenMask(holder);
        }
        var mode = host.hljs.highlight(policy.language, text.slice(0, position), true).top, seen = [];
        while (mode && seen.indexOf(mode) < 0) {
          seen.push(mode);
          if (mode.className === "subst") break;
          if (/^(string|regexp|comment)$/.test(mode.className || "")) {
            inactive = mode.className === "comment" ? "comment" : "string";
            if (mode.className === "string" && mode.end) {
              var pattern = typeof mode.end === "string" ? mode.end : mode.end.source;
              var closeMatch = new RegExp("^(?:" + pattern + ")").exec(text.slice(position));
              closingQuote = closeMatch && closeMatch[0] ? closeMatch[0].charAt(0) : "";
            }
            break;
          }
          mode = mode.parent;
        }
        // Line-comment modes end at the truncated prefix's artificial EOF.
        if (mask && mask.comments.charAt(position - 1) === "c" && fallbackCodeMask(text.slice(0, position), position, policy).inactive === "comment") inactive = "comment";
      } catch (_) { mask = null; }
    }
    if (!mask) { mask = fallbackCodeMask(text, position, policy); inactive = mask.inactive; closingQuote = mask.closingQuote; rawString = mask.rawString; }
    else if (/^(rust|cs|go|powershell)$/.test(policy.language) || policy.kind === "shell" || policy.nestedComments) {
      var rawState = fallbackCodeMask(text, position, policy);
      if (rawState.rawString) { inactive = rawState.inactive; closingQuote = rawState.closingQuote; rawString = true; }
      if (policy.nestedComments && rawState.blockComment) { mask = rawState; inactive = "comment"; closingQuote = ""; }
    }
    var stack = [];
    for (var i = 0; i < position; i++) {
      var ch = mask.code.charAt(i);
      if (codeOpeners[ch]) stack.push({ open: ch, close: codeOpeners[ch], position: i });
      else if (stack.length && stack[stack.length - 1].close === ch) stack.pop();
    }
    return { code: mask.code, comments: mask.comments, inactive: inactive, closingQuote: closingQuote, rawString: rawString, stack: stack };
  }

  function makeRecipeValue(raw) {
    var value = "", index = 0;
    while (index < raw.length) {
      var ch = raw.charAt(index);
      if (ch === "#") break;
      if (ch === "\\") {
        var start = index;
        while (raw.charAt(index) === "\\") index++;
        var count = index - start;
        if (raw.charAt(index) === "#") {
          value += new Array(Math.floor(count / 2) + 1).join("\\");
          if (count % 2) { value += "#"; index++; continue; }
          break;
        }
        value += raw.slice(start, index); continue;
      }
      value += ch; index++;
    }
    return value;
  }

  function codeIndentUnit(text, indent, width, policy, position) {
    if (policy.kind === "make") {
      var before = text.slice(0, position), declarations = /^\.RECIPEPREFIX[ \t]*(:::=|::=|:=|\?=|\+=|=)[ \t]*([^\n]*)/gm;
      var match, recipeValue = "";
      while ((match = declarations.exec(before))) {
        // GNU make initially defines this special variable with an empty value.
        if (match[1] === "?=") continue;
        var literal = makeRecipeValue(match[2]);
        recipeValue = match[1] === "+=" && recipeValue ? recipeValue + " " + literal : literal;
      }
      return recipeValue.charAt(0) || "\t";
    }
    var whitespace = indent || (/^(\t+)[^\S\n]*\S/m.exec(text) || ["", ""])[1];
    return whitespace && /^\t+$/.test(whitespace) ? "\t" : new Array(width + 1).join(" ");
  }

  function codeNewline(context, start, end, width, literal) {
    var text = context.text, lineStart = start > 0 ? text.lastIndexOf("\n", start - 1) + 1 : 0, prefix = text.slice(lineStart, start);
    var indent = (/^[ \t]*/.exec(prefix) || [""])[0], policy = codePolicy(context.language);
    if (literal) return { start: start, end: end, insertion: "\n", offset: start + 1 };
    var unit = codeIndentUnit(text, indent, width, policy, start), lexical = codeLexicalState(context, start, policy);
    var active = lexical.code.slice(lineStart, start).trim(), nextIndent = indent, closingIndent = null;
    var open = lexical.stack[lexical.stack.length - 1], right = /^[ \t]*([)\]}])/.exec(lexical.code.slice(end));
    if (lexical.inactive !== "string") {
      if (open && open.position >= lineStart) nextIndent += unit;
      if (open && right && right[1] === open.close) {
        var openLine = open.position > 0 ? text.lastIndexOf("\n", open.position - 1) + 1 : 0;
        closingIndent = (/^[ \t]*/.exec(text.slice(openLine)) || [""])[0];
        end += right[0].length - 1;
        if (open.position >= lineStart && !lexical.code.slice(open.position + 1, start).trim()) start = open.position + 1;
      }
      var yamlScalar = policy.kind === "yaml" && /:\s*[|>]([1-9][-+]?|[-+]?[1-9]?)\s*(?:#.*)?$/.exec(prefix);
      if (yamlScalar && lexical.code.charAt(lineStart + yamlScalar.index) !== ":") yamlScalar = null;
      var increase = policy.kind === "python" && /^(?:async\s+)?(?:def|class|if|elif|else|for|while|try|except|finally|with|match|case)\b.*:\s*$/.test(active) ||
        policy.kind === "coffee" && (/^(?:class|if|unless|else|try|catch|finally|for|while|switch|when)\b/.test(active) || /(?:->|=>)\s*$/.test(active)) ||
        policy.kind === "nim" && (/^(?:if|elif|else|for|while|case|of|try|except|finally|block)\b.*:\s*$/.test(active) || /^(?:proc|func|method|iterator|template|macro)\b.*=\s*$/.test(active) || /^(?:var|let|const|type)\s*$/.test(active) || /(?:^|[^=])=\s*(?:(?:ref|ptr)\s+)?(?:object|enum)\s*$/.test(active)) ||
        policy.kind === "julia" && (/^(?:(?:mutable\s+)?struct|module|baremodule|function|macro|for|while|if|elseif|else|try|catch|finally|begin|let|quote)\b/.test(active) || /\bdo\b[^;]*$/.test(active) && !/\bend\b/.test(active) || /\bfunction\s*\(/.test(active) && !/\bend\s*;?$/.test(active)) ||
        policy.kind === "yaml" && (/:\s*(?:#.*)?$/.test(prefix) && /:$/.test(active) || !!yamlScalar) ||
        policy.kind === "ruby" && (/^(?:class|module|def|if|unless|case|when|while|for|until|begin|else|elsif|rescue|ensure)\b/.test(active) || /\bdo(?:\s*\|[^|]*\|)?\s*$/.test(active)) ||
        policy.kind === "lua" && (/^(?:function\b|local\s+function\b|repeat\b|else\b)/.test(active) || /\b(?:then|do)\s*$/.test(active) || /\bfunction\s*\(/.test(active) && !/\bend\s*;?$/.test(active)) ||
        policy.kind === "shell" && (/\b(?:then|do)\s*$/.test(active) || /^case\b.*\bin\s*$/.test(active) || /^else\b/.test(active)) ||
        policy.kind === "sql" && /\b(?:BEGIN|THEN|ELSE)\s*$/i.test(active) ||
        policy.kind === "basic" && (/\bTHEN\s*$/i.test(active) || /^(?:SUB|FUNCTION|FOR|WHILE|DO|SELECT\s+CASE)\b/i.test(active) || /^(?:(?:PUBLIC|PRIVATE|PROTECTED|FRIEND|SHARED|STATIC|ASYNC|ITERATOR|OVERRIDABLE|NOTOVERRIDABLE|OVERRIDES|OVERLOADS|PARTIAL)\s+)+(?:SUB|FUNCTION)\b/i.test(active)) ||
        policy.kind === "functional" && /(?:=|->|\b(?:do|then|else|where|of|let))\s*$/.test(active) ||
        policy.kind === "make" && /:\s*$/.test(active) && !/[:?+]?=/.test(active) ||
        policy.kind === "braces" && /^(?:case\b.*|default)\s*:\s*$/.test(active);
      if (policy.kind === "coffee" && increase && !/(?:->|=>|\belse)\s*$/.test(active)) {
        var thenToken = /(?:^|[^\w.$])then\b/.exec(lexical.code.slice(lineStart, start));
        if (thenToken) {
          var inlineBody = "";
          for (var bodyPosition = lineStart + thenToken.index + thenToken[0].length; bodyPosition < start; bodyPosition++) {
            if (lexical.comments.charAt(bodyPosition) !== "c") inlineBody += text.charAt(bodyPosition);
          }
          if (inlineBody.trim()) increase = false;
        }
      }
      if (policy.kind === "julia" && /\bend\s*;?$/.test(active)) increase = false;
      if (policy.kind === "ruby" && /\bend\s*;?$/.test(active)) increase = false;
      if (policy.kind === "lua" && (/\bend\s*;?$/.test(active) || /^repeat\b.*\buntil\b/.test(active))) increase = false;
      if (increase && (!open || open.position < lineStart)) nextIndent += unit;
      if (yamlScalar) {
        var scalarWidth = /[1-9]/.exec(yamlScalar[1]);
        if (scalarWidth) nextIndent = indent + new Array(Number(scalarWidth[0]) + 1).join(" ");
      }
      var decrease = policy.kind === "python" && /^(?:return|pass|break|continue|raise)\b/.test(active) ||
        /^(ruby|julia)$/.test(policy.kind) && /^end\b/.test(active) || policy.kind === "lua" && /^(?:end|until)\b/.test(active) ||
        policy.kind === "shell" && /^(?:fi|done|esac)\b/.test(active) || policy.kind === "sql" && /^END\b/i.test(active) ||
        policy.kind === "basic" && /^(?:END\b|NEXT\b|LOOP\b|WEND\b)/i.test(active) ||
        policy.kind === "functional" && /^(fsharp|ocaml|sml)$/.test(policy.language) && /^end\b/.test(active);
      if (decrease && !open) nextIndent = indent.slice(0, Math.max(0, indent.length - (indent.slice(-1) === "\t" ? 1 : width)));
      if (policy.kind === "make" && prefix.charAt(0) === unit) nextIndent = unit;
      if (policy.kind === "markup") {
        var tag = /<([A-Za-z][\w:.-]*)(?:\s[^<>]*)?>\s*$/.exec(active);
        var empty = tag && ( /\/\s*>\s*$/.test(active) || policy.html && /^(area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/i.test(tag[1]) );
        if (tag && !empty) {
          nextIndent = indent + unit;
          var closeTag = /^[ \t]*<\/([A-Za-z][\w:.-]*)\s*>/.exec(lexical.code.slice(end));
          if (closeTag && (policy.html ? closeTag[1].toLowerCase() === tag[1].toLowerCase() : closeTag[1] === tag[1])) {
            closingIndent = indent; end += /^[ \t]*/.exec(text.slice(end))[0].length;
          }
        }
      }
    }
    var insertion = "\n" + nextIndent, offset = start + insertion.length;
    if (closingIndent !== null) insertion += "\n" + closingIndent;
    return { start: start, end: end, insertion: insertion, offset: offset };
  }

  function isCompositionEvent(event) {
    return !!(event && (event.isComposing || event.keyCode === 229 || event.which === 229));
  }

  function codeKey(root, event, options) {
    if (isCompositionEvent(event)) return null;
    if (event.key.length !== 1 && !/^(Enter|Tab|Backspace|Delete|ArrowUp|ArrowDown)$/.test(event.key) || event.altKey) return null;
    var context = codeContext(root);
    if (!context) return null;
    var text = context.text, start = Math.min(context.anchor, context.focus), end = Math.max(context.anchor, context.focus);
    var mod = event.ctrlKey || event.metaKey, doc = root.ownerDocument;
    if (event.key === "Enter" && mod || !event.shiftKey && !mod && start === end &&
        (event.key === "ArrowUp" && start === 0 || event.key === "ArrowDown" && end === text.length)) {
      var backwards = event.key === "ArrowUp" || event.shiftKey, sibling = backwards ? context.pre.previousElementSibling : context.pre.nextElementSibling;
      if (sibling && /^(P|H[1-6])$/.test(sibling.tagName)) return { changed: false, target: sibling, offset: backwards ? textLength(sibling) : 0 };
      if (!mod) return { changed: false };
      var paragraph = doc.createElement("p"); context.pre.parentNode.insertBefore(paragraph, backwards ? context.pre : context.pre.nextSibling);
      return { changed: true, target: paragraph, offset: 0 };
    }
    if (mod || /^Arrow/.test(event.key)) return null;
    if (event.key === "Backspace" && start === end && !start && !text) {
      var empty = doc.createElement("p"); context.pre.parentNode.replaceChild(empty, context.pre);
      return { changed: true, target: empty, offset: 0 };
    }
    var edit = planCodeEdit(context, event, options);
    if (!edit) return null;
    if (!edit.changed) { selectCode(root, context.pre, edit.anchor, edit.focus); return { changed: false }; }
    return applyCodeEdit(root, context, edit.text, edit.anchor, edit.focus);
  }

  function planCodeEdit(context, event, options) {
    if (!event.key || event.altKey || event.ctrlKey || event.metaKey || isCompositionEvent(event) ||
        event.key.length !== 1 && !/^(Enter|Tab|Backspace|Delete)$/.test(event.key)) return null;
    var text = context.text, start = Math.min(context.anchor, context.focus), end = Math.max(context.anchor, context.focus);
    function finish(value, anchor, focus) { return { changed: value !== text, text: value, anchor: anchor, focus: focus }; }
    function insert(value) { return finish(text.slice(0, start) + value + text.slice(end), start + value.length, start + value.length); }
    var width = Math.max(1, Math.floor(Number(options && options.indentSize) || 4));
    function lineBeginning(offset) { return offset > 0 ? text.lastIndexOf("\n", offset - 1) + 1 : 0; }
    var lineStart = lineBeginning(start), prefix = text.slice(lineStart, start);
    if (/^[()[\]{}"'`]$/.test(event.key) || event.key === "Backspace") {
      var policy = codePolicy(context.language), lexical = codeLexicalState(context, start, policy), quote = /^['"`]$/.test(event.key);
      var escaped = false, escapePosition = start;
      while (!lexical.rawString && escapePosition > 0 && text.charAt(escapePosition - 1) === policy.escape) { escaped = !escaped; escapePosition--; }
      var lastOpen = lexical.stack[lexical.stack.length - 1], next = text.charAt(end), collapsed = start === end;
      var skip = options && options.autoPair !== false && collapsed && !escaped && next === event.key &&
        (quote && lexical.inactive === "string" && lexical.closingQuote === event.key || lexical.inactive === "" && lastOpen && lastOpen.close === event.key);
      if (/^[)\]}]$/.test(event.key) && collapsed && lexical.inactive === "" && lastOpen && lastOpen.close === event.key && /^[ \t]*$/.test(prefix)) {
        var openingLine = lineBeginning(lastOpen.position), aligned = (/^[ \t]*/.exec(text.slice(openingLine)) || [""])[0];
        if (prefix !== aligned) {
          var alignedOffset = lineStart + aligned.length + 1;
          return finish(text.slice(0, lineStart) + aligned + event.key + text.slice(end + (skip ? 1 : 0)), alignedOffset, alignedOffset);
        }
      }
      if (skip) return finish(text, start + 1, start + 1);
      if (options && options.autoPair !== false) {
        if (event.key === "Backspace" && collapsed && !escaped) {
          var previous = text.charAt(start - 1), emptyClose = codeOpeners[previous] || (policy.quotes.indexOf(previous) >= 0 ? previous : "");
          if (emptyClose && next === emptyClose && codeLexicalState(context, start - 1, policy).inactive === "") {
            return finish(text.slice(0, start - 1) + text.slice(end + 1), start - 1, start - 1);
          }
        }
        var close = codeOpeners[event.key] || (policy.quotes.indexOf(event.key) >= 0 ? event.key : "");
        var safeNext = !collapsed || !next || /[\s)\]},;:]/.test(next);
        var wordBeforeQuote = quote && event.key !== "`" && /[\w\u00c0-\uffff]/.test(text.charAt(start - 1));
        if (close && lexical.inactive === "" && !escaped && safeNext && !wordBeforeQuote) {
          var paired = text.slice(0, start) + event.key + text.slice(start, end) + close + text.slice(end);
          return finish(paired, context.anchor + 1, context.focus + 1);
        }
      }
      if (event.key !== "Backspace") return insert(event.key);
    }
    if (event.key.length === 1) return insert(event.key);
    if (event.key === "Enter") {
      var newline = codeNewline(context, start, end, width, event.shiftKey || options && options.autoIndent === false);
      return finish(text.slice(0, newline.start) + newline.insertion + text.slice(newline.end), newline.offset, newline.offset);
    }
    function column(value) {
      var count = 0;
      for (var c = 0; c < value.length; c++) count += value.charAt(c) === "\t" ? width - count % width : 1;
      return count;
    }
    if (event.key === "Tab") {
      if (event.shiftKey && options && options.shiftIndent === false) return finish(text, context.anchor, context.focus);
      if (start === end && !event.shiftKey && !prefix && codePolicy(context.language).kind === "make") return insert(codeIndentUnit(text, prefix, width, codePolicy(context.language), start));
      if (start === end && !event.shiftKey) return insert(new Array(width - column(prefix) % width + 1).join(" "));
      var last = lineBeginning(end > start && text.charAt(end - 1) === "\n" ? end - 1 : end);
      var edits = [], position = lineStart;
      while (position <= last) {
        var remove = event.shiftKey ? (/^(?:\t| +)/.exec(text.slice(position)) || [""])[0].slice(0, width).length : 0;
        var add = event.shiftKey ? "" : new Array(width + 1).join(" ");
        if (remove || add) edits.push({ start: position, remove: remove, add: add });
        var nextLine = text.indexOf("\n", position); if (nextLine < 0) break; position = nextLine + 1;
      }
      function mapOffset(value) {
        var delta = 0;
        for (var e = 0; e < edits.length; e++) {
          var edit = edits[e]; if (value < edit.start) break;
          delta += edit.add.length - Math.min(edit.remove, value - edit.start);
        }
        return value + delta;
      }
      var edited = text;
      for (var n = edits.length - 1; n >= 0; n--) edited = edited.slice(0, edits[n].start) + edits[n].add + edited.slice(edits[n].start + edits[n].remove);
      return finish(edited, mapOffset(context.anchor), mapOffset(context.focus));
    }
    if (start !== end) return insert("");
    if (event.key === "Backspace") {
      if (!start) return finish(text, start, start);
      if (text.charAt(start - 1) === "\n") start--;
      else if (/^[ \t]+$/.test(prefix)) {
        var spaces = (/ +$/.exec(prefix) || [""])[0].length;
        start -= spaces ? Math.min(spaces, (column(prefix) - 1) % width + 1) : 1;
      } else return null;
    } else if (event.key === "Delete") {
      if (end === text.length) return finish(text, end, end);
      if (text.charAt(end) === "\n") end++; else return null;
    }
    return finish(text.slice(0, start) + text.slice(end), start, start);
  }

  function splitCodeHighlight(html) {
    var lines = [""], stack = [], tokens = String(html).match(/<[^>]+>|[^<]+/g) || [];
    tokens.forEach(function (token) {
      if (token.charAt(0) === "<") {
        if (token.charAt(1) === "/") stack.pop(); else stack.push(token);
        lines[lines.length - 1] += token; return;
      }
      token.split("\n").forEach(function (part, index) {
        if (index) {
          for (var i = 0; i < stack.length; i++) lines[lines.length - 1] += "</span>";
          lines.push(stack.join(""));
        }
        lines[lines.length - 1] += part;
      });
    });
    return lines;
  }

  function highlightCode(root, pre, language, render) {
    var source = codeText(pre), cached = codeHighlights.get(pre), elements = pre.querySelectorAll(".code-line");
    if (cached && cached.source === source && cached.language === language && cached.lines.length === elements.length &&
        cached.lines.every(function (line, index) { return line.node === elements[index] && line.html === line.node.innerHTML; })) return true;
    var html;
    try { html = render(source); } catch (error) { return false; }
    if (typeof html !== "string") return false;
    var holder = pre.ownerDocument.createElement("code"); holder.innerHTML = html;
    if (holder.textContent !== source) return false;
    var fragments = splitCodeHighlight(html);
    if (fragments.length !== elements.length) return false;
    var selection = root.ownerDocument.defaultView.getSelection();
    var active = root.ownerDocument.activeElement, ownsFocus = active === root || root.contains(active);
    var bookmark = ownsFocus && selection && (pre.contains(selection.anchorNode) || pre.contains(selection.focusNode)) ? capture(root) : null;
    Array.prototype.forEach.call(elements, function (line, index) {
      pruneCodeRow(line.parentNode, line);
      var value = fragments[index] || '<br data-editor-linebox="true">';
      if (line.innerHTML !== value) line.innerHTML = value;
      if (!codeText(line) && !line.querySelector("br")) { var br = pre.ownerDocument.createElement("br"); br.setAttribute("data-editor-linebox", "true"); line.appendChild(br); }
    });
    codeHighlights.set(pre, { source: source, language: language, tokens: codeTokenMask(holder),
      lines: Array.prototype.map.call(elements, function (line) { return { node: line, html: line.innerHTML }; }) });
    if (bookmark) restore(root, bookmark);
    return true;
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

  function preserveCodeFenceSource(previous, value, source) {
    var before = previous.split("\n"), after = value.split("\n"), raw = source.split("\n");
    var opening = /^( {0,3})(`{3,}|~{3,})([^\n]*)$/, closing = /^( {0,3})(`{3,}|~{3,})([ \t]*\r?)$/;
    var beforeOpen = opening.exec(before[0]), afterOpen = opening.exec(after[0]), rawOpen = opening.exec(raw[0]);
    var beforeClose = closing.exec(before[before.length - 1]), afterClose = closing.exec(after[after.length - 1]);
    if (!beforeOpen || !afterOpen || !rawOpen || !beforeClose || !afterClose ||
        beforeClose[2].charAt(0) !== beforeOpen[2].charAt(0) || beforeClose[2].length < beforeOpen[2].length ||
        afterClose[2].charAt(0) !== afterOpen[2].charAt(0) || afterClose[2].length < afterOpen[2].length) return value;
    var rawClose = closing.exec(raw[raw.length - 1]);
    var closed = rawClose && rawClose[2].charAt(0) === rawOpen[2].charAt(0) && rawClose[2].length >= rawOpen[2].length;
    var indent = rawOpen[1], lineEnd = /\r$/.test(raw[0]) ? "\r" : "", strip = new RegExp("^ {0," + indent.length + "}");
    var oldBody = before.slice(1, -1), newBody = after.slice(1, -1), rawBody = raw.slice(1, closed ? -1 : raw.length);
    function retained(oldIndex, newIndex) {
      return rawBody[oldIndex] !== undefined && oldBody[oldIndex] === newBody[newIndex] &&
        rawBody[oldIndex].replace(strip, "").replace(/\r$/, "") === oldBody[oldIndex].replace(/\r$/, "");
    }
    var prefix = 0, suffix = 0;
    while (prefix < oldBody.length && prefix < newBody.length && retained(prefix, prefix)) prefix++;
    while (suffix < oldBody.length - prefix && suffix < newBody.length - prefix &&
        retained(oldBody.length - suffix - 1, newBody.length - suffix - 1)) suffix++;
    // The Markdown reader removes the opening fence's indentation. Restore
    // that prefix on changed rows while retaining untouched source rows.
    var body = newBody.map(function (line, index) {
      if (index < prefix) return rawBody[index];
      if (index >= newBody.length - suffix) return rawBody[oldBody.length - newBody.length + index];
      return indent + line.replace(/\r$/, "") + lineEnd;
    });
    var marker = beforeOpen[2] === afterOpen[2] ? rawOpen[2] : afterOpen[2], length = marker.length;
    body.forEach(function (line) {
      var match = closing.exec(line);
      if (match && match[2].charAt(0) === marker.charAt(0) && match[2].length >= length) length = match[2].length + 1;
    });
    marker = new Array(length + 1).join(marker.charAt(0));
    var info = beforeOpen[3] === afterOpen[3] ? rawOpen[3] : afterOpen[3].replace(/\r$/, "") + lineEnd;
    var lines = [indent + marker + info].concat(body);
    if (closed) {
      var endMarker = rawClose[2].charAt(0) === marker.charAt(0) && rawClose[2].length >= length ? rawClose[2] : marker;
      lines.push(rawClose[1] + endMarker + raw[raw.length - 1].slice(rawClose[1].length + rawClose[2].length));
    }
    return lines.join("\n");
  }

  function createSourceProjection(root, markdown, blocks, serialize, options) {
    var previousProjection = sourceProjections.get(root);
    if (previousProjection) previousProjection.dispose();
    function hasUnmappedText() {
      return root.childNodes && Array.prototype.some.call(root.childNodes, function (node) { return node.nodeType === 3 && !!node.data.trim(); });
    }
    if (hasUnmappedText()) return null;
    function collectNodes() {
      var mapped = [], auxiliary = [];
      Array.prototype.forEach.call(root.children, function (node) {
        // Only bare editing lineboxes are source-neutral. An empty link or
        // authored inline element still owns Markdown even without text.
        if (node.tagName === "P" && !textLength(node) && !node.querySelector(":not(br)")) return;
        if (options && options.isAuxiliary && options.isAuxiliary(node)) auxiliary.push(node);
        else mapped.push(node);
      });
      return { mapped: mapped, auxiliary: auxiliary };
    }
    var initialNodes = collectNodes(), elements = initialNodes.mapped, entries = [], entryIndices = new WeakMap(), previousEnd = 0;
    if (elements.length !== blocks.length) return null;
    for (var i = 0; i < blocks.length; i++) {
      var block = blocks[i];
      if (!isFinite(block.sourceStart) || !isFinite(block.sourceEnd) || typeof block.sourceStart !== "number" || typeof block.sourceEnd !== "number" || block.sourceStart % 1 || block.sourceEnd % 1 || block.sourceStart < previousEnd || block.sourceEnd > markdown.length || block.sourceEnd <= block.sourceStart) return null;
      var rendered = serialize(elements[i]), expected = serialize(block.rendered);
      if (rendered !== expected) return null;
      entries.push({ node: elements[i], start: block.sourceStart, end: block.sourceEnd, rendered: rendered,
        table: block.type === "table" || elements[i].tagName === "TABLE", checks: checkboxes(elements[i]) });
      entryIndices.set(elements[i], i);
      previousEnd = block.sourceEnd;
    }
    function checkboxes(node) {
      return node.querySelectorAll ? Array.prototype.map.call(node.querySelectorAll('input[type="checkbox"]'), function (check) { return { node: check, checked: check.checked }; }) : [];
    }
    // Generated sections may combine source definitions from several intervals.
    // They can coexist with mapped blocks only while their content is unchanged.
    var auxiliaryEntries = initialNodes.auxiliary.map(function (node) { return { node: node, rendered: serialize(node), checks: checkboxes(node) }; });
    function controlsChanged(entry) { return entry.checks.some(function (check) { return check.node.checked !== check.checked; }); }
    var dirty = new WeakMap(), observer = null, disposed = false;
    function needsRead(entry) { return !observer || dirty.has(entry.node) || controlsChanged(entry); }
    function mutations(records) {
      records.forEach(function (record) {
        if (record.type === "attributes" && /^(data-editor-node|data-hl-state|data-hljs-src|contenteditable|aria-hidden|data-placeholder)$/.test(record.attributeName)) return;
        var node = record.target;
        if (node === root && record.type === "childList") {
          // A reattached block may have changed while it was outside the observed tree.
          Array.prototype.forEach.call(record.addedNodes, function (added) {
            if (added.nodeType === 1) dirty.set(added, true);
          });
          return;
        }
        if (ignored(node)) return;
        while (node && node !== root && node.parentNode !== root) node = node.parentNode;
        if (node && node !== root) dirty.set(node, true);
      });
    }
    var Observer = root.ownerDocument && root.ownerDocument.defaultView.MutationObserver;
    if (Observer) {
      observer = new Observer(mutations);
      observer.observe(root, { subtree: true, childList: true, characterData: true, attributes: true });
    }
    var projection = {
      isDisposed: function () { return disposed; },
      dispose: function () {
        if (disposed) return;
        disposed = true;
        if (observer) observer.disconnect();
        if (sourceProjections.get(root) === projection) sourceProjections.delete(root);
      },
      patch: function (source) {
        if (disposed || source !== markdown || hasUnmappedText()) return null;
        if (observer) mutations(observer.takeRecords());
        var collected = collectNodes(), current = collected.mapped, auxiliary = collected.auxiliary;
        var replacements = [], delta = 0, changed = false;
        if (auxiliary.length !== auxiliaryEntries.length) return null;
        for (var a = 0; a < auxiliary.length; a++) {
          var generated = auxiliaryEntries[a];
          if (generated.node !== auxiliary[a]) return null;
          if (needsRead(generated)) {
            if (serialize(generated.node) !== generated.rendered) return null;
            generated.checks = checkboxes(generated.node);
          }
        }
        // Structural replacement is bounded by unchanged node identities.
        // Splice only that source interval, retaining external definitions,
        // separators and the original document's terminal newline.
        if (current.length !== entries.length || entries.some(function (entry, index) { return entry.node !== current[index]; })) {
          var previousIndex = -1;
          for (var c = 0; c < current.length; c++) {
            var known = entryIndices.get(current[c]);
            if (known !== undefined) { if (known <= previousIndex) return null; previousIndex = known; }
          }
          // Reuse clean block text and serialize dirty blocks at most once
          // across boundary detection and replacement assembly.
          var reads = new WeakMap();
          var readCurrent = function (node) {
            var index = entryIndices.get(node), entry = entries[index];
            if (entry && !needsRead(entry)) return entry.rendered;
            if (!reads.has(node)) reads.set(node, serialize(node));
            return reads.get(node);
          };
          var prefix = 0, suffix = 0;
          while (prefix < entries.length && prefix < current.length && entries[prefix].node === current[prefix] && readCurrent(current[prefix]) === entries[prefix].rendered) prefix++;
          while (suffix < entries.length - prefix && suffix < current.length - prefix) {
            var oldIndex = entries.length - suffix - 1, newIndex = current.length - suffix - 1;
            if (entries[oldIndex].node !== current[newIndex] || readCurrent(current[newIndex]) !== entries[oldIndex].rendered) break;
            suffix++;
          }
          var removed = entries.length - prefix - suffix;
          // Definitions between block intervals are not owned by either block.
          // Keep the definition-aware fallback when a replacement crosses one.
          for (var gap = prefix + 1; gap < entries.length - suffix; gap++) {
            if (source.slice(entries[gap - 1].end, entries[gap].start).trim()) return null;
          }
          var start = removed ? entries[prefix].start : prefix ? entries[prefix - 1].end : 0;
          var end = removed ? entries[entries.length - suffix - 1].end : start;
          var replacementText = current.slice(prefix, current.length - suffix).map(readCurrent).filter(function (text) { return text !== ""; }).join("\n\n");
          if (!removed && replacementText) replacementText = (prefix ? "\n\n" : "") + replacementText + (!prefix && suffix ? "\n\n" : "");
          var result = source.slice(0, start) + replacementText + source.slice(end);
          projection.dispose();
          return result;
        }
        for (var n = 0; n < entries.length; n++) {
          var entry = entries[n];
          var read = needsRead(entry), value = read ? serialize(entry.node) : entry.rendered;
          if (read) entry.checks = checkboxes(entry.node);
          var rendered = value, isChanged = rendered !== entry.rendered;
          if (isChanged && entry.table) {
            var beforeLines = entry.rendered.split("\n"), afterLines = value.split("\n"), rawLines = source.slice(entry.start, entry.end).split("\n");
            // Body edits do not rewrite unchanged header/align source spelling.
            for (var headerLine = 0; headerLine < 2; headerLine++) if (beforeLines[headerLine] === afterLines[headerLine] && rawLines[headerLine] !== undefined) afterLines[headerLine] = rawLines[headerLine];
            value = afterLines.join("\n");
          }
          if (isChanged && current[n].tagName === "PRE") value = preserveCodeFenceSource(entry.rendered, value, source.slice(entry.start, entry.end));
          replacements.push({ start: entry.start, end: entry.end, value: value, rendered: rendered, changed: isChanged });
          if (isChanged) changed = true;
        }
        dirty = new WeakMap();
        if (!changed) return source;
        var parts = [], cursor = 0;
        replacements.forEach(function (replacement) {
          if (!replacement.changed) return;
          parts.push(source.slice(cursor, replacement.start), replacement.value); cursor = replacement.end;
        });
        parts.push(source.slice(cursor)); source = parts.join("");
        for (var e = 0; e < entries.length; e++) {
          var edit = replacements[e], item = entries[e];
          item.start += delta;
          if (edit.changed) {
            item.end = item.start + edit.value.length;
            item.rendered = edit.rendered;
            delta += edit.value.length - (edit.end - edit.start);
          } else item.end += delta;
        }
        markdown = source;
        return source;
      }
    };
    sourceProjections.set(root, projection);
    return projection;
  }

  function create(options) {
    var root = options.root, adapter = options.sourceAdapter;
    var version = 0, documentId = options.documentId || "document", content = adapter.read();
    var composition = { active: false, pending: false, data: "", documentId: documentId };
    var timer = null, disposed = false, disposing = false, flushing = false, depth = 0;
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
      function blocked() { return disposed || disposing || composition.active || composition.pending; }
      if (blocked()) return false;
      if (depth) return operation();
      flush("before-" + reason);
      if (blocked()) return false;
      if (adapter.beforeEdit) adapter.beforeEdit(reason);
      if (blocked()) return false;
      depth++;
      try { return operation(); }
      finally { depth--; flush(reason); }
    }
    function composing(event) {
      return composition.active || composition.pending || isCompositionEvent(event);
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
      if (event.defaultPrevented || composing(event) || !selection || !selection.rangeCount) return false;
      if (root.isContentEditable && codeContext(root)) {
        dispatch("code-input", function () {
          insertCodeText(root, text);
          if (adapter.didInput) adapter.didInput();
        });
        event.preventDefault(); return true;
      }
      var listRange = !selection.isCollapsed && hasListRange(root, selection.getRangeAt(0));
      if (!listRange && (!boundary || !selection.isCollapsed || selection.anchorNode !== boundary.node || selection.anchorOffset !== boundary.offset || !root.contains(boundary.node))) return false;
      dispatch("plain-input", function () {
        if (listRange) {
          var removed = listKey(root, { key: "Delete" });
          place(root, removed.target, removed.offset);
        }
        var range = selection.getRangeAt(0), node = root.ownerDocument.createTextNode(text);
        range.insertNode(node); range.setStart(node, text.length); range.collapse(true); selection.removeAllRanges(); selection.addRange(range);
        // A delimiter begins a new editable Markdown run. Its later closing
        // key must reach the product's conversion handler.
        if (listRange || /^[*~`=$]$/.test(text)) typingBoundaries.delete(root);
        else typingBoundaries.set(root, { node: node, offset: text.length });
        if (adapter.didInput) adapter.didInput();
      });
      event.preventDefault(); return true;
    }
    listen("beforeinput", function (event) {
      if (event.cancelable && event.inputType === "insertText" && event.data) plainInput(event.data, event);
    });
    function legacyTextInput(event) {
      if (!event.defaultPrevented && event.cancelable && event.data) plainInput(event.data, event);
    }
    // Legacy engines expose a cancellable TextEvent before native DOM editing.
    listen("textInput", legacyTextInput);
    listen("textinput", legacyTextInput);
    listen("keydown", function (event) {
      if (event.key === "\x60" && codeContext(root)) return;
      if (event.key && event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey && !/[()[\]{}"']/.test(event.key) && plainInput(event.key, event)) event.stopImmediatePropagation();
    }, true);
    return {
      dispatch: dispatch, flush: flush, snapshot: snapshot, isComposing: composing,
      autoPair: function (event, enabled) { return disposed || disposing || composing(event) ? false : autoPair(event, enabled); },
      adopt: function (key) { if (disposed || disposing) return false; flush("boundary"); if (disposed || disposing) return false; documentId = key || documentId; content = adapter.read(); version++; autoPair = createAutoPairs(root); typingBoundaries.delete(root); },
      dispose: function () {
        if (disposed || disposing) return;
        disposing = true;
        try { flush("boundary"); }
        finally {
          disposed = true; clearTimeout(timer);
          typingBoundaries.delete(root); autoPair = createAutoPairs(root);
          removers.forEach(function (remove) { remove(); });
          var projection = sourceProjections.get(root); if (projection) projection.dispose();
          disposing = false;
        }
      }
    };
  }

  var api = {
    displayName: "Plume",
    version: "1.8.0",
    create: create,
    source: { createProjection: createSourceProjection },
    selection: { capture: capture, restore: restore, place: place, afterInline: afterInline, offsetAt: offsetAt, pointAt: pointAt, textLength: textLength },
    structures: { listIndent: listIndent, listKey: listKey, tableTab: tableTab, tableKey: tableKey, paragraphKey: paragraphKey },
    code: { language: codeLanguage, context: codeContext, text: codeText, edit: planCodeEdit, key: codeKey, insert: insertCodeText, reconcile: reconcileCode, reconcileInput: reconcileCodeInput, highlight: highlightCode },
    convertInline: convertInline,
    textRun: textRun,
    splitLeaf: splitLeaf,
    ensureTrailingParagraph: ensureTrailingParagraph
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else host.EditorCore = api;
}(typeof window !== "undefined" ? window : this));
