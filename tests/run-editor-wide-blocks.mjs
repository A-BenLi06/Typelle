import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { withBrowser, sleep } from './lib/browser-session.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const values = ['North', 'South', 'East', 'West', 'First', 'Second', 'Third'];
const longValue = 'UnbrokenTableValue'.repeat(10);
const formula = Array.from({ length: 36 }, (_, index) => `x_{${index + 1}}`).join(' + ');
const row = cells => '| ' + cells.join(' | ') + ' |';
const markdown = [
  '# Width checks',
  '',
  row(['Name', 'Value']),
  row(['---', '---']),
  row(['ID', longValue]),
  '',
  row(['Team', 'Status', 'Review', 'Date', 'Owner', 'Priority', 'Notes']),
  '|:----|---:|------|:---:|-----|----|-------|',
  row(values),
  '',
  '$$',
  'a + b = c',
  '$$',
  '',
  '$$',
  formula,
  '$$',
  '',
  `Inline start $${formula}$ inline end.`,
].join('\n');

await withBrowser(root, async ({ send, evaluate, logs, baseUrl }) => {
  await send('Page.navigate', { url: baseUrl + '/index.html?wide-blocks' });
  for (let attempt = 0; attempt < 100 && !await evaluate('!!window.__MarkdownStudioTest'); attempt++) await sleep(50);
  assert.ok(await evaluate('!!window.__MarkdownStudioTest'), 'Editor initialized');

  async function viewport(width) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 780, deviceScaleFactor: 1, mobile: false });
    await sleep(180);
  }

  async function key(key, code, windowsVirtualKeyCode, text) {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode, text });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode });
  }

  async function measurements() {
    return evaluate(`(() => {
      const preview = document.getElementById('preview');
      const panes = [preview, preview.closest('.preview-pane'), document.documentElement];
      const fits = node => node.scrollWidth <= node.clientWidth + 1;
      const localScroll = node => {
        if (!['auto', 'scroll'].includes(getComputedStyle(node).overflowX)) return 0;
        const original = node.scrollLeft;
        node.scrollLeft = node.scrollWidth;
        const distance = node.scrollLeft;
        node.scrollLeft = original;
        return distance;
      };
      const [compactTable, wideTable] = preview.querySelectorAll('.md-table-scroll');
      const compactCell = compactTable.querySelector('tbody td:last-child');
      const cellRange = document.createRange();
      cellRange.selectNodeContents(compactCell);
      const headingRange = document.createRange();
      headingRange.selectNodeContents(wideTable.querySelector('th'));
      const [shortMath, wideMath] = preview.querySelectorAll('.math-render');
      const shortBounds = shortMath.getBoundingClientRect();
      const bases = shortMath.querySelectorAll('.katex-html > .base');
      const startInset = bases[0].getBoundingClientRect().left - shortBounds.left;
      const endInset = shortBounds.right - bases[bases.length - 1].getBoundingClientRect().right;
      const inline = preview.querySelector('code.inline-math-rendered');
      return {
        outerFits: panes.every(fits),
        compactFits: fits(compactTable),
        compactText: compactCell.textContent,
        compactLines: cellRange.getClientRects().length,
        wideClient: wideTable.clientWidth,
        wideScroll: localScroll(wideTable),
        wideHeadingLines: headingRange.getClientRects().length,
        shortCentered: Math.abs(startInset - endInset) <= 3,
        displayWidth: wideMath.querySelector('.katex-html').getBoundingClientRect().width,
        displayScroll: localScroll(wideMath),
        inlineScroll: localScroll(inline),
      };
    })()`);
  }

  await viewport(1280);
  await evaluate(`(() => {
    const source = document.getElementById('markdownInput');
    source.value = ${JSON.stringify(markdown)};
    source.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('button[data-mode="read"]').click();
  })()`);
  await evaluate('document.fonts.ready.then(() => true)');
  const rendered = await evaluate(`({ tables: document.querySelectorAll('#preview .md-table-scroll > table').length,
    displays: document.querySelectorAll('#preview .math-render .katex').length,
    inline: document.querySelectorAll('#preview code.inline-math-rendered .katex').length })`);
  assert.deepEqual(rendered, { tables: 2, displays: 2, inline: 1 }, 'The Markdown fixture renders both semantic tables and all three equations');
  const desktop = await measurements();
  assert.ok(desktop.outerFits && desktop.compactFits && desktop.shortCentered, JSON.stringify(desktop));
  assert.equal(desktop.wideScroll, 0, 'The table uses available desktop width without horizontal scrolling');

  await viewport(390);
  const narrow = await measurements();
  assert.ok(narrow.outerFits, 'The page, preview pane and article do not scroll horizontally');
  assert.ok(narrow.compactFits && narrow.compactLines > 1, 'A compact table wraps a long cell as it shrinks');
  assert.equal(narrow.compactText, longValue);
  assert.ok(narrow.wideClient < desktop.wideClient && narrow.wideScroll > 0, 'A many-column table scrolls locally after reaching its minimum width');
  assert.equal(narrow.wideHeadingLines, 1, 'The scroll threshold leaves room for a short table heading');
  assert.ok(narrow.shortCentered, 'A short display formula stays centered');
  assert.ok(narrow.displayScroll > 0, 'A wide display formula scrolls locally');
  assert.ok(Math.abs(narrow.displayWidth - desktop.displayWidth) <= 1, 'A wide display formula retains its intrinsic width');
  assert.ok(narrow.inlineScroll > 0, 'A long inline formula scrolls locally');

  const reachedEnd = await evaluate(`(() => {
    const scroller = document.querySelectorAll('#preview .math-render')[1];
    const bases = scroller.querySelectorAll('.katex-html > .base');
    const bounds = scroller.getBoundingClientRect();
    const first = bases[0].getBoundingClientRect();
    scroller.scrollLeft = scroller.scrollWidth;
    const last = bases[bases.length - 1].getBoundingClientRect();
    return first.left >= bounds.left - 1 && first.right <= bounds.right + 1 &&
      last.left >= bounds.left - 1 && last.right <= bounds.right + 1;
  })()`);
  assert.ok(reachedEnd, 'The left and right ends of the wide equation are reachable');

  const start = await evaluate(`(() => {
    document.querySelector('button[data-mode="write"]').click();
    const preview = document.getElementById('preview');
    const scroller = preview.querySelectorAll('.md-table-scroll')[1];
    const cells = Array.from(scroller.querySelectorAll('tbody td'));
    preview.focus();
    scroller.scrollLeft = 0;
    const right = scroller.getBoundingClientRect().right;
    const starts = cells.map(cell => cell.getBoundingClientRect().left);
    const nextIndex = starts.findIndex(left => left >= right - 1);
    if (nextIndex > 0) {
      const caret = document.createRange();
      caret.selectNodeContents(cells[nextIndex - 1]);
      caret.collapse(true);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(caret);
    }
    return { nextIndex, right, starts };
  })()`);
  const { nextIndex } = start;
  assert.ok(nextIndex > 0, 'An editable cell starts beyond the horizontal viewport: ' + JSON.stringify(start));
  await key('Tab', 'Tab', 9);
  const position = await evaluate(`(() => {
    const selection = window.getSelection();
    const node = selection.focusNode;
    const cell = (node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement).closest('td');
    if (!cell) return null;
    const scroller = cell.closest('.md-table-scroll');
    const bounds = scroller.getBoundingClientRect();
    const rect = cell.getBoundingClientRect();
    return { index: cell.cellIndex, offset: selection.focusOffset,
      visible: rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1, moved: scroller.scrollLeft > 0 };
  })()`);
  assert.deepEqual(position, { index: nextIndex, offset: 0, visible: true, moved: true }, 'Tab reveals the next cell and places the caret at its start');

  await key('z', 'KeyZ', 90, 'z');
  const expectedValues = values.slice();
  expectedValues[nextIndex] = 'z' + expectedValues[nextIndex];
  const expected = markdown.replace(row(values), row(expectedValues));
  const persisted = await evaluate(`(() => {
    document.querySelector('button[data-mode="source"]').click();
    return document.getElementById('markdownInput').value;
  })()`);
  assert.equal(persisted, expected, 'Typing after Tab changes only the focused table cell and retains the exact alignment row');
  assert.deepEqual(logs.filter(log => log.type === 'exception' || log.level === 'error'), []);
  console.log('PASS wide blocks: desktop and narrow table layout, scrolling to the next editable cell, exact source, and local formula scrolling');
  console.log(`390px viewport horizontal scroll ranges: table ${narrow.wideScroll}px, display math ${narrow.displayScroll}px, inline math ${narrow.inlineScroll}px`);
});
