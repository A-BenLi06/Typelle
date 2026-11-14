import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { withBrowser, sleep } from './lib/browser-session.mjs';
import { assertEditor } from './lib/editor-assertions.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const allCases = ['editor-code-cases.json', 'editor-code-language-cases.json'].flatMap(file => JSON.parse(fs.readFileSync(path.join(root, 'tests', file), 'utf8')).cases);
const requested = process.env.EDITOR_CODE_CASE?.split(',').map(id => id.trim()) || [];
assert.ok(allCases.length && requested.every(id => id && allCases.some(test => test.id === id)), 'Empty or unknown code cases');
const cases = allCases.filter(test => !requested.length || requested.includes(test.id));
const results = [];
const fallbackChecks = [];
const beforeinput = process.env.EDITOR_CODE_BEFOREINPUT !== '0';

await withBrowser(root, async ({ send, evaluate, logs, baseUrl }) => {
  await send('Page.navigate', { url: baseUrl + '/index.html?code-test=' + Date.now() });
  let ready = false;
  for (let i = 0; i < 100; i++) { if (await evaluate('!!window.__MarkdownStudioTest')) { ready = true; break; } await sleep(50); }
  assert.ok(ready, 'Editor did not initialize');
  if (!beforeinput) await evaluate(`document.addEventListener('beforeinput', event => event.stopImmediatePropagation(), true)`);
  // This independent DOM model deliberately does not use EditorCore's mapper.
  await evaluate(`window.codeTest = {
    text(node) {
      if (node.nodeType === 3) return node.data;
      if (node.matches && node.matches('.code-line-no,[data-editor-decoration],input,button')) return '';
      if (node.nodeName === 'BR') return node.hasAttribute('data-editor-linebox') ? '' : '\\n';
      return Array.from(node.childNodes).map(child => this.text(child)).join('');
    },
    point(pre, offset) {
      const lines = Array.from(pre.querySelectorAll('.code-line'));
      let line = pre;
      if (lines.length) {
        for (const candidate of lines) {
          line = candidate;
          const size = this.text(line).length;
          if (offset <= size) break;
          offset -= size + 1;
        }
      }
      const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
      let node;
      while (node = walker.nextNode()) {
        if (offset <= node.length) return [node, offset];
        offset -= node.length;
      }
      if (offset !== 0) throw new Error('Fixture offset exceeds code text: ' + offset);
      return [line, 0];
    },
    offset(pre, node, offset) {
      const lines = Array.from(pre.querySelectorAll('.code-line'));
      const line = lines.find(line => line === node || line.contains(node));
      const region = line || pre, range = document.createRange();
      range.selectNodeContents(region); range.setEnd(node, offset);
      let total = this.text(range.cloneContents()).length;
      if (line) for (let i = 0; i < lines.indexOf(line); i++) total += this.text(lines[i]).length + 1;
      return total;
    },
    observe(selector = 'pre', index = 0) {
      const root = document.getElementById('preview'), selection = getSelection();
      const pre = root.querySelector('pre');
      const region = root.querySelectorAll(selector)[index];
      const point = (node, offset) => region && region.contains(node) ? {index, offset:this.offset(region,node,offset)} : null;
      return { markdown:document.getElementById('markdownInput').value,
        anchor:point(selection.anchorNode,selection.anchorOffset), focus:point(selection.focusNode,selection.focusOffset),
        rows:pre ? pre.querySelectorAll('.code-line').length : 0,
        code:pre ? (pre.querySelector('.code-line') ? Array.from(pre.querySelectorAll('.code-line')).map(line => this.text(line)).join('\\n') : this.text(pre)) : null,
        html:root.innerHTML, version:window.__MarkdownStudioTest.editorSnapshot().version };
    }
  }`);
  const observe = (selector = 'pre', index = 0) => evaluate('codeTest.observe(' + JSON.stringify(selector) + ',' + index + ')');
  async function key(key, modifiers = 0) {
    const code = { Enter:13, Tab:9, Backspace:8, Delete:46, ArrowUp:38, ArrowDown:40 }[key] || key.toUpperCase().charCodeAt(0);
    await send('Input.dispatchKeyEvent', {type:'keyDown', key, windowsVirtualKeyCode:code, modifiers, text:key === 'Enter' ? '\r' : key.length === 1 && !(modifiers & 3) ? key : ''});
    await send('Input.dispatchKeyEvent', {type:'keyUp', key, windowsVirtualKeyCode:code, modifiers});
  }
  for (const test of cases) {
    const result = {id:test.id,passed:false};
    try {
      await evaluate(`(() => {
        const source = document.getElementById('markdownInput'); source.value = ${JSON.stringify(test.markdown)};
        source.dispatchEvent(new Event('input',{bubbles:true}));
        document.querySelector('button[data-mode="write"]')?.click();
        const indent = document.getElementById('settingsCodeIndent');
        if (!indent) throw new Error('Missing code indentation preference');
        indent.value = ${test.indentSize || 4}; indent.dispatchEvent(new Event('change',{bubbles:true}));
        const pairs = document.getElementById('settingsAutoPairBrackets');
        if (!pairs) throw new Error('Missing bracket pairing preference');
        pairs.checked = ${test.autoPair !== false}; pairs.dispatchEvent(new Event('change',{bubbles:true}));
      })()`);
      await sleep(450);
      await evaluate(`(() => {
        const root = document.getElementById('preview'), pre = root.querySelector('pre');
        if (!pre) throw new Error('Missing initial code block');
        root.focus();
        const a = codeTest.point(pre,${test.anchor}), f = codeTest.point(pre,${test.focus});
        getSelection().setBaseAndExtent(a[0],a[1],f[0],f[1]);
        window.codeTestUnchangedRow = pre.querySelector('.code-row:last-child');
      })()`);
      result.before = await observe();
      assert.equal(result.before.markdown,test.markdown,'Setup must preserve exact source');
      if (test.initialCode !== undefined) assert.equal(result.before.code,test.initialCode,'Parsed code text');
      if (test.action) {
        await evaluate(`(() => {
          document.querySelector('#preview pre').dispatchEvent(new MouseEvent('click',{bubbles:true}));
          if (document.getElementById('visualCodeToolbar').classList.contains('hidden')) throw new Error('Code toolbar is not reachable');
          ${test.action === 'language' ? `const field = document.getElementById('visualCodeLang'); field.focus(); field.value = ${JSON.stringify(test.language)};` : ''}
        })()`);
        if (test.action === 'language') await key('Enter');
        else if (test.action === 'copy') {
          result.copied = await evaluate(`(() => {
            const descriptor = Object.getOwnPropertyDescriptor(navigator,'clipboard'), command = document.execCommand;
            let copied;
            Object.defineProperty(navigator,'clipboard',{configurable:true,value:undefined});
            document.execCommand = function (name) {
              if (name === 'copy') { copied = document.activeElement.value; return true; }
              return command.apply(document,arguments);
            };
            try { document.querySelector('#visualCodeToolbar [data-code-action="copy"]').click(); }
            finally { document.execCommand = command; if (descriptor) Object.defineProperty(navigator,'clipboard',descriptor); else delete navigator.clipboard; }
            return copied;
          })()`);
          assert.equal(result.copied,test.copied,'Clipboard fallback must contain literal code without line numbers');
        } else await evaluate(`document.querySelector('#visualCodeToolbar [data-code-action="paragraph"]').click()`);
      } else if (test.composition !== undefined) {
        await evaluate(`(() => {
          const root = document.getElementById('preview');
          window.codeTestCompositionHtml = root.querySelector('pre').innerHTML;
          root.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true,data:''}));
        })()`);
        await send('Input.insertText',{text:test.composition});
        assert.equal((await observe()).markdown,test.markdown,'A pending composition cannot commit or normalize code');
        if (test.cancel) await evaluate(`(() => {
          const pre = document.querySelector('#preview pre'); pre.innerHTML = codeTestCompositionHtml;
          const a = codeTest.point(pre,${test.anchor}), f = codeTest.point(pre,${test.focus});
          getSelection().setBaseAndExtent(a[0],a[1],f[0],f[1]);
        })()`);
        await evaluate(`document.getElementById('preview').dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:${JSON.stringify(test.cancel ? '' : test.composition)}}))`);
      } else if (test.paste !== undefined) {
        await evaluate(`(() => {
          const clipboard = new DataTransfer(); clipboard.setData('text/plain',${JSON.stringify(test.paste)});
          ${test.html ? `clipboard.setData('text/html',${JSON.stringify(test.html)});` : ''}
          const event = new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:clipboard});
          document.getElementById('preview').dispatchEvent(event);
          if (!event.defaultPrevented) throw new Error('Code paste must handle the clipboard event');
        })()`);
      } else await key(test.key,(test.shift ? 8 : 0) | (test.ctrl ? 2 : 0));
      await sleep(400);
      const selector = test.targetSelector || 'pre', index = test.targetIndex || 0;
      const observeTarget = () => observe(selector,index);
      result.after = await observeTarget();
      const anchor = test.targetAnchor ?? test.target, focus = test.targetFocus ?? test.target;
      const destination = {markdown:test.after,anchor:{index,offset:anchor},focus:{index,offset:focus}};
      assertEditor(result.after,destination,test.id);
      if (!test.noCode) assert.ok(result.after.rows > 0,'Editing must retain code-line structure');
      else assert.equal(result.after.rows,0,'Empty fence removal');
      if (test.shape) assert.ok(await evaluate(`!!document.querySelector(${JSON.stringify(test.shape)})`),'Expected highlighting');
      if (test.forbidden) assert.ok(!await evaluate(`!!document.querySelector(${JSON.stringify(test.forbidden)})`),'Pasted code must remain literal');
      if (test.retainLastRow) assert.ok(await evaluate(`codeTestUnchangedRow === document.querySelector('#preview pre .code-row:last-child')`),'Unchanged code rows must keep their DOM identity');
      if (test.unchanged) assert.equal(result.after.version,result.before.version,'No-op must not commit');
      await send('Input.insertText',{text:'X'}); await sleep(400);
      result.probe = await observeTarget();
      const probeOffset = Math.min(anchor,focus) + 1;
      const probe = {markdown:test.probe,anchor:{index,offset:probeOffset},focus:{index,offset:probeOffset}};
      assertEditor(result.probe,probe,test.id + ': next insertion');
      await key('z',2); await sleep(80);
      assertEditor(await observeTarget(),destination,test.id + ': undo insertion');
      if (test.after !== test.markdown) {
        await key('z',2); await sleep(80);
        assertEditor(await observe(),{markdown:test.markdown,anchor:{index:0,offset:test.anchor},focus:{index:0,offset:test.focus}},test.id + ': undo operation');
        await key('y',2); await sleep(80);
        assertEditor(await observeTarget(),destination,test.id + ': redo operation');
      }
      await key('y',2); await sleep(80);
      assertEditor(await observeTarget(),probe,test.id + ': redo insertion');
      // A mode round trip must not change even invisible code whitespace.
      await evaluate(`document.querySelector('button[data-mode="read"]')?.click(); document.querySelector('button[data-mode="write"]')?.click()`);
      await sleep(100);
      assert.equal((await observe()).markdown,test.probe,test.id + ': mode round trip');
      result.passed = true; console.log('PASS code ' + test.id);
    } catch (error) { result.error = error.stack; console.log('FAIL code ' + test.id + ': ' + error.message); }
    results.push(result);
  }
  if (!beforeinput) {
    const initial = '~~~rs\n\t\t\n~~~';
    async function prepareFallback() {
      await evaluate(`(() => {
        const input = document.getElementById('markdownInput');
        input.value = ${JSON.stringify(initial)}; input.dispatchEvent(new Event('input',{bubbles:true}));
        document.querySelector('button[data-mode="write"]').click();
      })()`);
      await sleep(450);
      await evaluate(`(() => {
        const root = document.getElementById('preview'), p = codeTest.point(root.querySelector('pre'),2);
        root.focus(); getSelection().setBaseAndExtent(p[0],p[1],p[0],p[1]);
      })()`);
      assertEditor(await observe(),{markdown:initial,anchor:{index:0,offset:2},focus:{index:0,offset:2}},'Fallback setup');
    }
    await prepareFallback();
    await send('Input.insertText',{text:'X'});
    await send('Input.insertText',{text:'Y'});
    await sleep(400);
    const typed = {markdown:'~~~rs\n\t\tXY\n~~~',anchor:{index:0,offset:4},focus:{index:0,offset:4}};
    const first = {markdown:'~~~rs\n\t\tX\n~~~',anchor:{index:0,offset:3},focus:{index:0,offset:3}};
    assertEditor(await observe(),typed,'Fast fallback text and caret');
    await key('z',2); await sleep(80);
    assertEditor(await observe(),first,'Undo the second text-event transaction');
    await key('z',2); await sleep(80);
    assertEditor(await observe(),{markdown:initial,anchor:{index:0,offset:2},focus:{index:0,offset:2}},'Undo the first text-event transaction');
    await key('y',2); await sleep(80);
    assertEditor(await observe(),first,'Redo the first text-event transaction');
    await key('y',2); await sleep(80);
    assertEditor(await observe(),typed,'Redo the second text-event transaction');
    fallbackChecks.push({id:'fast-tab-input',passed:true});
    console.log('PASS fallback code fast tab input, caret and history');
    await prepareFallback();
    await evaluate(`['textInput','textinput'].forEach(type =>
      document.addEventListener(type,event => event.stopImmediatePropagation(),true))`);
    await send('Input.insertText',{text:'X'});
    await evaluate("document.getElementById('docTitle').focus()");
    await sleep(400);
    const unfocused = await evaluate(`(() => ({active:document.activeElement.id,
      markdown:document.getElementById('markdownInput').value,
      code:document.querySelector('#preview pre .code-line').textContent,
      canonical:Array.from(document.querySelectorAll('#preview pre .code-row')).every(row =>
        Array.from(row.childNodes).every(node => node.nodeType === 1 && (node.classList.contains('code-line') || node.classList.contains('code-line-no'))))
    }))()`);
    assert.equal(unfocused.active,'docTitle','Fallback synchronization must retain title-field focus');
    assert.equal(unfocused.markdown,'~~~rs\n\t\tX\n~~~','Blur preserves exact code source');
    assert.equal(unfocused.code,'\t\tX','Blur reconciles the browser text into its code row');
    assert.ok(unfocused.canonical,'Blur removes obsolete row children');
    fallbackChecks.push({id:'tab-input-blur',passed:true,actual:unfocused});
    console.log('PASS fallback code synchronization preserves focus after blur');
  }
  assert.ok(!logs.some(log => log.type === 'exception' || log.type === 'console' && log.level === 'error'),JSON.stringify(logs));
});
fs.mkdirSync(path.join(root,'artifacts/editor-code'),{recursive:true});
fs.writeFileSync(path.join(root,'artifacts/editor-code/replay' + (beforeinput ? '' : '-fallback') + '.json'),JSON.stringify({utc:new Date().toISOString(),beforeinput,results,fallbackChecks},null,2));
assert.ok(results.length && results.every(result => result.passed),`${results.filter(result => !result.passed).length}/${results.length} code cases failed`);
console.log(`PASS ${results.length} code cases: exact source, selection, insertion, history and mode round trip`);
