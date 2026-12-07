import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { withBrowser, sleep } from './lib/browser-session.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const product = JSON.parse(fs.readFileSync(path.join(root, 'product.json'), 'utf8'));
const evidence = fs.mkdtempSync(path.join(os.tmpdir(), 'zenmd-enter-'));
// Browser plugin not available. Reuse the project's Chromium/CDP runner.
const cases = [
  { id: 'plain-end', markdown: 'alpha', selector: 'p', offset: 5, after: 'alpha', probe: 'alpha\n\nX' },
  { id: 'code-end', markdown: '`alpha`', selector: 'code', offset: 5, after: '`alpha`', probe: '`alpha`\n\nX' },
  { id: 'code-middle', markdown: '`alpha`', selector: 'code', offset: 2, after: '`al`\n\n`pha`', probe: '`al`\n\n`Xpha`' },
  { id: 'link-end', markdown: '[alpha](https://example.com)', selector: 'a', offset: 5, after: '[alpha](https://example.com)', probe: '[alpha](https://example.com)\n\nX' },
  { id: 'link-middle', markdown: '[alpha](https://example.com)', selector: 'a', offset: 2, after: '[al](https://example.com)\n\n[pha](https://example.com)', probe: '[al](https://example.com)\n\nX[pha](https://example.com)' },
  { id: 'underline-end', markdown: '<u>alpha</u>', selector: 'u', offset: 5, after: '<u>alpha</u>', probe: '<u>alpha</u>\n\nX' },
  { id: 'strong-end', markdown: '**alpha**', selector: 'strong', offset: 5, after: '**alpha**', probe: '**alpha**\n\nX' }
];

await withBrowser(root, async ({ send, evaluate, logs, baseUrl }) => {
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: baseUrl + '/index.html?enter-qa=' + Date.now() });
  for (let i = 0; i < 100 && !await evaluate('!!window.__MarkdownStudioTest'); i++) await sleep(50);
  assert.ok((await evaluate('document.title')).endsWith(' - ' + product.name));
  const content = () => evaluate('markdownInput.value');
  async function key(key, code, modifiers = 0) {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key, windowsVirtualKeyCode: code, modifiers, text: key === 'Enter' ? '\r' : '' });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key, windowsVirtualKeyCode: code, modifiers });
  }
  for (const beforeinput of [true, false]) {
    await evaluate(`window.suppressBeforeinput = ${!beforeinput}; document.addEventListener('beforeinput', window.blockBeforeinput || (window.blockBeforeinput = event => { if (suppressBeforeinput) event.stopImmediatePropagation(); }), true)`);
    for (const test of cases) {
      await evaluate(`(() => {
        markdownInput.value = ${JSON.stringify(test.markdown)};
        markdownInput.dispatchEvent(new Event('input', {bubbles:true}));
        document.querySelector('[data-mode="write"]').click();
        preview.focus();
        const node = preview.querySelector(${JSON.stringify(test.selector)}).firstChild;
        const range = document.createRange(); range.setStart(node, ${test.offset}); range.collapse(true);
        getSelection().removeAllRanges(); getSelection().addRange(range);
      })()`);
      await sleep(60); // Let the normal selection handler expose inline source.
      if (test.selector !== 'p') assert.ok(await evaluate('!!preview.querySelector(".md-raw-inline")'), test.id + ' enters inline source');
      await key('Enter', 13);
      await sleep(350);
      assert.equal(await content(), test.after, test.id + ' keeps complete inline syntax');
      const destination = await evaluate(`(() => {
        const selection = getSelection(), second = preview.querySelectorAll('p')[1];
        const range = document.createRange(); range.selectNodeContents(second); range.setEnd(selection.anchorNode, selection.anchorOffset);
        return { active: document.activeElement.id, inSecond: second.contains(selection.anchorNode), offset: range.toString().length,
          highlighted: second.classList.contains('is-source-active'), below: second.getBoundingClientRect().top > preview.firstElementChild.getBoundingClientRect().top };
      })()`);
      assert.deepEqual(destination, { active: 'preview', inSecond: true, offset: 0, highlighted: true, below: true }, test.id + ' caret and activity move together');
      await send('Input.insertText', { text: 'X' }); await sleep(350);
      assert.equal(await content(), test.probe, test.id + ' next insertion');
      await key('z', 90, 2); await sleep(60);
      assert.equal(await content(), test.after, test.id + ' undo insertion');
      await key('y', 89, 2); await sleep(60);
      assert.equal(await content(), test.probe, test.id + ' redo insertion');
      if (beforeinput && test.id === 'link-end') {
        const screenshot = await send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(evidence, 'link-enter.png'), Buffer.from(screenshot.data, 'base64'));
      }
      console.log(`PASS Enter ${test.id} beforeinput=${beforeinput}`);
    }
  }
  assert.ok(!logs.some(log => log.type === 'exception' || log.level === 'error'), JSON.stringify(logs));
});
console.log('Enter screenshot evidence ' + evidence);
