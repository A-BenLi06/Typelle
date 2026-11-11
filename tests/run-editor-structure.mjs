import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { withBrowser, sleep } from './lib/browser-session.mjs';
import { assertEditor } from './lib/editor-assertions.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const allCases = JSON.parse(fs.readFileSync(path.join(root, 'tests/editor-structure-cases.json'), 'utf8')).cases;
const selection = process.env.EDITOR_STRUCTURE_CASE;
const requested = selection === undefined ? [] : selection.split(',').map(id => id.trim());
assert.ok(allCases.length && requested.every(id => id && allCases.some(test => test.id === id)), 'Empty or unknown structure cases');
const cases = allCases.filter(test => !requested.length || requested.includes(test.id));
const results = [];
const beforeinput = process.env.EDITOR_STRUCTURE_BEFOREINPUT !== '0';

await withBrowser(root, async ({ send, evaluate, logs, baseUrl }) => {
  await send('Page.navigate', { url: baseUrl + '/index.html?structure-test=' + Date.now() });
  let ready = false;
  for (let i = 0; i < 100; i++) { if (await evaluate('!!window.__MarkdownStudioTest')) { ready = true; break; } await sleep(50); }
  assert.ok(ready, 'Editor did not initialize');
  if (!beforeinput) await evaluate(`document.addEventListener('beforeinput', event => event.stopImmediatePropagation(), true)`);
  async function key(key, modifiers = 0) {
    const code = { Enter: 13, Tab: 9, Backspace: 8, Delete: 46 }[key] || key.toUpperCase().charCodeAt(0);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key, windowsVirtualKeyCode: code, modifiers, text: key === 'Enter' ? '\r' : key.length === 1 && modifiers === 0 ? key : '' });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key, windowsVirtualKeyCode: code, modifiers });
  }
  const observe = selector => evaluate(`(() => {
    const root = document.getElementById('preview'), selection = getSelection();
    const elements = Array.from(root.querySelectorAll(${JSON.stringify(selector)}));
    function length(node) {
      if (node.nodeType === 3) return node.length;
      if (node.matches && node.matches('input,button,ul,ol,.code-line-no,.md-math-tooltip')) return 0;
      if (node.nodeName === 'BR') return node.hasAttribute('data-editor-linebox') ? 0 : 1;
      return Array.from(node.childNodes).reduce((total, child) => total + length(child), 0);
    }
    function point(node, offset) {
      if (!node || !root.contains(node)) return null;
      const element = (node.nodeType === 1 ? node : node.parentElement).closest(${JSON.stringify(selector)});
      if (!element) return null;
      const range = document.createRange(); range.selectNodeContents(element); range.setEnd(node, offset);
      return { index: elements.indexOf(element), offset: length(range.cloneContents()) };
    }
    return { markdown: document.getElementById('markdownInput').value, anchor: point(selection.anchorNode, selection.anchorOffset), focus: point(selection.focusNode, selection.focusOffset), html: root.innerHTML, dirty: window.__MarkdownStudioTest.isDirty(), version: window.__MarkdownStudioTest.editorSnapshot().version };
  })()`);
  async function prepare(test) {
    await evaluate(`(() => {
      const source = document.getElementById('markdownInput'); source.value = ${JSON.stringify(test.markdown)};
      source.dispatchEvent(new Event('input', {bubbles:true}));
      const mode = document.querySelector('button[data-mode="write"]'); if (mode) mode.click();
      const root = document.getElementById('preview'); root.focus();
      const elements = root.querySelectorAll(${JSON.stringify(test.selector)});
      if (!elements[${test.index}] || !elements[${test.focusIndex ?? test.index}]) throw new Error('Missing initial structure');
      function point(element, offset) {
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT, { acceptNode(node) { return node.parentElement.closest('input,button') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT; } });
        let node; while (node = walker.nextNode()) { if (offset <= node.length) return [node, offset]; offset -= node.length; }
        return [element, element.childNodes.length];
      }
      const a = point(elements[${test.index}], ${test.anchor}), f = point(elements[${test.focusIndex ?? test.index}], ${test.focus}); getSelection().setBaseAndExtent(a[0], a[1], f[0], f[1]);
    })()`);
    await sleep(50);
  }
  for (const test of cases) {
    const result = { id: test.id };
    try {
      await prepare(test); result.before = await observe(test.selector);
      await key(test.key, test.shift ? 8 : 0); await sleep(350);
      result.after = await observe(test.selector);
      const destination = { markdown: test.after, anchor: { index: test.targetIndex, offset: test.targetAnchor }, focus: { index: test.targetIndex, offset: test.targetFocus } };
      assertEditor(result.after, destination, test.id);
      if (test.shape) assert.ok(await evaluate(`!!document.getElementById('preview').querySelector(${JSON.stringify(test.shape)})`), test.id + ': real DOM structure');
      if (test.unchanged) assert.equal(result.after.version, result.before.version, test.id + ': navigation/no-op cannot commit content');
      await send('Input.insertText', {text:'X'}); await sleep(350); result.probe = await observe(test.selector);
      const inserted = Math.min(test.targetAnchor, test.targetFocus) + 1;
      const probeDestination = { markdown: test.probe, anchor: { index: test.targetIndex, offset: inserted }, focus: { index: test.targetIndex, offset: inserted } };
      assertEditor(result.probe, probeDestination, test.id + ': actual next insertion');
      await key('z', 2); await sleep(50);
      result.undoInsertion = await observe(test.selector);
      assertEditor(result.undoInsertion, destination, test.id + ': undo insertion');
      if (test.after !== test.markdown) {
        await key('z', 2); await sleep(50);
        assertEditor(await observe(test.selector), { markdown: test.markdown, anchor: { index: test.index, offset: test.anchor }, focus: { index: test.focusIndex ?? test.index, offset: test.focus } }, test.id + ': undo operation');
        await key('y', 2); await sleep(50);
        assertEditor(await observe(test.selector), destination, test.id + ': redo operation');
      }
      await key('y', 2); await sleep(50);
      assertEditor(await observe(test.selector), probeDestination, test.id + ': redo insertion');
      await evaluate(`(() => {
        const shell = document.querySelector('.app-shell'), read = document.querySelector('button[data-mode="read"]'), write = document.querySelector('button[data-mode="write"]');
        if (!shell || !read || !write) throw new Error('Missing mode controls');
        read.click(); if (shell.getAttribute('data-mode') !== 'read') throw new Error('Read mode was not entered');
        write.click(); if (shell.getAttribute('data-mode') !== 'write') throw new Error('Write mode was not restored');
      })()`);
      result.roundTrip = await observe(test.selector);
      assert.equal(result.roundTrip.markdown, test.probe, test.id + ': mode round trip');
      result.passed = true; console.log('PASS structure ' + test.id);
    } catch (error) { result.error = error.stack; console.log('FAIL structure ' + test.id + ': ' + error.message); }
    results.push(result);
  }
  assert.ok(!logs.some(log => log.type === 'exception' || (log.type === 'console' && log.level === 'error')), JSON.stringify(logs));
});
fs.mkdirSync(path.join(root, 'artifacts/editor-structure'), {recursive:true});
fs.writeFileSync(path.join(root, 'artifacts/editor-structure/replay.json'), JSON.stringify({utc:new Date().toISOString(), beforeinput, results}, null, 2));
assert.ok(results.length && results.every(result => result.passed), `${results.filter(result => !result.passed).length}/${results.length} structure cases failed`);
console.log(`PASS ${results.length} structural cases: text, selection, insertion and history`);
