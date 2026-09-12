# -*- coding: utf-8 -*-
"""Add first-line-indent CSS rules."""
import io

p = "styles.css"
s = io.open(p, encoding="utf-8").read()
anchor = "/* Preference: hide code fence line numbers */"
assert anchor in s, "anchor missing"
addition = """/* Preference: first line indent for paragraphs */
.markdown-body.first-line-indent p {
  text-indent: 2em;
}

.markdown-body.first-line-indent li p,
.markdown-body.first-line-indent .callout-body p {
  text-indent: 0;
}

""" + anchor
s = s.replace(anchor, addition, 1)
io.open(p, "w", encoding="utf-8", newline="\n").write(s)
print("indent css added")
