import fs from "node:fs";

const path = "styles.css";
const css = fs.readFileSync(path, "utf8");
const lines = css.split("\n");

// Grid containers in EdgeHTML only honor the legacy grid-gap name; flex
// containers ignore grid-gap entirely, so duplicating every gap declaration
// is safe for both engine families and for modern Chromium.
const pass1 = [];
let gridGapCount = 0;
for (const line of lines) {
  pass1.push(line);
  const m = line.match(/^(\s*)gap:\s*([^;]+);\s*$/);
  if (m) {
    pass1.push(`${m[1]}grid-gap: ${m[2]};`);
    gridGapCount += 1;
  }
}

// EdgeHTML lacks the place-items shorthand; the longhands do the same work.
const pass2 = [];
let placeItemCount = 0;
for (const line of pass1) {
  if (/place-items:\s*center\s*;/.test(line)) {
    const indent = line.match(/^\s*/)[0];
    pass2.push(`${indent}align-items: center;`);
    pass2.push(`${indent}justify-items: center;`);
    placeItemCount += 1;
    continue;
  }
  if (/place-items:\s*start\s+center\s*;/.test(line)) {
    const indent = line.match(/^\s*/)[0];
    pass2.push(`${indent}align-items: start;`);
    pass2.push(`${indent}justify-items: center;`);
    placeItemCount += 1;
    continue;
  }
  pass2.push(line);
}

// Flex rows: EdgeHTML ignores flexbox gap, so primary chrome rows switch to
// margin-based spacing. The trailing gap:0 block wins the cascade (same
// specificity, later in source), keeping Chromium from doubling the spacing.
const flexRows = [
  [".topbar", "8px"],
  [".brand", "10px"],
  [".top-actions", "6px"],
  [".formatbar", "6px"],
  [".inline-toolbar", "5px"],
  [".settings-header", "12px"],
  [".inspector-header", "6px"],
  [".ui-style-row", "10px"],
  [".settings-row", "10px"],
  [".settings-check", "9px"],
  [".search-option", "6px"],
  [".command-item", "8px"],
  [".recent-row", "6px"],
  [".recent-open", "2px"],
  [".shortcut-row", "14px"],
  [".about-hero", "12px"],
  [".callout-title", "6px"],
  [".footnote-backrefs", "6px"],
  [".wiki-embed", "8px"],
  [".kbd-popover-actions", "4px"],
  [".reference-popover-actions", "4px"],
  [".frontmatter-popover-actions", "4px"],
  [".footnote-popover-actions", "4px"],
  [".callout-popover-actions", "4px"],
  [".image-popover-actions", "4px"],
  [".math-popover-actions", "4px"],
  [".diagram-popover-actions", "4px"],
  [".search-options", "8px"],
];

const block = [
  "",
  "/* --- EdgeHTML fallbacks: flex gap, place-items, line width ------------ */",
  "",
  "/* EdgeHTML ignores flexbox gap; adjacent margins take over, and the trailing",
  "   gap:0 keeps engines that support flex gap from doubling the spacing. */",
];
for (const [selector, margin] of flexRows) {
  block.push(`${selector} > * + * { margin-left: ${margin}; }`);
}
block.push("");
for (const [selector] of flexRows) {
  block.push(`${selector} { gap: 0; }`);
}
block.push("");

const out = [...pass2, ...block].join("\n");
fs.writeFileSync(path, out);
console.log(`grid-gap duplicates: ${gridGapCount}, place-items converted: ${placeItemCount}, flex rows: ${flexRows.length}`);
