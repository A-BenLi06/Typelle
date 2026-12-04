import path from 'node:path';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {withBrowser, sleep} from './lib/browser-session.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fixture = '# Large document\n\n' + Array.from({length:1000}, (_, index) =>
  'Paragraph ' + index + ': ' + 'unchanged words '.repeat(12)).join('\n\n') + '\n\n```javascript\nconst value = 1;\n```';
await withBrowser(root, async ({send, evaluate, logs, baseUrl}) => {
  await send('Page.navigate', {url:baseUrl + '/index.html?source-refresh=' + Date.now()});
  for (let attempt = 0; attempt < 100 && !await evaluate('!!window.__MarkdownStudioTest'); attempt++) await sleep(50);
  assert.ok(await evaluate('!!window.__MarkdownStudioTest'), 'Editor initialized');
  await evaluate(`(() => {
    const source = document.getElementById('markdownInput');
    const autosave = document.getElementById('settingsAutosave');
    autosave.checked = false; autosave.dispatchEvent(new Event('change', {bubbles:true}));
    const lineNumbers = document.getElementById('settingsSourceLineNumbers');
    lineNumbers.checked = true; lineNumbers.dispatchEvent(new Event('change', {bubbles:true}));
    source.value = ${JSON.stringify(fixture)}; source.dispatchEvent(new Event('input', {bubbles:true}));
    document.querySelector('button[data-mode="source"]').click();
    window.__MarkdownStudioTest.saveForSuspension();
    window.sourceWork = {parseCalls:0, replacements:0, gutterReplacements:0, keySamples:[]};
    const parse = DOMParser.prototype.parseFromString;
    DOMParser.prototype.parseFromString = function () { sourceWork.parseCalls++; return parse.apply(this, arguments); };
    const preview = document.getElementById('preview');
    const html = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
    Object.defineProperty(preview, 'innerHTML', {
      configurable:true, get() { return html.get.call(this); },
      set(value) { sourceWork.replacements++; return html.set.call(this, value); }
    });
    const gutter = document.getElementById('lineGutter');
    Object.defineProperty(gutter, 'innerHTML', {
      get() { return html.get.call(this); },
      set(value) { sourceWork.gutterReplacements++; html.set.call(this, value); }
    });
    window.firstLineBreak = gutter.firstElementChild;
    document.addEventListener('keydown', () => { sourceWork.beforeKeyParse = sourceWork.parseCalls; }, true);
    window.addEventListener('input', event => {
      if (event.target.id !== 'markdownInput') return;
      if (sourceWork.beforeKeyParse !== undefined) sourceWork.keySamples.push({
        parseCalls:sourceWork.parseCalls - sourceWork.beforeKeyParse,
        dirty:window.__MarkdownStudioTest.isDirty(),
        cursor:event.target.selectionStart
      });
    });
    window.sourceFixture = source.value;
    window.sourcePreviewBefore = preview.innerHTML;
  })()`);
  // Let the initial 1000-paragraph source-pane layout settle before timing the typing burst.
  await evaluate('new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)))');

  const burst = await evaluate(`(() => {
    const source = document.getElementById('markdownInput');
    let position = source.value.indexOf('\\n');
    const started = performance.now();
    for (const text of 'abcde') {
      source.value = source.value.slice(0, position) + text + source.value.slice(position);
      source.setSelectionRange(++position, position);
      source.dispatchEvent(new InputEvent('input', {bubbles:true, inputType:'insertText', data:text}));
    }
    return {markdown:source.value, parseCalls:sourceWork.parseCalls, replacements:sourceWork.replacements,
      unchangedPreview:document.getElementById('preview').innerHTML === sourcePreviewBefore,
      gutterReplacements:sourceWork.gutterReplacements,
      firstLineRetained:document.getElementById('lineGutter').firstElementChild === firstLineBreak,
      dirty:window.__MarkdownStudioTest.isDirty(), undo:!document.getElementById('undoBtn').disabled,
      elapsedMs:performance.now() - started};
  })()`);
  const edited = fixture.replace('Large document', 'Large documentabcde');
  assert.equal(burst.markdown, edited, 'The input transaction retains exact source');
  assert.equal(burst.parseCalls, 0, 'A plain source input burst does not synchronously parse the document');
  assert.equal(burst.replacements, 0, 'A plain source input burst does not synchronously replace the preview');
  assert.ok(burst.unchangedPreview && burst.dirty && burst.undo, 'Dirty state and undo update before derived rendering');
  assert.equal(burst.gutterReplacements, 0, 'Same-line typing keeps the existing line-number gutter');
  assert.ok(burst.firstLineRetained, 'Same-line typing retains the gutter nodes');
  await sleep(180);
  const refreshed = await evaluate(`({replacements:sourceWork.replacements, parseCalls:sourceWork.parseCalls,
    heading:document.querySelector('#preview h1').textContent, markdown:document.getElementById('markdownInput').value})`);
  assert.equal(refreshed.replacements, 1, 'A source typing burst shares one preview refresh');
  assert.ok(refreshed.parseCalls > 0, 'The deferred refresh actually parses the source');
  assert.equal(refreshed.heading, 'Large documentabcde', 'The latest source reaches the preview');
  assert.equal(refreshed.markdown, edited, 'Rendering does not mutate source');

  // The source handler must read up-to-date code offsets when a semantic key
  // follows ordinary text. These are real browser key events, not helper calls.
  const insertion = edited.indexOf('value');
  await evaluate(`(() => {
    const source = document.getElementById('markdownInput');
    source.focus(); source.setSelectionRange(${insertion}, ${insertion});
  })()`);
  await send('Input.dispatchKeyEvent', {type:'keyDown', key:'q', code:'KeyQ', windowsVirtualKeyCode:81, text:'q'});
  await send('Input.dispatchKeyEvent', {type:'keyUp', key:'q', code:'KeyQ', windowsVirtualKeyCode:81});
  const plainKey = await evaluate(`({markdown:document.getElementById('markdownInput').value,
    sample:sourceWork.keySamples[sourceWork.keySamples.length - 1]})`);
  const typed = edited.slice(0, insertion) + 'q' + edited.slice(insertion);
  assert.ok(plainKey.sample, 'A real ordinary code key emits the textarea input event');
  assert.equal(plainKey.markdown, typed, 'Ordinary code typing uses native textarea insertion');
  assert.equal(plainKey.sample.parseCalls, 0, 'A real ordinary code key does not synchronously parse');
  assert.equal(plainKey.sample.cursor, insertion + 1, 'Ordinary code insertion retains the caret');
  assert.equal(plainKey.sample.dirty, true, 'A real key updates dirty state immediately');
  await send('Input.dispatchKeyEvent', {type:'keyDown', key:'(', code:'Digit9', windowsVirtualKeyCode:57, text:'(', modifiers:8});
  await send('Input.dispatchKeyEvent', {type:'keyUp', key:'(', code:'Digit9', windowsVirtualKeyCode:57, modifiers:8});
  const paired = typed.slice(0, insertion + 1) + '(' + typed.slice(insertion + 1);
  // The next character is a word, so the established code policy inserts only
  // the opener. A stale code map would route through the Markdown auto-pairer.
  assert.equal(await evaluate('document.getElementById("markdownInput").value'), paired, 'A semantic code key reads current source offsets');
  await send('Input.dispatchKeyEvent', {type:'keyDown', key:'z', windowsVirtualKeyCode:90, modifiers:2});
  await send('Input.dispatchKeyEvent', {type:'keyUp', key:'z', windowsVirtualKeyCode:90, modifiers:2});
  assert.equal(await evaluate('document.getElementById("markdownInput").value'), typed, 'Immediate undo preserves the preceding ordinary input');
  await send('Input.dispatchKeyEvent', {type:'keyDown', key:'y', windowsVirtualKeyCode:89, modifiers:2});
  await send('Input.dispatchKeyEvent', {type:'keyUp', key:'y', windowsVirtualKeyCode:89, modifiers:2});
  assert.equal(await evaluate('document.getElementById("markdownInput").value'), paired, 'Immediate redo restores the semantic code edit');
  await evaluate(`document.querySelector('button[data-mode="read"]').click()`);
  assert.equal(await evaluate('document.querySelector("#preview pre").textContent.includes("q(value")'), true, 'A mode switch flushes the latest source before showing it');

  // Exports and persistence are synchronous read boundaries even when no
  // render task has run yet.
  const boundary = await evaluate(`(() => {
    document.querySelector('button[data-mode="source"]').click();
    const source = document.getElementById('markdownInput');
    source.value = '# Pending heading\\n\\nBoundary text';
    source.dispatchEvent(new InputEvent('input', {bubbles:true, inputType:'insertText', data:'t'}));
    const toc = window.__MarkdownStudioTest.buildMarkdownToc();
    source.value += ' latest';
    source.dispatchEvent(new InputEvent('input', {bubbles:true, inputType:'insertText', data:'t'}));
    const plain = window.__MarkdownStudioTest.buildPlainTextExport();
    source.value += ' saved';
    source.dispatchEvent(new InputEvent('input', {bubbles:true, inputType:'insertText', data:'d'}));
    window.__MarkdownStudioTest.saveForSuspension();
    return {toc, plain, preview:document.getElementById('preview').textContent,
      stored:JSON.parse(localStorage.getItem('typora-markdown-studio:v1')).markdown,
      replacements:sourceWork.replacements};
  })()`);
  assert.ok(boundary.toc.includes('[Pending heading](#pending-heading)'), 'TOC generation flushes pending heading data');
  assert.ok(boundary.plain.includes('Boundary text latest'), 'Plain text export flushes pending rendering');
  assert.ok(boundary.preview.includes('Boundary text latest saved'), 'Suspension flushes pending rendering');
  assert.equal(boundary.stored.replace(/\r\n/g, '\n'), '# Pending heading\n\nBoundary text latest saved', 'Suspension persists the complete current source');
  await sleep(160);
  assert.equal(await evaluate('sourceWork.replacements'), boundary.replacements, 'Flushed render tasks cannot run again later');

  const continuous = await evaluate(`(async () => {
    const source = document.getElementById('markdownInput');
    source.value = '# Continuous';
    const dispatch = () => source.dispatchEvent(new InputEvent('input', {bubbles:true, inputType:'insertText', data:'x'}));
    const before = sourceWork.replacements;
    dispatch();
    const timer = setInterval(() => { source.value += 'x'; dispatch(); }, 40);
    await new Promise(resolve => setTimeout(resolve, 480));
    const refreshedDuringTyping = sourceWork.replacements > before;
    clearInterval(timer);
    const expected = source.value.slice(2);
    await new Promise(resolve => setTimeout(resolve, 150));
    return {refreshedDuringTyping, latest:document.querySelector('#preview h1').textContent === expected};
  })()`);
  assert.ok(continuous.refreshedDuringTyping, 'Continuous typing has a bounded wait for derived rendering');
  assert.ok(continuous.latest, 'The final typing burst renders its latest source');

  const gutter = await evaluate(`(() => {
    const source = document.getElementById('markdownInput');
    const gutter = document.getElementById('lineGutter');
    const dispatchInput = () => source.dispatchEvent(new Event('input', {bubbles:true}));
    source.value = 'First line';
    dispatchInput();
    const before = sourceWork.gutterReplacements;
    source.value += '\\nSecond line';
    dispatchInput();
    const added = gutter.querySelectorAll('br').length;
    source.value = source.value.split('\\n')[0];
    dispatchInput();
    const removed = gutter.querySelectorAll('br').length;
    return {added, removed, replacements:sourceWork.gutterReplacements-before};
  })()`);
  assert.deepEqual(gutter, {added:2, removed:1, replacements:2}, 'Line insertion and deletion refresh gutter numbering immediately');

  assert.ok(!logs.some(log => log.type === 'exception' || log.type === 'console' && log.level === 'error'), JSON.stringify(logs));
  console.log(JSON.stringify({characters:fixture.length, burstInputMs:burst.elapsedMs, deferredReplacements:refreshed.replacements}));
  console.log('PASS full source input: bounded coalescing, immediate source/dirty/history, real code keys and read/export/suspension boundaries');
});
