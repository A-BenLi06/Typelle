(function () {
  "use strict";
  function canonical(html, oracle) {
    var root = new DOMParser().parseFromString(html, "text/html").body;
    var blocks = /^(ADDRESS|ARTICLE|ASIDE|BLOCKQUOTE|DIV|DL|FIELDSET|FIGURE|FOOTER|FORM|H[1-6]|HEADER|HR|LI|MAIN|NAV|OL|P|PRE|SECTION|TABLE|TBODY|THEAD|TR|UL)$/;
    function children(node, literal) {
      var output = [];
      Array.prototype.forEach.call(node.childNodes, function (child) {
        var values = walk(child, literal);
        values.forEach(function (value) {
          if (typeof value === "string" && typeof output[output.length - 1] === "string") output[output.length - 1] += value;
          else output.push(value);
        });
      });
      if (!literal) {
        output = output.filter(function (value, index) {
          if (typeof value !== "string" || value.trim()) return true;
          var previous = output[index - 1], next = output[index + 1];
          return !(node === root || /^(TABLE|THEAD|TBODY|TFOOT|TR|COLGROUP)$/.test(node.nodeName) || (previous && typeof previous !== "string" && blocks.test(previous.tag.toUpperCase())) || (next && typeof next !== "string" && blocks.test(next.tag.toUpperCase())));
        });
        if (node === root || blocks.test(node.nodeName) || /^(TD|TH)$/.test(node.nodeName)) {
          if (typeof output[0] === "string") output[0] = output[0].replace(/^ +/, "");
          if (typeof output[output.length - 1] === "string") output[output.length - 1] = output[output.length - 1].replace(/ +$/, "");
        }
        output.forEach(function (value, index) {
          if (typeof value === "string" && index && output[index - 1].tag === "input") output[index] = value.replace(/^ +/, "");
        });
      }
      return output.filter(function (value) { return value !== ""; });
    }
    function walk(node, literal) {
      if (node.nodeType === 3) return [literal ? node.data : node.data.replace(/[\t\r\n ]+/g, " ")];
      if (node.nodeType !== 1) return [];
      if (!oracle && node.matches(".trailing-paragraph,button,.code-line-no,.md-math-tooltip,.eq-no,[data-editor-decoration],br[data-editor-linebox]")) return [];
      if (!oracle && node.matches(".md-list-block,.md-list-continuation")) return children(node, literal);
      if (!oracle && node.matches(".md-diagram,.md-math")) {
        var source = node.querySelector("pre code");
        return [{ tag: node.matches(".md-diagram") ? "diagram" : "math", source: source ? source.textContent : null }];
      }
      var tag = node.tagName.toLowerCase(), attributes = {};
      if (tag === "pre" && node.querySelector("code")) {
        var code = node.querySelector("code"), rows = node.querySelectorAll(".code-line");
        var value = rows.length ? Array.prototype.map.call(rows, function (row) { return row.textContent; }).join("\n") : code.textContent.replace(/\n$/, "");
        var language = node.getAttribute("data-lang") || (code.getAttribute("class") || "").split(/\s+/)[0].replace(/^language-/, "");
        return [{ tag: "pre", language: language, text: value }];
      }
      ["href", "src", "alt", "title", "start", "type", "colspan", "rowspan"].forEach(function (name) {
        if (!node.hasAttribute(name)) return;
        var value = node.getAttribute(name);
        if ((name === "title" || name === "alt") && value === "") return;
        if (name === "href" || name === "src") {
          try { value = new URL(value, "https://fixture.invalid/").href; } catch (_) { /* Keep malformed URLs verbatim for comparison. */ }
        }
        if (name !== "start" || Number(value) !== 1) attributes[name] = value;
      });
      if (tag === "input" && node.type === "checkbox") attributes.checked = node.checked;
      if (tag === "td" || tag === "th") {
        var alignment = node.getAttribute("align") || node.style.textAlign;
        if (alignment && alignment !== "left") attributes.align = alignment;
      }
      return [{ tag: tag, attributes: attributes, children: children(node, literal || tag === "pre" || tag === "code") }];
    }
    return JSON.stringify(children(root, false));
  }
  function source() { return document.getElementById("markdownInput").value; }
  function mode(name) {
    var button = document.querySelector('button[data-mode="' + name + '"]');
    if (!button) throw new Error("Missing mode: " + name);
    button.click();
    if (window.__MarkdownStudioTest.getMode() !== name) throw new Error("Mode was not entered: " + name);
  }
  function load(markdown) {
    mode("source");
    var input = document.getElementById("markdownInput"); input.value = markdown;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    mode("read");
  }
  function html() { return document.getElementById("preview").innerHTML; }
  window.UpstreamTest = { canonical: canonical, load: load, source: source, mode: mode, html: html };
}());
