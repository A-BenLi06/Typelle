import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { withBrowser, sleep } from './lib/browser-session.mjs';
import { assertEditor } from './lib/editor-assertions.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cases = JSON.parse(fs.readFileSync(path.join(root, 'tests/editor-input-cases.json'), 'utf8')).cases;
assert.ok(cases.length > 0, 'No input cases');
const evidence = [];
let cancellation;
const rounds = Number(process.env.EDITOR_INPUT_ROUNDS || 1);
assert.ok(Number.isInteger(rounds) && rounds > 0, 'Invalid replay rounds');

await withBrowser(root, async ({ send, evaluate, logs, baseUrl }) => {
  await send('Page.navigate', { url: baseUrl + '/index.html?input-test=' + Date.now() });
  let ready = false;
  for (let i = 0; i < 100; i++) {
    ready = await evaluate('!!window.__MarkdownStudioTest');
    if (ready) break;
    await sleep(50);
  }
  assert.ok(ready, 'Editor did not initialize');
  const beforeCancel = await evaluate(`(() => {
    const root = document.getElementById('preview'); root.focus();
    const paragraph = root.querySelector('p');
    const range = document.createRange(); range.selectNodeContents(paragraph); range.collapse(true);
    getSelection().removeAllRanges(); getSelection().addRange(range);
    return { markdown: document.getElementById('markdownInput').value, dirty: window.__MarkdownStudioTest.isDirty(), version: window.__MarkdownStudioTest.editorSnapshot().version };
  })()`);
  await send('Input.imeSetComposition', { text: '\u4e2d', selectionStart: 1, selectionEnd: 1 });
  await send('Input.imeSetComposition', { text: '', selectionStart: 0, selectionEnd: 0 });
  await sleep(50);
  const afterCancel = await evaluate(`({ markdown: document.getElementById('markdownInput').value, dirty: window.__MarkdownStudioTest.isDirty(), version: window.__MarkdownStudioTest.editorSnapshot().version })`);
  assert.deepEqual(afterCancel, beforeCancel, 'Cancelled composition must preserve untouched Markdown, dirty state and transaction version');
  cancellation = { before: beforeCancel, after: afterCancel };
  console.log('PASS browser composition cancellation preserves untouched document');
  const observation = selector => evaluate(`(() => {
    const root = document.getElementById('preview'), s = getSelection();
    const elements = Array.from(root.querySelectorAll(${JSON.stringify(selector)}));
    function point(node, offset) {
      const e = (node.nodeType === 1 ? node : node.parentElement).closest(${JSON.stringify(selector)});
      if (!e) return null;
      const r = document.createRange(); r.selectNodeContents(e); r.setEnd(node, offset);
      const fragment = r.cloneContents();
      fragment.querySelectorAll('input, button, .md-math-tooltip, .code-line-no').forEach(n => n.remove());
      return { index: elements.indexOf(e), offset: fragment.textContent.length };
    }
    return { markdown: document.getElementById('markdownInput').value, anchor: point(s.anchorNode, s.anchorOffset), focus: point(s.focusNode, s.focusOffset) };
  })()`);
  async function prepare(test) {
    await evaluate(`(() => {
      const source = document.getElementById('markdownInput');
      source.value = ${JSON.stringify(test.markdown)};
      source.dispatchEvent(new Event('input', { bubbles: true }));
      const mode = document.querySelector('button[data-mode="write"]'); if (mode) mode.click();
      const root = document.getElementById('preview'); root.focus();
      const e = root.querySelectorAll(${JSON.stringify(test.selector)})[${test.index}];
      if (!e) throw new Error('Missing initial leaf');
      function point(offset) { const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); let n; while (n = w.nextNode()) { if (offset <= n.length) return [n, offset]; offset -= n.length; } return [e, e.childNodes.length]; }
      const a = point(${test.anchor}), f = point(${test.focus}); getSelection().setBaseAndExtent(a[0], a[1], f[0], f[1]);
    })()`);
    await sleep(50);
  }
  for (let round = 0; round < rounds; round++) for (const test of cases) {
    if (process.env.EDITOR_INPUT_CASE && process.env.EDITOR_INPUT_CASE !== test.id) continue;
    await prepare(test);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await sleep(20);
    const afterEnter = await observation(test.selector);
    const target = { index: test.targetIndex, offset: 0 };
    assertEditor(afterEnter, { markdown: test.afterEnter, anchor: target, focus: target }, test.id + ' Enter');
    await send('Input.insertText', { text: 'X' });
    await sleep(350);
    const afterProbe = await observation(test.selector);
    const probeTarget = { index: test.targetIndex, offset: 1 };
    assertEditor(afterProbe, { markdown: test.afterProbe, anchor: probeTarget, focus: probeTarget }, test.id + ' actual insertion');
    evidence.push({ id: test.id, round, afterEnter, afterProbe });
    async function shortcut(key, code) {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: key.toUpperCase().charCodeAt(0), modifiers: 2 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: key.toUpperCase().charCodeAt(0), modifiers: 2 });
      await sleep(50);
    }
    await shortcut('z', 'KeyZ');
    assertEditor(await observation(test.selector), { markdown: test.afterEnter, anchor: target, focus: target }, test.id + ' undo insertion');
    await shortcut('z', 'KeyZ');
    assertEditor(await observation(test.selector), { markdown: test.markdown, anchor: { index: test.index, offset: test.anchor }, focus: { index: test.index, offset: test.focus } }, test.id + ' undo Enter');
    await shortcut('y', 'KeyY');
    assertEditor(await observation(test.selector), { markdown: test.afterEnter, anchor: target, focus: target }, test.id + ' redo Enter');
    await shortcut('y', 'KeyY');
    assertEditor(await observation(test.selector), { markdown: test.afterProbe, anchor: probeTarget, focus: probeTarget }, test.id + ' redo insertion');
    console.log(`PASS input ${test.id} round ${round + 1}`);
  }
  assert.ok(evidence.length > 0, 'No input cases executed');
  const shortcuts = JSON.parse(fs.readFileSync(path.join(root, 'tests/editor-shortcut-cases.json'), 'utf8'));
  assert.ok(shortcuts.length > 0, 'No shortcut cases');
  async function character(ch) {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: ch, text: ch });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ch });
  }
  for (const test of shortcuts) {
    await prepare({ markdown: '', selector: 'p', index: 0, anchor: 0, focus: 0 });
    for (const ch of test.marker) await character(ch);
    await character(test.trigger);
    await sleep(30);
    const destination = await observation(test.selector);
    const failureContext = destination.anchor ? '' : await evaluate(`JSON.stringify({ mode: document.querySelector('.app-shell').getAttribute('data-mode'), html: document.getElementById('preview').innerHTML, active: document.activeElement && document.activeElement.id, anchor: getSelection().anchorNode && getSelection().anchorNode.nodeName, offset: getSelection().anchorOffset })`);
    assert.deepEqual(destination.anchor, { index: 0, offset: 0 }, `${test.id}: conversion anchor ${failureContext}`);
    assert.deepEqual(destination.focus, { index: 0, offset: 0 }, `${test.id}: conversion focus`);
    await send('Input.insertText', { text: 'X' }); await sleep(350);
    assertEditor(await observation(test.selector), { markdown: test.markdown, anchor: { index: 0, offset: 1 }, focus: { index: 0, offset: 1 } }, test.id + ' actual insertion');
    console.log(`PASS input shortcut ${test.id}`);
  }
  await prepare({ markdown: 'alpha', selector: 'p', index: 0, anchor: 5, focus: 5 });
  await send('Input.imeSetComposition', { text: '\u4e2d\u6587', selectionStart: 2, selectionEnd: 2 });
  const during = await evaluate('window.__MarkdownStudioTest.editorSnapshot()');
  assert.equal(during.composition.active, true, 'Browser composition session is tracked');
  await send('Input.insertText', { text: '\u4e2d\u6587' });
  await sleep(50);
  assertEditor(await observation('p'), { markdown: 'alpha\u4e2d\u6587', anchor: { index: 0, offset: 7 }, focus: { index: 0, offset: 7 } }, 'composition commit');
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'z', code: 'KeyZ', modifiers: 2, windowsVirtualKeyCode: 90 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'z', code: 'KeyZ', modifiers: 2, windowsVirtualKeyCode: 90 });
  await sleep(50);
  assertEditor(await observation('p'), { markdown: 'alpha', anchor: { index: 0, offset: 5 }, focus: { index: 0, offset: 5 } }, 'one composition undo');
  console.log('PASS browser composition and one-step undo (Windows IME pending)');
  assert.ok(!logs.some(l => l.type === 'exception' || (l.type === 'console' && l.level === 'error')), JSON.stringify(logs));
});
fs.mkdirSync(path.join(root, 'artifacts/editor-input'), { recursive: true });
fs.writeFileSync(path.join(root, 'artifacts/editor-input/replay.json'), JSON.stringify({ utc: new Date().toISOString(), rounds, evidence, cancellation, nativeStatus: 'pending' }, null, 2));
