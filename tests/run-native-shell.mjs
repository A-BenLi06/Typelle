import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { withBrowser, sleep } from './lib/browser-session.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Browser plugin not available. Exercise the product's host contract through
// the existing CDP harness; XAML input/appearance need a separate device check.
await withBrowser(root, async ({ send, evaluate, logs, baseUrl }) => {
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.hostCalls = [];
    window.MarkdownStudioNativeHost = { notify(raw) {
      var request = JSON.parse(raw); hostCalls.push(request);
      queueMicrotask(function () { MarkdownStudioUwp.receive({id:request.id,ok:true,payload:{ready:true}}); });
    }};
    localStorage.setItem('typora-markdown-studio:v1', JSON.stringify({
      markdown:'alpha beta gamma', title:'Native menu fixture', mode:'source', settingsVersion:2,
      settings:{uiLang:'en', shortcuts:{bold:'Ctrl+Alt+B'}}
    }));
  ` });
  await send('Page.navigate', { url: baseUrl + '/index.html' });
  for (let n = 0; n < 100 && !await evaluate('!!window.__MarkdownStudioTest'); n++) await sleep(50);
  const model = () => evaluate('JSON.parse(MarkdownStudioUwp.getShellState())');
  const command = id => evaluate(`MarkdownStudioUwp.executeMenuItem(${JSON.stringify(id)})`);
  const text = () => evaluate('markdownInput.value');
  const entry = (state, id) => state.menus.flatMap(menu => menu.items).find(item => item.id === id);
  assert.equal(await evaluate('getComputedStyle(document.querySelector(".menubar")).display'), 'flex');
  const initial = await model();
  assert.equal(initial.version, 1);
  assert.equal(initial.title, 'Native menu fixture');
  assert.equal(initial.menus.length, 7);
  assert.equal(entry(initial, 'command:undo').enabled, false);
  assert.equal(entry(initial, 'command:bold').shortcut, 'Ctrl+Alt+B');
  const webLabels = await evaluate('Array.from(document.querySelectorAll("#menuBar .menu-item-label"), item => item.textContent)');
  assert.deepEqual(initial.menus.flatMap(menu => menu.items.filter(item => !item.separator).map(item => item.label)), webLabels);
  assert.equal(await evaluate('MarkdownStudioUwp.setShellEnabled("true")'), 'true');
  assert.equal(await evaluate('getComputedStyle(document.querySelector(".menubar")).display'), 'none');
  assert.equal(await command('command:unregistered'), 'false');

  await evaluate('markdownInput.focus(); markdownInput.setSelectionRange(6,10,"backward"); MarkdownStudioUwp.prepareMenu(); markdownInput.blur(); markdownInput.setSelectionRange(0,0)');
  assert.equal(await command('command:bold'), 'true');
  assert.equal(await text(), 'alpha **beta** gamma', 'Native source formatting restores the selected text');
  assert.equal(entry(await model(), 'command:undo').enabled, true);
  await command('command:undo');
  assert.equal(await text(), 'alpha beta gamma');
  assert.equal(entry(await model(), 'command:redo').enabled, true);
  await command('command:redo');
  assert.equal(await text(), 'alpha **beta** gamma');
  await command('command:undo');

  await command('mode:write');
  await evaluate(`(() => {
    var preview = document.getElementById('preview'); preview.focus();
    var text = preview.querySelector('p').firstChild;
    getSelection().setBaseAndExtent(text,10,text,6);
    MarkdownStudioUwp.prepareMenu(); preview.blur(); getSelection().removeAllRanges();
  })()`);
  await command('command:bold');
  for (let n = 0; n < 100 && await text() !== 'alpha **beta** gamma'; n++) await sleep(20);
  assert.equal(await text(), 'alpha **beta** gamma', 'Native visual formatting restores a backward selection after WebView focus loss');
  await command('command:undo');
  assert.equal(await text(), 'alpha beta gamma');
  await command('mode:read');
  assert.equal(entry(await model(), 'command:bold').enabled, false);
  assert.equal(await command('command:bold'), 'false');
  assert.equal(await text(), 'alpha beta gamma');
  await command('mode:source');

  await command('theme:night');
  assert.equal((await model()).dark, true);
  assert.equal(entry(await model(), 'theme:night').checked, true);
  await command('command:focus');
  assert.equal(entry(await model(), 'command:focus').checked, true);
  await command('command:focus');
  await command('command:settings');
  assert.equal((await model()).enabled, false);
  assert.equal(await command('command:newDocument'), 'false', 'Native menus cannot bypass a managed modal');
  assert.equal(await evaluate('MarkdownStudioUwp.renameDocument("blocked")'), 'false');
  await evaluate('settingsUiLang.value = "zh-CN"; settingsUiLang.dispatchEvent(new Event("change", {bubbles:true}))');
  assert.equal((await model()).menus[0].label, '文件');
  assert.equal((await model()).titleLabel, '文档标题');
  assert.equal(entry(await model(), 'command:bold').label, '加粗');
  await evaluate('document.getElementById("settingsCloseBtn").click()');
  assert.equal((await model()).enabled, true);
  const title = 'Menu "quoted" 标题';
  await evaluate(`MarkdownStudioUwp.renameDocument(${JSON.stringify(title)})`);
  assert.equal((await model()).title, title);
  assert.equal(await evaluate('__MarkdownStudioTest.isDirty()'), true);

  await evaluate('markdownInput.focus()');
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'F10', windowsVirtualKeyCode: 121 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'F10', windowsVirtualKeyCode: 121 });
  assert.ok(await evaluate('hostCalls.some(call => call.action === "focusNativeMenu")'));
  await sleep(40);
  assert.ok(await evaluate('hostCalls.some(call => call.action === "updateNativeShell" && call.payload.title === docTitle.value)'));
  await evaluate('MarkdownStudioUwp.setShellEnabled("false")');
  assert.equal(await evaluate('getComputedStyle(document.querySelector(".menubar")).display'), 'flex');
  assert.equal(await command('command:bold'), 'false');
  assert.equal(logs.filter(log => log.type === 'exception' || log.level === 'error').length, 0, JSON.stringify(logs));
  console.log('PASS native shell contract: shared labels/shortcuts, activation/fallback, selection, history, read mode, themes, modal isolation, title, F10 and state push');
});
