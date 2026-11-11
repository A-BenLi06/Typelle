(function (host) {
  "use strict";

  var leafSelector = "p, h1, h2, h3, h4, h5, h6, li, td, th, pre";
  var decorationSelector = "input, button, .code-line-no, .md-math-tooltip, [data-editor-decoration]";
  var nextNodeId = 0;
  var leafIds = new WeakMap();
  var typingBoundaries = new WeakMap();
  var codeHighlights = new WeakMap();
  var sourceProjections = new WeakMap();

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

  function place(root, leaf, offset) {
    var point = editablePoint(root, leaf, offset), selection = root.ownerDocument.defaultView.getSelection();
    var range = root.ownerDocument.createRange();
    range.setStart(point.node, point.offset); range.collapse(true);
    root.focus(); selection.removeAllRanges(); selection.addRange(range);
  }

  function splitLeaf(root, leaf, next) {
    var selection = root.ownerDocument.defaultView.getSelection();
    if (!selection || !selection.rangeCount) return false;
    var range = selection.getRangeAt(0);
    if (!leaf.contains(range.startContainer) || !leaf.contains(range.endContainer)) return false;
    var originalEmpty = new WeakMap();
    Array.prototype.forEach.call(leaf.querySelectorAll("strong, b, em, i, del, s, mark, code, a, sup, sub"), function (node) {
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
      var inline = part.querySelectorAll("strong, b, em, i, del, s, mark, code, a, sup, sub");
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
      while (cursor) { var following = cursor.nextElementSibling; cursor.parentNode.removeChild(cursor); if (cursor === endLeaf) break; cursor = following; }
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
    var lines = node.nodeName === "PRE" ? node.querySelectorAll(".code-line") : [];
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
    return { pre: pre, text: codeText(pre), anchor: anchor, focus: focus };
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

  function codeKey(root, event, options) {
    if (!/^(Enter|Tab|Backspace|Delete|ArrowUp|ArrowDown)$/.test(event.key) || event.altKey) return null;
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
    var width = Math.max(1, Math.floor(Number(options && options.indentSize) || 4));
    function lineBeginning(offset) { return offset > 0 ? text.lastIndexOf("\n", offset - 1) + 1 : 0; }
    var lineStart = lineBeginning(start), prefix = text.slice(lineStart, start);
    if (event.key === "Enter") {
      var indent = event.shiftKey ? "" : (/^[ \t]*/.exec(prefix) || [""])[0], insertion = "\n" + indent;
      var pairs = { "{": "}", "[": "]", "(": ")" };
      var pair = !event.shiftKey && pairs[text.charAt(start - 1)] === text.charAt(end) && text.charAt(end);
      if (pair) insertion += new Array(width + 1).join(" ");
      var offset = start + insertion.length;
      if (pair) insertion += "\n" + indent;
      return applyCodeEdit(root, context, text.slice(0, start) + insertion + text.slice(end), offset, offset);
    }
    function column(value) {
      var count = 0;
      for (var c = 0; c < value.length; c++) count += value.charAt(c) === "\t" ? width - count % width : 1;
      return count;
    }
    if (event.key === "Tab") {
      if (start === end && !event.shiftKey) return insertCodeText(root, new Array(width - column(prefix) % width + 1).join(" "));
      var last = lineBeginning(end > start && text.charAt(end - 1) === "\n" ? end - 1 : end);
      var edits = [], position = lineStart;
      while (position <= last) {
        var remove = event.shiftKey ? (/^(?:\t| +)/.exec(text.slice(position)) || [""])[0].slice(0, width).length : 0;
        var add = event.shiftKey ? "" : new Array(width + 1).join(" ");
        if (remove || add) edits.push({ start: position, remove: remove, add: add });
        var next = text.indexOf("\n", position); if (next < 0) break; position = next + 1;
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
      return applyCodeEdit(root, context, edited, mapOffset(context.anchor), mapOffset(context.focus));
    }
    if (start !== end) return insertCodeText(root, "");
    if (event.key === "Backspace") {
      if (!start) {
        if (text) return { changed: false };
        var empty = doc.createElement("p"); context.pre.parentNode.replaceChild(empty, context.pre);
        return { changed: true, target: empty, offset: 0 };
      }
      if (text.charAt(start - 1) === "\n") start--;
      else if (/^[ \t]+$/.test(prefix)) {
        var spaces = (/ +$/.exec(prefix) || [""])[0].length;
        start -= spaces ? Math.min(spaces, (column(prefix) - 1) % width + 1) : 1;
      } else return null;
    } else if (event.key === "Delete") {
      if (end === text.length) return { changed: false };
      if (text.charAt(end) === "\n") end++; else return null;
    }
    return applyCodeEdit(root, context, text.slice(0, start) + text.slice(end), start, start);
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
    var source = codeText(pre), cached = codeHighlights.get(pre);
    if (cached && cached.source === source && cached.language === language) return true;
    var html;
    try { html = render(source); } catch (error) { return false; }
    if (typeof html !== "string") return false;
    var holder = pre.ownerDocument.createElement("code"); holder.innerHTML = html;
    if (holder.textContent !== source) return false;
    var fragments = splitCodeHighlight(html), elements = pre.querySelectorAll(".code-line");
    if (fragments.length !== elements.length) return false;
    var selection = root.ownerDocument.defaultView.getSelection();
    var active = root.ownerDocument.activeElement, ownsFocus = active === root || root.contains(active);
    var bookmark = ownsFocus && selection && (pre.contains(selection.anchorNode) || pre.contains(selection.focusNode)) ? capture(root) : null;
    Array.prototype.forEach.call(elements, function (line, index) {
      var value = fragments[index] || '<br data-editor-linebox="true">';
      if (line.innerHTML !== value) line.innerHTML = value;
      if (!codeText(line) && !line.querySelector("br")) { var br = pre.ownerDocument.createElement("br"); br.setAttribute("data-editor-linebox", "true"); line.appendChild(br); }
    });
    codeHighlights.set(pre, { source: source, language: language });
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

  function createSourceProjection(root, markdown, blocks, serialize, options) {
    var previousProjection = sourceProjections.get(root);
    if (previousProjection) previousProjection.dispose();
    function nodes(auxiliary) {
      return Array.prototype.filter.call(root.children, function (node) {
        // Only bare editing lineboxes are source-neutral. An empty link or
        // authored inline element still owns Markdown even without text.
        if (node.tagName === "P" && !textLength(node) && !node.querySelector(":not(br)")) return false;
        return !!(options && options.isAuxiliary && options.isAuxiliary(node)) === !!auxiliary;
      });
    }
    var elements = nodes(), entries = [], previousEnd = 0;
    if (elements.length !== blocks.length) return null;
    for (var i = 0; i < blocks.length; i++) {
      var block = blocks[i];
      if (!isFinite(block.sourceStart) || !isFinite(block.sourceEnd) || typeof block.sourceStart !== "number" || typeof block.sourceEnd !== "number" || block.sourceStart < previousEnd || block.sourceEnd > markdown.length || block.sourceEnd <= block.sourceStart) return null;
      var rendered = serialize(elements[i]), expected = serialize(block.rendered);
      if (rendered !== expected) return null;
      entries.push({ node: elements[i], start: block.sourceStart, end: block.sourceEnd, rendered: rendered, checks: checkboxes(elements[i]) });
      previousEnd = block.sourceEnd;
    }
    function checkboxes(node) {
      return node.querySelectorAll ? Array.prototype.map.call(node.querySelectorAll('input[type="checkbox"]'), function (check) { return { node: check, checked: check.checked }; }) : [];
    }
    // Generated sections may combine source definitions from several intervals.
    // They can coexist with mapped blocks only while their content is unchanged.
    var auxiliaryEntries = nodes(true).map(function (node) { return { node: node, rendered: serialize(node), checks: checkboxes(node) }; });
    function controlsChanged(entry) { return entry.checks.some(function (check) { return check.node.checked !== check.checked; }); }
    var dirty = new WeakMap(), observer = null, disposed = false;
    function mutations(records) {
      records.forEach(function (record) {
        if (record.type === "attributes" && /^(data-editor-node|data-hl-state|data-hljs-src|contenteditable|aria-hidden|data-placeholder)$/.test(record.attributeName)) return;
        var node = record.target;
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
        disposed = true;
        if (observer) observer.disconnect();
        if (sourceProjections.get(root) === projection) sourceProjections.delete(root);
      },
      patch: function (source) {
        if (disposed || source !== markdown) return null;
        if (observer) mutations(observer.takeRecords());
        var current = nodes(), replacements = [], delta = 0, changed = false;
        var auxiliary = nodes(true);
        if (auxiliary.length !== auxiliaryEntries.length) return null;
        for (var a = 0; a < auxiliary.length; a++) {
          var generated = auxiliaryEntries[a];
          if (generated.node !== auxiliary[a]) return null;
          if ((!observer || dirty.has(generated.node) || controlsChanged(generated)) && serialize(generated.node) !== generated.rendered) return null;
        }
        // Structural replacement is bounded by unchanged node identities.
        // Splice only that source interval, retaining external definitions,
        // separators and the original document's terminal newline.
        if (current.length !== entries.length || entries.some(function (entry, index) { return entry.node !== current[index]; })) {
          var previousIndex = -1;
          for (var c = 0; c < current.length; c++) {
            var known = -1;
            for (var k = 0; k < entries.length; k++) if (entries[k].node === current[c]) { known = k; break; }
            if (known !== -1) { if (known <= previousIndex) return null; previousIndex = known; }
          }
          var prefix = 0, suffix = 0;
          while (prefix < entries.length && prefix < current.length && entries[prefix].node === current[prefix] && serialize(current[prefix]) === entries[prefix].rendered) prefix++;
          while (suffix < entries.length - prefix && suffix < current.length - prefix) {
            var oldIndex = entries.length - suffix - 1, newIndex = current.length - suffix - 1;
            if (entries[oldIndex].node !== current[newIndex] || serialize(current[newIndex]) !== entries[oldIndex].rendered) break;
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
          var value = current.slice(prefix, current.length - suffix).map(serialize).filter(function (text) { return text !== ""; }).join("\n\n");
          if (!removed && value) value = (prefix ? "\n\n" : "") + value + (!prefix && suffix ? "\n\n" : "");
          var result = source.slice(0, start) + value + source.slice(end);
          projection.dispose();
          return result;
        }
        for (var n = 0; n < entries.length; n++) {
          var entry = entries[n];
          var value = !observer || dirty.has(entry.node) || controlsChanged(entry) ? serialize(current[n]) : entry.rendered;
          var rendered = value, isChanged = rendered !== entry.rendered;
          if (isChanged && current[n].tagName === "TABLE") {
            var beforeLines = entry.rendered.split("\n"), afterLines = value.split("\n"), rawLines = source.slice(entry.start, entry.end).split("\n");
            // Body edits do not rewrite unchanged header/align source spelling.
            for (var headerLine = 0; headerLine < 2; headerLine++) if (beforeLines[headerLine] === afterLines[headerLine] && rawLines[headerLine] !== undefined) afterLines[headerLine] = rawLines[headerLine];
            value = afterLines.join("\n");
          }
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
            item.checks = checkboxes(item.node);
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
      if (composing(event) || !selection || !selection.rangeCount) return false;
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
    listen("keydown", function (event) {
      if (event.key && event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey && !/[()[\]{}"']/.test(event.key) && plainInput(event.key, event)) event.stopImmediatePropagation();
    }, true);
    return {
      dispatch: dispatch, flush: flush, snapshot: snapshot, isComposing: composing,
      autoPair: autoPair,
      adopt: function (key) { flush("boundary"); documentId = key || documentId; content = adapter.read(); version++; },
      dispose: function () { if (disposed) return; flush("boundary"); disposed = true; clearTimeout(timer); removers.forEach(function (remove) { remove(); }); var projection = sourceProjections.get(root); if (projection) projection.dispose(); }
    };
  }

  var api = { version: "1.6.1", create: create, source: { createProjection: createSourceProjection }, selection: { capture: capture, restore: restore, place: place, afterInline: afterInline, offsetAt: offsetAt, pointAt: pointAt, textLength: textLength }, structures: { listIndent: listIndent, listKey: listKey, tableTab: tableTab, tableKey: tableKey, paragraphKey: paragraphKey }, code: { context: codeContext, text: codeText, key: codeKey, insert: insertCodeText, reconcile: reconcileCode, highlight: highlightCode }, convertInline: convertInline, textRun: textRun, splitLeaf: splitLeaf, ensureTrailingParagraph: ensureTrailingParagraph };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else host.EditorCore = api;
}(typeof window !== "undefined" ? window : this));
