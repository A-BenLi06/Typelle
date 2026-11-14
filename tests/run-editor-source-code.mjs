import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { withBrowser, sleep } from './lib/browser-session.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const allCases = [
  ...JSON.parse(fs.readFileSync(path.join(root, 'tests/editor-code-language-cases.json'), 'utf8')).cases,
  ...JSON.parse(fs.readFileSync(path.join(root, 'tests/editor-source-code-cases.json'), 'utf8')).cases
];
const requested = process.env.EDITOR_SOURCE_CODE_CASE?.split(',').map(id => id.trim()) || [];
assert.ok(allCases.length && requested.every(id => id && allCases.some(test => test.id === id)), 'Empty or unknown source code cases');
const cases = allCases.filter(test => !requested.length || requested.includes(test.id));
const beforeinput = process.env.EDITOR_CODE_BEFOREINPUT !== '0';
const results = [];
await withBrowser(root, async ({ send, evaluate, logs, baseUrl }) => {
  await send('Page.navigate', { url: baseUrl + '/index.html?source-code-test=' + Date.now() });
  let ready = false;
  for (let i = 0; i < 100; i++) {
    if (await evaluate('!!window.__MarkdownStudioTest')) { ready = true; break; }
    await sleep(50);
  }
  assert.ok(ready, 'Editor did not initialize');
  if (!beforeinput) await evaluate("document.addEventListener('beforeinput', event => event.stopImmediatePropagation(), true)");
  const invoke = (fn, args) => evaluate('(' + fn.toString() + ')(' + JSON.stringify(args) + ')');
  async function key(name, modifiers = 0) {
    const code = { Enter: 13, Tab: 9, Backspace: 8, Delete: 46 }[name] || name.toUpperCase().charCodeAt(0);
    await send('Input.dispatchKeyEvent', {
      type: 'keyDown', key: name, windowsVirtualKeyCode: code, modifiers,
      text: name === 'Enter' ? '\r' : name.length === 1 && !(modifiers & 3) ? name : ''
    });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: name, windowsVirtualKeyCode: code, modifiers });
  }
  for (const test of cases) {
    const result = { id: test.id, mode: 'source', passed: false };
    const bodyStart = test.bodyStart ?? test.markdown.indexOf('\n') + 1;
    const observe = () => invoke(function (start) {
      var input = document.getElementById('markdownInput'), backward = input.selectionDirection === 'backward';
      return {
        markdown: input.value, anchor: (backward ? input.selectionEnd : input.selectionStart) - start,
        focus: (backward ? input.selectionStart : input.selectionEnd) - start,
        active: document.activeElement.id, version: window.__MarkdownStudioTest.editorSnapshot().version
      };
    }, bodyStart);
    const check = (actual, markdown, anchor, focus, label) => {
      assert.equal(actual.markdown, markdown, label + ': exact complete source');
      assert.equal(actual.anchor, anchor, label + ': selection anchor');
      assert.equal(actual.focus, focus, label + ': selection focus');
    };
    try {
      await invoke(function (test) {
        var input = document.getElementById('markdownInput');
        input.value = test.markdown; input.dispatchEvent(new Event('input', { bubbles: true }));
        document.querySelector('button[data-mode="source"]').click();
        [
          ['settingsCodeIndent', test.indentSize || 4, 'value'],
          ['settingsAutoPairBrackets', test.autoPair !== false, 'checked'],
          ['settingsAlignIndent', test.autoIndent !== false, 'checked'],
          ['settingsCodeShiftIndent', test.shiftIndent !== false, 'checked']
        ].forEach(function (item) {
          var field = document.getElementById(item[0]);
          if (!field && item[0] === 'settingsAlignIndent') return;
          if (!field && item[0] === 'settingsCodeShiftIndent') return;
          if (!field) throw new Error('Missing preference: ' + item[0]);
          field[item[2]] = item[1]; field.dispatchEvent(new Event('change', { bubbles: true }));
        });
      }, test);
      await sleep(450);
      await invoke(function (selection) {
        var input = document.getElementById('markdownInput');
        input.focus(); input.setSelectionRange(selection.start, selection.end, selection.direction);
      }, { start: bodyStart + Math.min(test.anchor, test.focus), end: bodyStart + Math.max(test.anchor, test.focus), direction: test.anchor > test.focus ? 'backward' : 'forward' });
      result.before = await observe();
      check(result.before, test.markdown, test.anchor, test.focus, test.id + ': setup');
      assert.equal(result.before.active, 'markdownInput', 'Source editor must own input');
      await key(test.key, (test.shift ? 8 : 0) | (test.ctrl ? 2 : 0));
      await sleep(400);
      result.after = await observe();
      const anchor = test.targetAnchor ?? test.target, focus = test.targetFocus ?? test.target;
      check(result.after, test.after, anchor, focus, test.id);
      if (test.unchanged) assert.equal(result.after.version, result.before.version, 'A skipped closer must not commit');
      await send('Input.insertText', { text: 'X' }); await sleep(400);
      result.probe = await observe();
      const probe = Math.min(anchor, focus) + 1;
      check(result.probe, test.probe, probe, probe, test.id + ': next insertion');
      await key('z', 2); await sleep(80);
      check(await observe(), test.after, anchor, focus, test.id + ': undo insertion');
      if (test.after !== test.markdown) {
        await key('z', 2); await sleep(80);
        check(await observe(), test.markdown, test.anchor, test.focus, test.id + ': undo operation');
        await key('y', 2); await sleep(80);
        check(await observe(), test.after, anchor, focus, test.id + ': redo operation');
      }
      await key('y', 2); await sleep(80);
      check(await observe(), test.probe, probe, probe, test.id + ': redo insertion');
      await evaluate("document.querySelector('button[data-mode=\"read\"]').click(); document.querySelector('button[data-mode=\"write\"]').click(); document.querySelector('button[data-mode=\"source\"]').click()");
      await sleep(100);
      assert.equal((await observe()).markdown, test.probe, 'Mode round trip preserves source');
      result.passed = true; console.log('PASS source code ' + test.id);
    } catch (error) { result.error = error.stack; console.log('FAIL source code ' + test.id + ': ' + error.message); }
    results.push(result);
  }
  assert.ok(!logs.some(log => log.type === 'exception' || log.type === 'console' && log.level === 'error'), JSON.stringify(logs));
});
const out = path.join(root, 'artifacts/editor-code');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'source' + (beforeinput ? '' : '-fallback') + '.json'), JSON.stringify({ utc: new Date().toISOString(), beforeinput, results }, null, 2));
assert.ok(results.length && results.every(result => result.passed), String(results.filter(result => !result.passed).length) + '/' + results.length + ' source code cases failed');
console.log('PASS ' + results.length + ' source code cases: exact source, selection, insertion, history and mode round trip');
