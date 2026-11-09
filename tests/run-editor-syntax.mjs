import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { withBrowser, sleep } from './lib/browser-session.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cases = JSON.parse(fs.readFileSync(path.join(root, 'tests/editor-syntax-cases.json'), 'utf8')).cases;
assert.ok(cases.length > 0, 'No syntax cases');
const evidence = [], failures = [];
const rounds = Number(process.env.EDITOR_SYNTAX_ROUNDS || 1);
assert.ok(Number.isInteger(rounds) && rounds > 0, 'Invalid syntax replay rounds');
const requested = (process.env.EDITOR_SYNTAX_CASE || '').split(',').filter(Boolean);
assert.ok(requested.every(id => cases.some(test => test.id === id)), 'Unknown syntax case');
const delay = Number(process.env.EDITOR_SYNTAX_KEY_DELAY_MS || 0);
assert.ok(Number.isFinite(delay) && delay >= 0, 'Invalid syntax input delay');
await withBrowser(root, async ({ send, evaluate, logs, baseUrl }) => {
  await send('Page.navigate', { url: baseUrl + '/index.html?syntax-replay=' + Date.now() });
  let ready = false;
  for (let i = 0; i < 100; i++) { if (await evaluate('!!window.__MarkdownStudioTest')) { ready = true; break; } await sleep(50); }
  assert.ok(ready, 'Editor did not initialize');
  if (process.env.EDITOR_SYNTAX_BEFOREINPUT === '0') await evaluate(`document.addEventListener('beforeinput', event => event.stopImmediatePropagation(), true)`);
  async function key(ch) {
    const special = { '\n': ['Enter', 13, '\r'], '\t': ['Tab', 9, ''] }[ch];
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: special ? special[0] : ch, code: special ? special[0] : '', windowsVirtualKeyCode: special ? special[1] : 0, text: special ? special[2] : ch });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: special ? special[0] : ch, code: special ? special[0] : '', windowsVirtualKeyCode: special ? special[1] : 0 });
  }
  async function historyKey(key) {
    await send('Input.dispatchKeyEvent', {type:'keyDown',key,code:'Key'+key.toUpperCase(),windowsVirtualKeyCode:key.toUpperCase().charCodeAt(0),modifiers:2});
    await send('Input.dispatchKeyEvent', {type:'keyUp',key,code:'Key'+key.toUpperCase(),windowsVirtualKeyCode:key.toUpperCase().charCodeAt(0),modifiers:2});
  }
  async function settle(expected) {
    const deadline = Date.now() + 2500;
    let markdown;
    do {
      markdown = await evaluate('document.getElementById("markdownInput").value');
      if (markdown === expected) return markdown;
      await sleep(25);
    } while (Date.now() < deadline);
    return markdown;
  }
  for (let round = 0; round < rounds; round++) for (const test of cases) {
    if (requested.length && !requested.includes(test.id)) continue;
    await evaluate(`(() => {
      const source = document.getElementById('markdownInput'); source.value = ''; source.dispatchEvent(new Event('input', {bubbles:true}));
      const mode = document.querySelector('button[data-mode="write"]'); if(mode) mode.click();
      const preview = document.getElementById('preview'); preview.focus();
      const p=preview.querySelector('p'); const r=document.createRange(); r.selectNodeContents(p); r.collapse(true); getSelection().removeAllRanges(); getSelection().addRange(r);
    })()`);
    for (const ch of test.text) { await key(ch); if (delay) await sleep(delay); }
    await settle(test.markdown);
    // Ordinary typing is intentionally grouped until the 320 ms history idle.
    // Establish the pre-probe checkpoint before testing one-character undo.
    await sleep(350);
    const beforeProbe = await evaluate(`({ markdown: document.getElementById('markdownInput').value, shape: !!document.getElementById('preview').querySelector(${JSON.stringify(test.selector)}), html: document.getElementById('preview').innerHTML })`);
    if (process.env.EDITOR_SYNTAX_BEFOREINPUT === '0') await key('X');
    else await send('Input.insertText', { text: 'X' });
    await settle(test.probeMarkdown);
    const afterProbe = await evaluate(`({ markdown: document.getElementById('markdownInput').value, anchor: getSelection().anchorNode && getSelection().anchorNode.nodeName, anchorOffset: getSelection().anchorOffset, focus: getSelection().focusNode && getSelection().focusNode.nodeName, focusOffset: getSelection().focusOffset })`);
    await historyKey('z'); const afterUndo = await settle(test.markdown);
    const restoredSelection = await evaluate('window.__MarkdownStudioTest.editorSnapshot().selection');
    await historyKey('y'); const afterRedo = await settle(test.probeMarkdown);
    await historyKey('z');
    if (process.env.EDITOR_SYNTAX_BEFOREINPUT === '0') await key('Y');
    else await send('Input.insertText', {text:'Y'});
    const afterBranch = await settle(test.probeMarkdown.replace('X','Y'));
    await historyKey('y'); const afterDiscardedRedo = await settle(afterBranch);
    evidence.push({ id: test.id, round, beforeProbe, afterProbe, afterUndo, afterRedo, afterBranch, afterDiscardedRedo, restoredSelection });
    try {
      assert.equal(beforeProbe.markdown, test.markdown, test.id + ' full Markdown');
      assert.ok(beforeProbe.shape, test.id + ' rendered structure');
      assert.equal(afterProbe.markdown, test.probeMarkdown, test.id + ' actual insertion');
      assert.equal(afterUndo, test.markdown, test.id + ' undo insertion');
      assert.equal(afterRedo, test.probeMarkdown, test.id + ' redo insertion');
      assert.equal(afterBranch, test.probeMarkdown.replace('X','Y'), test.id + ' typing after undo preserves boundary ownership');
      assert.equal(afterDiscardedRedo, afterBranch, test.id + ' branch discards obsolete redo');
      if (rounds === 1 || (round + 1) % 10 === 0) console.log('PASS syntax ' + test.id + ' round ' + (round + 1));
    } catch (error) { failures.push({id:test.id,message:error.message}); console.log('FAIL syntax ' + test.id + ': ' + error.message); }
  }
  assert.ok(evidence.length > 0, 'No syntax cases executed');
  if (logs.some(l => l.type === 'exception' || (l.type === 'console' && l.level === 'error'))) failures.push({id:'runtime',message:JSON.stringify(logs)});
});
fs.mkdirSync(path.join(root, 'artifacts/editor-syntax'), { recursive: true });
fs.writeFileSync(path.join(root, 'artifacts/editor-syntax/replay.json'), JSON.stringify({ utc:new Date().toISOString(), rounds, evidence, failures, nativeStatus:'pending' }, null, 2));
assert.equal(failures.length, 0, JSON.stringify(failures));
