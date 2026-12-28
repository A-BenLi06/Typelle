import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { withBrowser, sleep } from './lib/browser-session.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const informationFixture = {
  markdown: '---\nproject: Atlas\n---\n\n# Review\n\nPrivate draft text with a [reference][docs].\n\n[docs]: https://example.com/docs\n',
  title: 'Private draft title',
  mode: 'source',
  settingsVersion: 2,
  settings: { uiLang: 'en' },
  recentDocuments: [
    { fileName: 'Prior review.md', token: 'private-review-token', openedAt: Date.UTC(2026, 10, 3, 12) },
    { fileName: 'Expired review.md', token: 'private-expired-token', openedAt: Date.UTC(2026, 10, 2, 12) },
  ],
};

async function waitForBrowser(evaluate, expression, message) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await evaluate(expression)) return;
    await sleep(30);
  }
  assert.fail(message);
}

async function pressKey(send, key, windowsVirtualKeyCode, modifiers = 0, code) {
  for (const type of ['keyDown', 'keyUp']) {
    await send('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode, modifiers });
  }
}

// Browser plugin not available. Exercise the product's host contract through
// the existing CDP harness; XAML input/appearance need a separate device check.
await withBrowser(root, async ({ send, evaluate, logs, baseUrl }) => {
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.hostCalls = [];
    window.hostThemes = [];
    window.hostDialogs = [];
    window.hostContextMenus = [];
    window.hostPreferences = [];
    window.hostShortcuts = [];
    window.hostProductInfo = [];
    window.preferenceCompanions = [];
    window.__rejectNativePreferences = false;
    window.__nativeShortcutsResult = { shown: true };
    window.__nativeProductInfoResult = { shown: true };
    window.__hostClipboard = '';
    window.__nextNativeDialogResult = null;
    window.__deferNativeDialog = false;
    window.__pendingNativeDialogResolve = null;
    window.__nativeSaveResult = { canceled: false, complete: true, fileName: 'saved.md', token: 'tok-native' };
    window.__nativeExportResult = { complete: true };
    window.__nativeExportError = '';
    window.__recentFileOffers = {};
    window.__recentReadResults = {};
    window.__contextMenuResult = { shown: true };
    window.__deferContextMenu = false;
    window.__replyToContextMenu = null;
    window.MarkdownStudioNativeHost = { notify(raw) {
      var request = JSON.parse(raw); hostCalls.push(request);
      var respond = function (payload, ok, error) {
        MarkdownStudioUwp.receive({ id: request.id, ok: ok !== false, payload: payload, error: error });
      };
      if (request.action === 'showNativeCommandPalette') {
        queueMicrotask(function () { respond(window.__nativePaletteResult || { shown: true }); });
        return;
      }
      if (request.action === 'setTitleBarTheme') {
        hostThemes.push(request.payload);
        queueMicrotask(function () { respond({ ok: true }); });
        return;
      }
      if (request.action === 'copyText') {
        window.__hostClipboard = String((request.payload && request.payload.text) || '');
        queueMicrotask(function () { respond({ ok: true }); });
        return;
      }
      if (request.action === 'getClipboardText') {
        var clip = String(window.__hostClipboard || '');
        queueMicrotask(function () { respond({ ok: true, text: clip }); });
        return;
      }
      if (request.action === 'saveMarkdownAs' || request.action === 'saveMarkdown') {
        var saveRes = window.__nativeSaveResult || { canceled: true };
        queueMicrotask(function () { respond(saveRes); });
        return;
      }
      if (request.action === 'saveExport') {
        var exportResult = window.__nativeExportResult;
        var exportError = window.__nativeExportError;
        queueMicrotask(function () { respond(exportResult, !exportError, exportError); });
        return;
      }
      if (request.action === 'openRecentMarkdown' || request.action === 'readDocumentOpen') {
        var opening = request.action === 'openRecentMarkdown'
          ? window.__recentFileOffers[request.payload.token] : window.__recentReadResults[request.payload.requestId];
        if (opening) {
          queueMicrotask(function () { respond(opening.payload, !opening.error, opening.error); });
          return;
        }
      }
      if (request.action === 'showNativeDialog') {
        hostDialogs.push(request.payload);
        var next = window.__nextNativeDialogResult;
        window.__nextNativeDialogResult = null;
        if (window.__deferNativeDialog) {
          window.__pendingNativeDialogResolve = function (override) {
            window.__pendingNativeDialogResolve = null;
            var res = override !== undefined ? override : (typeof next === 'function' ? next(request.payload) : (next || { canceled: true }));
            respond(res);
          };
          return;
        }
        var dialogRes = typeof next === 'function' ? next(request.payload) : (next || { canceled: true });
        queueMicrotask(function () { respond(dialogRes); });
        return;
      }
      if (request.action === 'showNativeContextMenu') {
        hostContextMenus.push(request.payload);
        if (window.__deferContextMenu) {
          window.__deferContextMenu = false;
          window.__replyToContextMenu = respond;
          return;
        }
        var ctxRes = window.__contextMenuResult || { shown: true };
        queueMicrotask(function () { respond(ctxRes); });
        return;
      }
      if (request.action === 'showNativePreferences') {
        hostPreferences.push(request.payload);
        var shown = !window.__rejectNativePreferences;
        queueMicrotask(function () { respond(shown ? { shown: true } : { message: 'Preferences unavailable' }, shown); });
        return;
      }
      if (request.action === 'showNativeShortcuts') {
        hostShortcuts.push(request.payload);
        var shortcuts = window.__nativeShortcutsResult;
        queueMicrotask(function () { respond(shortcuts); });
        return;
      }
      if (request.action === 'showNativeProductInfo') {
        hostProductInfo.push(request.payload);
        var productInfo = window.__nativeProductInfoResult;
        queueMicrotask(function () { respond(productInfo); });
        return;
      }
      if (request.action === 'setNativePreferencesCompanion') {
        preferenceCompanions.push(request.payload.visible);
        queueMicrotask(function () { respond({ ok: true }); });
        return;
      }
      queueMicrotask(function () { respond({ ready: true }); });
    }};
    if (location.search === '?native-information') {
      localStorage.setItem('typora-markdown-studio:v1', ${JSON.stringify(JSON.stringify(informationFixture))});
    } else if (!localStorage.getItem('typora-markdown-studio:v1')) localStorage.setItem('typora-markdown-studio:v1', JSON.stringify({
      markdown:'alpha beta gamma', title:'Native menu fixture', mode:'source', settingsVersion:2,
      settings:{uiLang:'en', debugMode:true, shortcuts:{bold:'Ctrl+Alt+B'}}
    }));
  ` });
  await send('Page.navigate', { url: baseUrl + '/index.html' });
  for (let n = 0; n < 100 && !await evaluate('!!window.__MarkdownStudioTest'); n++) await sleep(50);
  assert.equal(await evaluate('MarkdownStudioUwp.bridgeReadyCheck()'), true);
  assert.equal(await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key:'T', ctrlKey:true, altKey:true, shiftKey:true, cancelable:true }))`), true, 'A Release host leaves the debug shortcut unhandled');
  assert.equal(await evaluate(`hostCalls.some(call => call.action === 'debugRunFileSelfTest')`), false, 'A persisted debug setting cannot invoke an unsupported self-test');
  const model = () => evaluate('JSON.parse(MarkdownStudioUwp.getShellState())');
  const command = id => evaluate(`MarkdownStudioUwp.executeMenuItem(${JSON.stringify(id)})`);
  const text = () => evaluate('markdownInput.value');
  const entry = (state, id) => state.menus.flatMap(menu => menu.items).find(item => item.id === id);
  const resize = async width => {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
    await waitForBrowser(evaluate, 'document.querySelector(".app-shell").style.width === ' + JSON.stringify(width + 'px'),
      'The shell did not resize to ' + width + 'px');
  };
  const sidebars = () => evaluate(`['data-outline', 'data-inspector'].map(name => document.querySelector('.app-shell').getAttribute(name))`);
  assert.equal(await evaluate('getComputedStyle(document.querySelector(".menubar")).display'), 'flex');
  const initial = await model();
  assert.equal(initial.version, 1);
  assert.equal(initial.title, 'Native menu fixture');
  assert.equal(initial.menus.length, 7);
  assert.equal(entry(initial, 'command:undo').enabled, false);
  assert.equal(entry(initial, 'command:bold').shortcut, 'Ctrl+Alt+B');
  const webLabels = await evaluate('Array.from(document.querySelectorAll("#menuBar .menu-item-label"), item => item.textContent)');
  assert.deepEqual(initial.menus.flatMap(menu => menu.items.filter(item => !item.separator).map(item => item.label)), webLabels);
  assert.equal(await evaluate('MarkdownStudioUwp.setShellEnabled("true", "false", "true")'), 'true');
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
  assert.equal(await evaluate('hostPreferences.length'), 0, 'The native shell must advertise Preferences support independently');
  assert.equal((await model()).enabled, false);
  assert.equal(await command('command:newDocument'), 'false', 'Native menus cannot bypass a managed modal');
  assert.equal(await evaluate('MarkdownStudioUwp.renameDocument("blocked")'), 'false');
  await evaluate(`prefsSearch.value = 'debug mode'; prefsSearch.dispatchEvent(new Event('input', { bubbles:true }));`);
  assert.equal(await evaluate('prefsSearchEmpty.classList.contains("hidden")'), false, 'Release web Preferences do not find unavailable diagnostics');
  await evaluate('settingsUiLang.value = "zh-CN"; settingsUiLang.dispatchEvent(new Event("change", {bubbles:true}))');
  assert.equal((await model()).menus[0].label, '文件');
  assert.equal((await model()).titleLabel, '文档标题');
  assert.equal(entry(await model(), 'command:bold').label, '加粗');
  assert.equal((await model()).status.modeLabel, '视图模式');
  assert.match((await model()).status.saveState, /草稿/);
  await evaluate('document.getElementById("settingsCloseBtn").click()');
  assert.equal((await model()).enabled, true);
  const dismissWebModal = target => evaluate(`MarkdownStudioUwp.dismissWebModal(${JSON.stringify(target)})`);
  assert.equal((await model()).webModalBackTarget, '', 'The plain editor leaves Back to the OS');
  assert.equal(await dismissWebModal(''), '');
  await command('command:about');
  const aboutBackTarget = (await model()).webModalBackTarget;
  assert.ok(aboutBackTarget);
  await evaluate('aboutLicensesBtn.focus(); aboutLicensesBtn.click()');
  const licensesBackTarget = (await model()).webModalBackTarget;
  assert.ok(licensesBackTarget);
  assert.notEqual(licensesBackTarget, aboutBackTarget);
  assert.equal(await dismissWebModal(aboutBackTarget), licensesBackTarget, 'A stale Back request cannot close a nested web modal');
  assert.equal(await dismissWebModal(licensesBackTarget), aboutBackTarget);
  assert.equal(await evaluate('document.activeElement.id'), 'aboutLicensesBtn', 'Back restores focus inside the parent web modal');
  assert.equal(await dismissWebModal(aboutBackTarget), '');
  await command('command:about');
  const reopenedAboutTarget = (await model()).webModalBackTarget;
  assert.notEqual(reopenedAboutTarget, aboutBackTarget);
  assert.equal(await dismissWebModal(aboutBackTarget), reopenedAboutTarget, 'A prior modal instance cannot close the reopened modal');
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', windowsVirtualKeyCode: 27 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', windowsVirtualKeyCode: 27 });
  assert.equal((await model()).webModalBackTarget, '', 'Escape still closes the web modal');

  const title = 'Menu "quoted" 标题';
  await evaluate(`MarkdownStudioUwp.renameDocument(${JSON.stringify(title)})`);
  assert.equal((await model()).title, title);
  assert.equal(await evaluate('__MarkdownStudioTest.isDirty()'), true);
  assert.equal((await model()).status.saveState, '文件有未保存的修改');

  await evaluate('markdownInput.focus()');
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'F10', windowsVirtualKeyCode: 121 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'F10', windowsVirtualKeyCode: 121 });
  assert.ok(await evaluate('hostCalls.some(call => call.action === "focusNativeMenu")'));
  await sleep(40);
  assert.ok(await evaluate('hostCalls.some(call => call.action === "updateNativeShell" && call.payload.title === docTitle.value)'));

  await evaluate('window.__nativeSaveResult = { complete: false }');
  assert.equal(await command('command:saveDocument'), 'true');
  for (let n = 0; n < 50 && (await model()).status.saveState !== '文件保存未完成'; n++) await sleep(10);
  assert.equal((await model()).status.saveState, '文件保存未完成');
  assert.match((await model()).status.saveTooltip, /^文件保存未完成/);
  await evaluate('window.__nativeSaveResult = { canceled: false, complete: true, fileName: "saved.md", token: "tok-native" }');
  assert.equal(await command('command:copyMarkdown'), 'true');
  for (let n = 0; n < 50 && (await model()).status.saveState !== '已复制 Markdown'; n++) await sleep(10);
  assert.equal((await model()).status.saveState, '已复制 Markdown');

  // 1. Unified theme palette, Sun/Moon icon, Obsidian Night (#1e1e1e), and setTitleBarTheme cache key fix
  await evaluate('settingsUiLang.value = "en"; settingsUiLang.dispatchEvent(new Event("change", {bubbles:true}))');
  await evaluate('window.hostThemes = []');
  await command('uiStyle:typora');
  await command('theme:github');
  await sleep(30);
  let stateSnap = await model();
  assert.equal(stateSnap.dark, false);
  assert.equal(stateSnap.palette.bg, '#ffffff');
  assert.equal(stateSnap.actions.find(a => a.id === 'command:toggleTheme').icon, '\uE708');
  assert.equal(entry(stateSnap, 'command:toggleTheme').checked, false);

  await command('theme:newsprint');
  await sleep(30);
  stateSnap = await model();
  assert.equal(stateSnap.palette.bg, '#f3f2ee');

  await command('theme:pixyll');
  await sleep(30);
  stateSnap = await model();
  assert.equal(stateSnap.palette.bg, '#ffffff');

  assert.equal(await evaluate(`markdownInput.focus(); MarkdownStudioUwp.prepareMenu(); markdownInput.blur(); MarkdownStudioUwp.executeMenuItem('command:toggleTheme', 'false')`), 'true');
  assert.equal(await evaluate('document.activeElement === document.body'), true, 'Mobile theme switching leaves the editor input unfocused');
  await sleep(30);
  stateSnap = await model();
  assert.equal(stateSnap.dark, true);
  assert.equal(stateSnap.palette.bg, '#363b40');
  assert.equal(stateSnap.actions.find(a => a.id === 'command:toggleTheme').icon, '\uE706');
  assert.equal(entry(stateSnap, 'command:toggleTheme').checked, true);

  const themesBeforeObsidian = await evaluate('hostThemes.length');
  await command('uiStyle:obsidian');
  await sleep(40);
  stateSnap = await model();
  assert.equal(stateSnap.palette.bg, '#1e1e1e');
  assert.ok(await evaluate(`hostThemes.length > ${themesBeforeObsidian}`), 'Switching typora:night -> obsidian:night must emit setTitleBarTheme');
  await command('uiStyle:typora');
  await sleep(40);
  stateSnap = await model();
  assert.equal(stateSnap.palette.bg, '#363b40');
  await command('theme:github');
  await sleep(30);

  // 2. Native status bar contract, visibility, dirty state, and MutationObserver push
  assert.equal(await evaluate('getComputedStyle(document.querySelector(".statusbar")).display'), 'none');
  stateSnap = await model();
  assert.equal(stateSnap.dirty, true);
  assert.ok(stateSnap.dirtyLabel && stateSnap.dirtyLabel.length > 0);
  assert.equal(stateSnap.status.visible, true);
  assert.equal(stateSnap.status.showWordCount, true);
  assert.equal(stateSnap.status.mode, 'source');
  assert.equal(stateSnap.status.modes.length, 3);
  assert.deepEqual(stateSnap.status.actions.map(a => a.id), ['panel:outline', 'command:find', 'command:settings']);
  assert.equal(stateSnap.status.wordCount, '3 words');
  assert.equal(stateSnap.status.charCount, '16 chars');
  assert.ok(stateSnap.status.cursorState.startsWith('Ln '));
  assert.ok(stateSnap.status.saveState.length > 0);

  await command('command:focus');
  assert.equal((await model()).status.visible, false);
  await command('command:focus');
  assert.equal((await model()).status.visible, true);

  await command('command:settings');
  assert.equal((await model()).status.actions.every(a => a.enabled === false), true);
  assert.equal((await model()).status.cursorEnabled, false);
  await evaluate('settingsAlwaysWordCount.checked = false; settingsAlwaysWordCount.dispatchEvent(new Event("change", {bubbles:true}))');
  assert.equal((await model()).status.showWordCount, false);
  await evaluate('settingsAlwaysWordCount.checked = true; settingsAlwaysWordCount.dispatchEvent(new Event("change", {bubbles:true}))');
  await evaluate('document.getElementById("settingsCloseBtn").click()');
  assert.equal((await model()).status.actions.every(a => a.enabled === true), true);

  await resize(1280);
  assert.deepEqual(await sidebars(), ['off', 'off']);
  assert.equal(await evaluate(`MarkdownStudioUwp.prepareMenu(); document.activeElement.blur(); MarkdownStudioUwp.executeMenuItem('panel:outline', 'false')`), 'true');
  assert.deepEqual(await sidebars(), ['on', 'off']);
  assert.equal(await evaluate('document.activeElement === document.body'), true, 'Mobile panel command leaves editor input unfocused');
  stateSnap = await model();
  assert.equal(stateSnap.status.actions.find(a => a.id === 'panel:outline').checked, true);
  assert.equal(entry(stateSnap, 'panel:outline').checked, true);
  assert.equal(entry(stateSnap, 'panel:inspector').checked, false);
  await command('command:find');
  for (let n = 0; n < 40 && await evaluate('document.activeElement.id') !== 'searchInput'; n++) await sleep(20);
  assert.equal(await evaluate('document.activeElement.id'), 'searchInput');
  assert.deepEqual(await sidebars(), ['on', 'on']);
  assert.equal(entry(await model(), 'panel:inspector').checked, true);
  assert.equal((await model()).webModalBackTarget, '', 'Wide docked panels leave Back to the OS');
  await command('command:focus');
  assert.deepEqual(await sidebars(), ['off', 'off']);
  await command('command:focus');
  assert.deepEqual(await sidebars(), ['on', 'on']);
  await command('panel:outline');
  assert.deepEqual(await sidebars(), ['off', 'on']);
  await command('panel:inspector');
  assert.deepEqual(await sidebars(), ['off', 'off']);
  assert.equal(await command('command:recentFiles'), 'true');
  assert.deepEqual(await sidebars(), ['off', 'on']);
  await command('panel:inspector');

  await command('panel:outline');
  await command('panel:inspector');
  await resize(980);
  assert.deepEqual(await sidebars(), ['off', 'on']);
  assert.equal((await model()).webModalBackTarget, '', 'A single docked panel leaves Back to the OS');

  await resize(400);
  const inspectorBackTarget = (await model()).webModalBackTarget;
  assert.ok(inspectorBackTarget, 'A narrow Inspector drawer advertises a Back target');
  await waitForBrowser(evaluate,
    'hostCalls.some(call => call.action === "updateNativeShell" && call.payload.webModalBackTarget === ' + JSON.stringify(inspectorBackTarget) + ')',
    'The responsive drawer did not publish its target for the native Back cache');

  await command('panel:outline');
  assert.deepEqual(await sidebars(), ['on', 'off']);
  const outlineBackTarget = (await model()).webModalBackTarget;
  assert.ok(outlineBackTarget, 'A narrow Outline drawer advertises a Back target');
  assert.notEqual(outlineBackTarget, inspectorBackTarget);
  assert.equal(await dismissWebModal(inspectorBackTarget), outlineBackTarget, 'A stale Inspector target cannot dismiss its replacement');
  assert.deepEqual(await sidebars(), ['on', 'off']);

  await command('command:about');
  const drawerModalBackTarget = (await model()).webModalBackTarget;
  assert.notEqual(drawerModalBackTarget, outlineBackTarget);
  assert.equal(await dismissWebModal(outlineBackTarget), drawerModalBackTarget, 'A managed modal has Back priority over an open drawer');
  assert.equal(await dismissWebModal(drawerModalBackTarget), outlineBackTarget);
  assert.deepEqual(await sidebars(), ['on', 'off']);

  const reopenedInspectorBackTarget = await dismissWebModal(outlineBackTarget);
  assert.deepEqual(await sidebars(), ['off', 'on'], 'Back closes the active drawer and preserves the other panel setting');
  assert.ok(reopenedInspectorBackTarget);
  assert.notEqual(reopenedInspectorBackTarget, inspectorBackTarget);
  assert.equal(await dismissWebModal(inspectorBackTarget), reopenedInspectorBackTarget, 'A previously visible Inspector target cannot close a reopened drawer');
  assert.equal(await dismissWebModal(reopenedInspectorBackTarget), '');
  assert.deepEqual(await sidebars(), ['off', 'off']);
  await send('Emulation.clearDeviceMetricsOverride');

  await evaluate('hostCalls.length = 0; saveState.textContent = "Observer status check";');
  await sleep(50);
  assert.ok(await evaluate('hostCalls.some(c => c.action === "updateNativeShell" && c.payload.status && c.payload.status.saveState === "Observer status check")'));

  // 3. Native ContentDialog (3-button Discard/Save/Cancel, 2-button confirm, prompt + selection restore, pending lock, fallback)
  await evaluate('markdownInput.value = "unsaved edits"; markdownInput.dispatchEvent(new Event("input", {bubbles:true})); markdownInput.focus(); markdownInput.setSelectionRange(0, 7, "backward");');
  await evaluate('hostDialogs.length = 0; window.__deferNativeDialog = true;');
  await command('command:newDocument');
  await sleep(30);
  assert.equal(await evaluate('hostDialogs.length'), 1);
  assert.equal(await evaluate('hostDialogs[0].buttons.length'), 3);
  assert.equal((await model()).webModalBackTarget, '', 'Native ContentDialog is not a WebView Back target');
  assert.equal((await model()).enabled, false);
  assert.equal(await command('command:bold'), 'false');
  assert.equal(await evaluate('MarkdownStudioUwp.renameDocument("blocked-during-dialog")'), 'false');
  await evaluate('window.__pendingNativeDialogResolve({ canceled: true })');
  await sleep(30);
  assert.equal(await text(), 'unsaved edits');
  assert.equal((await model()).enabled, true);

  await evaluate('window.__deferNativeDialog = false; window.__nextNativeDialogResult = { canceled: false, buttonIndex: 1 };');
  await command('command:newDocument');
  await sleep(40);
  assert.equal(await text(), '');
  assert.equal((await model()).dirty, false);

  await evaluate('markdownInput.value = "save before new"; markdownInput.dispatchEvent(new Event("input", {bubbles:true}));');
  await evaluate('hostCalls.length = 0; window.__nextNativeDialogResult = { canceled: false, buttonIndex: 0 };');
  await command('command:newDocument');
  await sleep(50);
  assert.ok(await evaluate('hostCalls.some(c => c.action === "saveMarkdownAs")'));
  assert.equal(await text(), '');
  assert.equal((await model()).dirty, false);

  await evaluate('hostDialogs.length = 0; hostCalls.length = 0; window.__nextNativeDialogResult = { canceled: true };');
  await command('command:exportWord');
  await sleep(30);
  assert.equal(await evaluate('hostDialogs.length'), 1);
  assert.equal(await evaluate('hostDialogs[0].buttons.length'), 2);
  assert.equal(await evaluate('hostCalls.some(c => c.action === "saveExport")'), false);

  await evaluate('markdownInput.value = "first line\\nsecond line"; markdownInput.dispatchEvent(new Event("input", {bubbles:true})); markdownInput.focus(); markdownInput.setSelectionRange(0, 5);');
  await evaluate('window.__nextNativeDialogResult = { canceled: false, buttonIndex: 0, inputValue: "2" };');
  await command('command:goToLine');
  await sleep(40);
  assert.equal(await evaluate('document.activeElement.id'), 'markdownInput');
  assert.ok((await model()).status.cursorState.startsWith('Ln 2,'));

  await evaluate('window.__nextNativeDialogResult = { fallback: true };');
  await command('command:exportWord');
  await sleep(30);
  assert.equal(await evaluate('!document.getElementById("dialogModal").classList.contains("hidden")'), true);
  assert.ok((await evaluate('document.getElementById("dialogTitle").textContent')).length > 0);
  const dialogBackTarget = (await model()).webModalBackTarget;
  assert.ok(dialogBackTarget, 'The web fallback dialog reports a Back target');
  assert.equal(await dismissWebModal(dialogBackTarget), '');
  assert.equal(await evaluate('document.getElementById("dialogModal").classList.contains("hidden")'), true);

  // 4. Native MenuFlyout context menus (Source clipboard/formatting, Write submenus/code, Read mode, zh-CN, epoch/clear)
  await evaluate('markdownInput.value = "alpha beta gamma"; markdownInput.dispatchEvent(new Event("input", {bubbles:true})); markdownInput.focus(); markdownInput.setSelectionRange(10, 6, "backward"); markdownInput.setSelectionRange(6, 10, "backward");');
  await evaluate('hostContextMenus.length = 0; window.__hostClipboard = "";');
  await evaluate('markdownInput.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 120, clientY: 140 }));');
  await sleep(20);
  const srcMenu = await evaluate('hostContextMenus[hostContextMenus.length - 1]');
  const findCtxId = (items, label) => {
    for (const item of items) {
      if (item.label === label && item.id) return item.id;
      if (Array.isArray(item.items)) {
        const nested = findCtxId(item.items, label);
        if (nested) return nested;
      }
    }
    return null;
  };
  const executeCtx = (menu, label) => evaluate(`MarkdownStudioUwp.executeContextMenuItem(${JSON.stringify(menu.contextId)}, ${JSON.stringify(findCtxId(menu.items, label))})`);
  const dismissCtx = menu => evaluate(`MarkdownStudioUwp.clearContextMenu(${JSON.stringify(menu.contextId)})`);
  assert.ok(srcMenu && Array.isArray(srcMenu.items));
  assert.equal(srcMenu.items.find(i => i.label === 'Bold').shortcut, 'Ctrl+Alt+B');
  assert.equal(await executeCtx(srcMenu, 'Copy'), 'true');
  assert.equal(await evaluate('window.__hostClipboard'), 'beta');

  await evaluate('markdownInput.setSelectionRange(11, 16); markdownInput.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 120, clientY: 140 }));');
  await sleep(20);
  const cutMenu = await evaluate('hostContextMenus[hostContextMenus.length - 1]');
  assert.equal(await executeCtx(cutMenu, 'Cut'), 'true');
  assert.equal(await text(), 'alpha beta ');
  assert.equal(await evaluate('window.__hostClipboard'), 'gamma');

  await evaluate('markdownInput.setSelectionRange(11, 11); markdownInput.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 120, clientY: 140 }));');
  await sleep(20);
  const pasteMenu = await evaluate('hostContextMenus[hostContextMenus.length - 1]');
  assert.equal(await executeCtx(pasteMenu, 'Paste'), 'true');
  await sleep(30);
  assert.equal(await text(), 'alpha beta gamma');
  await command('command:undo');
  assert.equal(await text(), 'alpha beta ');
  await evaluate('markdownInput.value = "alpha beta gamma"; markdownInput.dispatchEvent(new Event("input", {bubbles:true})); markdownInput.setSelectionRange(6, 10, "backward"); markdownInput.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 120, clientY: 140 }));');
  await sleep(20);
  const boldSrcMenu = await evaluate('hostContextMenus[hostContextMenus.length - 1]');
  assert.equal(await executeCtx(boldSrcMenu, 'Bold'), 'true');
  assert.equal(await text(), 'alpha **beta** gamma');

  // A late close, click or rejection from the earlier flyout cannot consume the replacement's selection.
  await evaluate(`(() => {
    const open = (start, end) => {
      markdownInput.setSelectionRange(start, end);
      markdownInput.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 120, clientY: 140 }));
    };
    __deferContextMenu = true;
    open(0, 5);
    open(15, 20);
  })()`);
  const [oldContext, activeContext] = await evaluate('hostContextMenus.slice(-2)');
  assert.notEqual(oldContext.contextId, activeContext.contextId);
  assert.equal(await dismissCtx(oldContext), 'false', 'A stale close cannot clear the active menu');
  assert.equal(await executeCtx(oldContext, 'Copy'), 'false', 'A stale click cannot borrow the active menu item ID');
  await evaluate('__replyToContextMenu({ shown: false }, false)');
  assert.equal(await evaluate('!!document.querySelector(".context-menu:not(.hidden)")'), false, 'A stale rejection cannot open an old web fallback');
  await evaluate('markdownInput.setSelectionRange(0, 0)');
  assert.equal(await executeCtx(activeContext, 'Copy'), 'true');
  assert.equal(await evaluate('__hostClipboard'), 'gamma', 'The active menu restores only its own selection');

  // Write mode: native inline selection toolbar + suppressed Web code toolbar + backward selection formatting + Table submenu + Code block actions
  await evaluate('markdownInput.value = "alpha beta\\n\\n| A | B |\\n| --- | --- |\\n| 1 | 2 |\\n\\n```js\\nlet x = 1;\\n```"; markdownInput.dispatchEvent(new Event("input", {bubbles:true}));');
  await command('mode:write');
  await sleep(40);
  await evaluate(`(() => {
    hostCalls.length = 0;
    var preview = document.getElementById('preview');
    preview.focus();
    var p = preview.querySelector('p');
    var t = p.firstChild;
    getSelection().setBaseAndExtent(t, 6, t, 10);
    preview.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
  })()`);
  await sleep(30);
  assert.equal(await evaluate('document.getElementById("visualInlineToolbar").classList.contains("hidden")'), true, 'UWP mode must keep Web visualInlineToolbar hidden');
  const shownInline = await evaluate('hostCalls.filter(c => c.action === "updateNativeInlineToolbar").pop()?.payload');
  assert.equal(shownInline && shownInline.visible, true, 'Selection in Write mode emits updateNativeInlineToolbar');
  assert.deepEqual(shownInline.items.map(i => i.id), ['bold', 'italic', 'strike', 'code', 'mark', 'link']);
  await evaluate('getSelection().removeAllRanges()');
  assert.equal(await evaluate('MarkdownStudioUwp.executeInlineToolbarAction("italic")'), 'true');
  for (let n = 0; n < 60 && !(await text()).includes('alpha _beta_'); n++) await sleep(20);
  assert.ok((await text()).includes('alpha _beta_'));
  const hiddenInline = await evaluate('hostCalls.filter(c => c.action === "updateNativeInlineToolbar").pop()?.payload');
  assert.equal(hiddenInline && hiddenInline.visible, false, 'Executing inline action dismisses native inline toolbar');

  await evaluate('markdownInput.value = "alpha beta\\n\\n| A | B |\\n| --- | --- |\\n| 1 | 2 |\\n\\n```js\\nlet x = 1;\\n```"; markdownInput.dispatchEvent(new Event("input", {bubbles:true}));');
  await sleep(40);
  await evaluate(`(() => {
    hostCalls.length = 0;
    var preview = document.getElementById('preview');
    preview.focus();
    var p = preview.querySelector('p');
    var t = p.firstChild;
    getSelection().setBaseAndExtent(t, 10, t, 6);
    preview.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
    p.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 140, clientY: 150 }));
  })()`);
  await sleep(20);
  assert.equal(await evaluate('hostCalls.filter(c => c.action === "updateNativeInlineToolbar").pop()?.payload.visible'), false, 'Context menu hides native inline toolbar');
  const writeMenu = await evaluate('hostContextMenus[hostContextMenus.length - 1]');
  assert.ok(writeMenu.items.some(i => i.label === 'Turn into' && Array.isArray(i.items)));
  assert.equal(await executeCtx(writeMenu, 'Bold'), 'true');
  for (let n = 0; n < 60 && !(await text()).includes('alpha **beta**'); n++) await sleep(20);
  assert.ok((await text()).includes('alpha **beta**'));

  await evaluate(`(() => {
    var cell = document.querySelector('#preview td');
    getSelection().collapse(cell.firstChild, 0);
    cell.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 160, clientY: 180 }));
  })()`);
  await sleep(20);
  const tableMenu = await evaluate('hostContextMenus[hostContextMenus.length - 1]');
  assert.ok(tableMenu.items.some(i => i.label === 'Table' && Array.isArray(i.items) && i.items.some(c => c.label === 'Insert row below')));

  await evaluate(`(() => {
    var code = document.querySelector('#preview pre code');
    getSelection().collapse(code.firstChild, 0);
    code.click();
  })()`);
  await sleep(20);
  assert.equal(await evaluate('document.getElementById("visualCodeToolbar").classList.contains("hidden")'), true, 'UWP mode suppresses Web visualCodeToolbar');
  await evaluate(`(() => {
    var code = document.querySelector('#preview pre code');
    getSelection().collapse(code.firstChild, 0);
    code.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 160, clientY: 220 }));
  })()`);
  await sleep(20);
  const codeMenu = await evaluate('hostContextMenus[hostContextMenus.length - 1]');
  assert.ok(codeMenu.items.some(i => i.label === 'Code language\u2026'));
  assert.ok(codeMenu.items.some(i => i.label === 'Copy code'));

  // Read mode context menu
  await command('mode:read');
  await evaluate(`(() => {
    var preview = document.getElementById('preview');
    var t = preview.querySelector('p').firstChild;
    getSelection().setBaseAndExtent(t, 0, t, 5);
    preview.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 140, clientY: 150 }));
  })()`);
  await sleep(20);
  const readMenu = await evaluate('hostContextMenus[hostContextMenus.length - 1]');
  assert.ok(readMenu.items.some(i => i.label === 'Copy'));
  assert.ok(readMenu.items.some(i => i.label === 'Select all'));
  assert.equal(await dismissCtx(readMenu), 'true');
  assert.equal(await executeCtx(readMenu, 'Select all'), 'false');

  // zh-CN localized context menu, status bar counts, cursor, and empty panels
  await command('mode:source');
  await command('panel:outline');
  await command('command:settings');
  await evaluate('settingsUiLang.value = "zh-CN"; settingsUiLang.dispatchEvent(new Event("change", {bubbles:true})); document.getElementById("settingsCloseBtn").click();');
  await evaluate('markdownInput.focus(); markdownInput.setSelectionRange(0, 0); markdownInput.dispatchEvent(new Event("keyup", {bubbles:true}));');
  await sleep(30);
  stateSnap = await model();
  assert.ok(stateSnap.status.wordCount.includes('字'));
  assert.ok(stateSnap.status.charCount.includes('字符'));
  assert.ok(stateSnap.status.readTime.includes('分钟'));
  assert.ok(stateSnap.status.cursorState.includes('第') && stateSnap.status.cursorState.includes('列'));
  assert.equal(await evaluate('document.getElementById("outlinePanel").textContent.trim()'), '暂无标题');
  await evaluate('markdownInput.focus(); markdownInput.setSelectionRange(0, 5); markdownInput.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 120, clientY: 140 }));');
  await sleep(20);
  const zhCtx = await evaluate('hostContextMenus[hostContextMenus.length - 1]');
  assert.ok(zhCtx.items.some(i => i.label === '剪切') && zhCtx.items.some(i => i.label === '复制') && zhCtx.items.some(i => i.label === '粘贴') && zhCtx.items.some(i => i.label === '全选'));
  await dismissCtx(zhCtx);
  await command('panel:outline');

  await evaluate(`__contextMenuResult = { shown: false }; markdownInput.dispatchEvent(new MouseEvent('contextmenu', { bubbles:true, cancelable:true }))`);
  assert.equal(await evaluate('!!document.querySelector(".context-menu:not(.hidden)")'), true, 'A current native rejection opens the web fallback');
  await evaluate(`document.querySelector('.context-menu button:not(:disabled)').dispatchEvent(new KeyboardEvent('keydown', { key:'Escape', bubbles:true }))`);
  await evaluate('MarkdownStudioUwp.setShellEnabled("true")');
  const contextCalls = await evaluate('hostContextMenus.length');
  await evaluate(`markdownInput.dispatchEvent(new MouseEvent('contextmenu', { bubbles:true, cancelable:true }))`);
  assert.equal(await evaluate('hostContextMenus.length'), contextCalls, 'An older host without the session capability uses the web context menu');
  assert.equal(await evaluate('!!document.querySelector(".context-menu:not(.hidden)")'), true);
  await evaluate(`document.querySelector('.context-menu button:not(:disabled)').dispatchEvent(new KeyboardEvent('keydown', { key:'Escape', bubbles:true }))`);

  // Restore English and verify browser fallback (.statusbar restored + .context-menu at 150% zoom)
  await command('command:settings');
  await evaluate('settingsUiLang.value = "en"; settingsUiLang.dispatchEvent(new Event("change", {bubbles:true})); settingsZoom.value = "150"; settingsZoom.dispatchEvent(new Event("change", {bubbles:true})); document.getElementById("settingsCloseBtn").click();');
  await evaluate('MarkdownStudioUwp.setShellEnabled("false")');
  assert.equal(await evaluate('getComputedStyle(document.querySelector(".menubar")).display'), 'flex');
  assert.equal(await evaluate('getComputedStyle(document.querySelector(".statusbar")).display'), 'flex');
  await evaluate('markdownInput.focus(); markdownInput.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: window.innerWidth - 10, clientY: window.innerHeight - 10 }));');
  await sleep(20);
  const webCtxRect = await evaluate('document.querySelector(".context-menu:not(.hidden)").getBoundingClientRect().toJSON()');
  assert.ok(webCtxRect.width > 0 && webCtxRect.right <= await evaluate('window.innerWidth') + 2 && webCtxRect.bottom <= await evaluate('window.innerHeight') + 2, 'Scaled web context menu must stay within viewport');
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowDown', windowsVirtualKeyCode: 40 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowDown', windowsVirtualKeyCode: 40 });
  assert.ok(await evaluate('document.activeElement.classList.contains("menu-item")'));
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', windowsVirtualKeyCode: 27 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', windowsVirtualKeyCode: 27 });
  assert.equal(await evaluate('document.querySelector(".context-menu").classList.contains("hidden")'), true);

  assert.equal(await command('command:bold'), 'false');
  await verifyNativePreferences({ send, evaluate, model, command });
  await verifyFileShortcuts({ send, evaluate, model, command });
  await verifyNativeInformation({ send, evaluate, model, command, baseUrl });
  assert.equal(logs.filter(log => log.type === 'exception' || log.level === 'error').length, 0, JSON.stringify(logs));
  console.log('PASS native shell contract: shared labels/shortcuts, themes/palette, statusbar, Preferences, shortcut editor, inspector summary, product information, ContentDialog, MenuFlyout context menus, zh-CN, zoom fallback, F10 and state push');
});

async function verifyNativePreferences({ send, evaluate: cdpEvaluate, model, command }) {
  async function evaluate(expression) {
    try { return await cdpEvaluate(expression); }
    catch (error) { error.message += ` while evaluating ${expression}`; throw error; }
  }

  const waitFor = (expression, message) => waitForBrowser(evaluate, expression, message);

  const key = (name, code, modifiers) => pressKey(send, name, code, modifiers);

  const latest = () => evaluate('hostPreferences[hostPreferences.length - 1]');
  const control = (prefs, id) => prefs.categories.flatMap(category => category.rows.flatMap(row => row.controls || [])).find(item => item.id === id);
  const submit = (id, value = '') => evaluate(`MarkdownStudioUwp.changePreference(${JSON.stringify(id)}, ${JSON.stringify(value)})`);
  const change = async (id, value) => {
    const result = await submit(id, value);
    assert.notEqual(result, 'false', `Preferences rejected ${id}`);
    return JSON.parse(result);
  };
  const focus = () => evaluate('[document.activeElement.id, markdownInput.selectionStart, markdownInput.selectionEnd, markdownInput.selectionDirection]');
  const close = () => evaluate('MarkdownStudioUwp.closePreferences()');

  await send('Emulation.setDeviceMetricsOverride', { width: 400, height: 800, deviceScaleFactor: 1, mobile: false });
  await waitFor('document.documentElement.getAttribute("data-narrow") === "true"', 'The Preferences fixture did not enter drawer layout');
  assert.equal(await evaluate('MarkdownStudioUwp.setShellEnabled("true", "true")'), 'true');
  await evaluate('markdownInput.focus(); markdownInput.setSelectionRange(0, 5, "backward")');
  const selection = await focus();
  assert.deepEqual(selection, ['markdownInput', 0, 5, 'backward']);
  await key(',', 188, 2);
  await waitFor('hostPreferences.length === 1', 'Ctrl+, did not request native Preferences');
  const initial = await latest();
  assert.equal(initial.version, 1);
  assert.equal(initial.title, 'Preferences');
  assert.equal(initial.language, 'en');
  assert.equal(initial.toggleOnLabel, 'On');
  assert.equal(initial.toggleOffLabel, 'Off');
  const initialAccentControl = control(initial, 'settingsAccentMode');
  assert.equal(initialAccentControl.value, 'typelle');
  assert.deepEqual(initialAccentControl.options.map(opt => opt.value), ['typelle', 'system']);
  assert.equal(control(initial, 'settingsDebug'), undefined, 'Release Preferences omit unavailable diagnostics');
  assert.equal(await submit('settingsDebug', 'true'), 'false', 'Release Preferences reject unsupported diagnostics settings');
  assert.ok(initial.categories.some(category => category.id === initial.activeCategory));
  assert.ok(initial.categoryLabel && initial.closeLabel && initial.searchLabel && initial.searchPlaceholder && initial.noResults);
  assert.equal(await evaluate('settingsModal.classList.contains("hidden")'), true, 'Native Preferences leaves the HTML dialog hidden');
  assert.equal((await model()).enabled, false);
  assert.equal(await command('command:settings'), 'false', 'Native Preferences cannot open a duplicate instance');
  assert.equal(await command('command:newDocument'), 'false');
  assert.equal(await evaluate('hostPreferences.length'), 1);

  const webCategories = await evaluate(`Array.from(document.querySelectorAll('.prefs-nav-item'), nav => {
    const id = nav.getAttribute('data-prefs');
    const page = document.querySelector('.prefs-page[data-prefs-page="' + id + '"]');
    return {
      id, label: nav.textContent.trim(),
      controls: Array.from(page.querySelectorAll('button[id], input[id], select[id]'), el => el.id).filter(id => id !== 'settingsDebug'),
    };
  })`);
  assert.deepEqual(initial.categories.map(category => ({
    id: category.id, label: category.label,
    controls: category.rows.flatMap(row => (row.controls || []).map(item => item.id)),
  })), webCategories, 'Every Preferences category and control appears in the native surface');
  const zoomRow = initial.categories.flatMap(category => category.rows).find(row => row.controls?.some(item => item.id === 'settingsZoom'));
  assert.equal(zoomRow.kind, 'controls');
  assert.match(zoomRow.search, /zoom/i);
  assert.match(zoomRow.search, /缩放/);
  assert.ok(initial.categories.find(category => category.id === 'export').rows.some(row => row.kind === 'text' && row.label.includes('PDF')));
  const webZoomOptions = await evaluate('Array.from(settingsZoom.options, opt => ({ value: opt.value, label: opt.textContent.trim() }))');
  assert.deepEqual(control(initial, 'settingsZoom').options, webZoomOptions);
  assert.equal(control(initial, 'settingsDropFolder').enabled, false);
  assert.equal(control(initial, 'settingsFontSize').enabled, false);
  assert.equal(await submit('settingsFontSize', '20'), 'false');
  assert.equal(await submit('settingsDarkTheme', 'night'), 'false');
  assert.equal(await submit('settingsZoom', 'invalid-zoom'), 'false');
  assert.equal(await submit('settingsAlwaysWordCount', 'yes'), 'false');
  assert.equal(await submit('commandCloseBtn'), 'false');

  let prefs = await change('settingsFontCustom');
  const fontSize = control(prefs, 'settingsFontSize');
  assert.equal(fontSize.kind, 'range');
  assert.equal(fontSize.enabled, true);
  assert.equal(Number(fontSize.minimum), 14);
  assert.equal(Number(fontSize.maximum), 22);
  assert.equal(Number(fontSize.step), 1);
  assert.equal(await submit('settingsFontSize', 'bad input'), 'false');
  assert.equal(control(await change('settingsFontSize', '100'), 'settingsFontSize').value, '22');
  prefs = await change('settingsFontSize', '20');
  assert.equal(control(prefs, 'settingsFontSize').value, '20');
  assert.equal(await evaluate('getComputedStyle(preview).fontSize'), '20px');

  prefs = await change('settingsZoom', '125');
  assert.equal(control(prefs, 'settingsZoom').value, '125');
  assert.equal(await evaluate('getComputedStyle(document.body).zoom'), '1.25');
  prefs = await change('settingsReadingWpm', '450');
  assert.equal(control(prefs, 'settingsReadingWpm').value, '450');
  prefs = await change('settingsDefaultCodeLang', 'javascript');
  assert.equal(control(prefs, 'settingsDefaultCodeLang').value, 'javascript');
  prefs = await change('settingsAlwaysWordCount', 'false');
  assert.equal(control(prefs, 'settingsAlwaysWordCount').value, 'false');
  assert.equal((await model()).status.showWordCount, false);
  prefs = await change('settingsShowOutline', 'true');
  assert.equal(control(prefs, 'settingsShowOutline').value, 'true');
  assert.equal(control(prefs, 'settingsShowInspector').value, 'false');
  assert.equal(await evaluate('document.querySelector(".app-shell").getAttribute("data-outline")'), 'on');
  assert.equal((await model()).webModalBackTarget, '', 'Native Preferences blocks Back to the editor drawer');

  await change('settingsUiObsidian');
  prefs = await change('settingsThemeDark');
  assert.equal(prefs.dark, true);
  assert.equal(prefs.palette.bg, '#1e1e1e');
  assert.equal((await model()).palette.bg, prefs.palette.bg);
  await evaluate('window.hostThemes = []');
  prefs = await change('settingsAccentMode', 'system');
  assert.equal(prefs.palette.accentMode, 'system');
  assert.equal(await evaluate('hostThemes[hostThemes.length - 1].palette.accentMode'), 'system');
  assert.equal((await model()).palette.accentMode, 'system');
  prefs = await change('settingsAccentMode', 'typelle');
  assert.equal(prefs.palette.accentMode, 'typelle');
  assert.equal(await evaluate('hostThemes[hostThemes.length - 1].palette.accentMode'), 'typelle');
  assert.equal((await model()).palette.accentMode, 'typelle');
  prefs = await change('settingsUiLang', 'zh-CN');
  assert.equal(prefs.language, 'zh-CN');
  assert.equal(prefs.title, '偏好设置');
  assert.equal(prefs.toggleOnLabel, '开');
  assert.equal(prefs.toggleOffLabel, '关');
  assert.deepEqual(control(prefs, 'settingsAccentMode').options, [
    { value: 'typelle', label: '跟随 Typelle 主题（默认）' },
    { value: 'system', label: '跟随 Windows 系统' }
  ]);
  assert.equal(prefs.categories.find(category => category.id === 'file').label, '文件');
  assert.equal((await model()).menus[0].label, '文件');

  assert.equal(control(prefs, 'settingsReadingWpm').label, '阅读速度（词/分钟）');
  await evaluate(`
    Object.defineProperty(navigator, 'languages', { configurable: true, value: ['en-US'] });
    hostCalls.length = 0;
  `);
  prefs = await change('settingsUiLang', 'auto');
  assert.equal(prefs.language, 'en');
  assert.equal(control(prefs, 'settingsReadingWpm').label, 'Reading speed (words per minute)');
  await evaluate(`
    Object.defineProperty(navigator, 'languages', { configurable: true, value: ['zh-CN'] });
    window.dispatchEvent(new Event('languagechange'));
  `);
  assert.ok(await evaluate('hostCalls.some(r => r.action === "refreshNativePreferences")'));
  prefs = await evaluate('JSON.parse(MarkdownStudioUwp.getPreferencesState())');
  assert.equal(prefs.language, 'zh-CN');
  await change('settingsUiLang', 'zh-CN');
  await evaluate('delete navigator.languages');

  await change('customShortcutsBtn');
  await waitFor('preferenceCompanions[preferenceCompanions.length - 1] === true', 'Native Preferences did not yield to the keyboard shortcut editor');
  assert.equal(await evaluate('shortcutsModal.classList.contains("hidden")'), false);
  assert.equal(await evaluate('shortcutsModal.contains(document.activeElement)'), true);
  const shortcutBackTarget = (await model()).webModalBackTarget;
  assert.ok(shortcutBackTarget);
  const dismissShortcutsBack = () => evaluate(`MarkdownStudioUwp.dismissWebModal(${JSON.stringify(shortcutBackTarget)})`);
  await evaluate('shortcutsModal.querySelector(".shortcut-rebind").click()');
  assert.ok(await evaluate('!!shortcutsModal.querySelector(".shortcut-rebind.capturing")'));
  assert.equal(await dismissShortcutsBack(), shortcutBackTarget, 'Back first cancels shortcut capture');
  assert.equal(await evaluate('!!shortcutsModal.querySelector(".shortcut-rebind.capturing")'), false);
  assert.equal(await dismissShortcutsBack(), '', 'Dismissing the companion keeps the drawer target hidden during Preferences handoff');
  await waitFor('preferenceCompanions[preferenceCompanions.length - 1] === false', 'Native Preferences did not return after Back');
  assert.equal(await evaluate('shortcutsModal.classList.contains("hidden")'), true);
  assert.equal((await model()).enabled, false);

  const beforeConfirmation = await evaluate('localStorage.getItem("typora-markdown-studio:v1")');
  await evaluate('window.__deferNativeDialog = true');
  await change('draftResetBtn');
  await waitFor('typeof window.__pendingNativeDialogResolve === "function"', 'Reset local draft did not request native confirmation');
  assert.equal(await evaluate('hostDialogs[hostDialogs.length - 1].buttons.length'), 2);
  await evaluate('window.__pendingNativeDialogResolve({ canceled: true }); window.__deferNativeDialog = false');
  assert.equal(await evaluate('localStorage.getItem("typora-markdown-studio:v1")'), beforeConfirmation);
  assert.equal(await close(), 'true');
  assert.equal((await model()).enabled, true);
  assert.deepEqual(await focus(), selection, 'Closing native Preferences restores the backward source selection and editor focus');
  assert.ok((await model()).webModalBackTarget, 'Closing Preferences restores the underlying drawer Back target');
  await send('Emulation.clearDeviceMetricsOverride');
  assert.equal(await close(), 'false');
  assert.equal(await submit('settingsZoom', '100'), 'false');

  await evaluate('window.__rejectNativePreferences = true');
  assert.equal(await command('command:settings'), 'true');
  await waitFor('!settingsModal.classList.contains("hidden")', 'Rejected native Preferences did not open the HTML fallback');
  assert.equal(await evaluate('document.activeElement.id'), 'prefsSearch');
  assert.equal(await evaluate('hostPreferences.length'), 2);
  await key('Escape', 27);
  assert.equal((await model()).enabled, true);

  await evaluate('window.__rejectNativePreferences = false; markdownInput.focus()');
  await key('k', 75, 2);
  assert.equal(await evaluate('document.activeElement.id'), 'commandSearch');
  await evaluate('document.querySelector(\'#commandList [data-id="settings"]\').click()');
  await waitFor('hostPreferences.length === 3', 'The command palette did not request native Preferences');
  assert.equal(await evaluate('settingsModal.classList.contains("hidden")'), true);
  assert.equal(await evaluate(`document.activeElement.blur(); MarkdownStudioUwp.closePreferences('false')`), 'true');
  assert.equal(await evaluate('document.activeElement === document.body'), true, 'Mobile close leaves focus with the native shell until the user taps the editor');
  assert.equal((await model()).enabled, true);

  assert.equal(await command('command:saveDocument'), 'true');
  await waitFor('!__MarkdownStudioTest.isDirty()', 'The simulated save did not clear the fixture before reload');
  await evaluate('window.__beforePreferencesReload = true');
  await send('Page.reload');
  await waitFor('!window.__beforePreferencesReload && !!window.__MarkdownStudioTest', 'Workspace did not reload');
  assert.equal(await evaluate('MarkdownStudioUwp.setShellEnabled("true", "true")'), 'true');
  assert.equal(await command('command:settings'), 'true');
  await waitFor('hostPreferences.length === 1', 'Native Preferences did not reopen after reload');
  prefs = await latest();
  assert.equal(prefs.language, 'zh-CN');
  assert.equal(prefs.palette.bg, '#1e1e1e');
  assert.equal(control(prefs, 'settingsFontSize').value, '20');
  assert.equal(control(prefs, 'settingsZoom').value, '125');
  assert.equal(control(prefs, 'settingsReadingWpm').value, '450');
  assert.equal(control(prefs, 'settingsDefaultCodeLang').value, 'javascript');
  assert.equal(control(prefs, 'settingsAlwaysWordCount').value, 'false');
  assert.equal(control(prefs, 'settingsShowOutline').value, 'true');
  assert.equal(control(prefs, 'settingsShowInspector').value, 'false');
  assert.equal(await close(), 'true');

  assert.equal(await command('mode:source'), 'true');
  await evaluate('markdownInput.value = "alpha beta gamma\\n\\nX^2^"; markdownInput.dispatchEvent(new Event("input", { bubbles: true }))');
  assert.equal(await command('mode:write'), 'true');
  await evaluate(`(() => {
    preview.focus();
    const text = preview.querySelector('p').firstChild;
    getSelection().setBaseAndExtent(text, 10, text, 6);
  })()`);
  const visualFocus = () => evaluate('[document.activeElement.id, getSelection().toString(), getSelection().anchorOffset, getSelection().focusOffset]');
  const backwardVisualSelection = ['preview', 'beta', 10, 6];
  assert.deepEqual(await visualFocus(), backwardVisualSelection);
  await key(',', 188, 2);
  await waitFor('hostPreferences.length === 2', 'Write mode did not open native Preferences');
  await evaluate('preview.blur(); getSelection().removeAllRanges()');
  await change('settingsSyntaxSup', 'true');
  assert.equal(await evaluate('preview.querySelector("sup").textContent'), '2');
  assert.equal(await close(), 'true');
  assert.deepEqual(await visualFocus(), backwardVisualSelection, 'Preferences restores the backward Write selection after rendering the changed syntax');
}

async function verifyFileShortcuts({ send, evaluate, model, command }) {
  await evaluate('window.__nativeSaveResult = { complete: true, fileName: "shortcut.md", token: "shortcut-test" }');
  assert.equal(await command('command:saveDocument'), 'true');
  await waitForBrowser(evaluate, '!__MarkdownStudioTest.isDirty()', 'The shortcut fixture must be bound to a file');
  assert.equal(await evaluate('MarkdownStudioUwp.setShellEnabled("false")'), 'false');
  await evaluate('window.__nativeSaveResult = { canceled: true }');

  async function focusEditor(mode, id) {
    await evaluate(`document.querySelector('button[data-mode="${mode}"]').click(); document.getElementById('${id}').focus()`);
    assert.equal(await evaluate('document.activeElement.id'), id);
  }

  const saveActions = () => evaluate('hostCalls.filter(call => /^saveMarkdown/.test(call.action)).map(call => call.action)');
  async function expectShortcut(modifiers, expected, label) {
    const before = (await saveActions()).length;
    await pressKey(send, modifiers & 8 ? 'S' : 's', 83, modifiers);
    await evaluate('new Promise(resolve => requestAnimationFrame(resolve))');
    assert.deepEqual((await saveActions()).slice(before), expected, label);
  }

  const editorFocus = [['write', 'preview'], ['source', 'markdownInput']];
  for (const [mode, id] of [...editorFocus, ['source', 'docTitle']]) {
    await focusEditor(mode, id);
    await expectShortcut(2, ['saveMarkdown'], `${id} Ctrl+S saves the bound file once`);
    await expectShortcut(2 | 8, ['saveMarkdownAs'], `${id} Ctrl+Shift+S starts Save As once`);
    await expectShortcut(2 | 1, [], `${id} Ctrl+Alt+S is unassigned by default`);
  }

  await verifyNativeShortcuts({ send, evaluate, model, command, focusEditor, expectShortcut, editorFocus });

  await evaluate('__MarkdownStudioTest.openShortcuts()');
  await evaluate('shortcutsModal.querySelector("[data-shortcut-id=saveDocumentAs]").click()');
  await pressKey(send, 's', 83, 2);
  await evaluate('shortcutsModal.querySelector("[data-shortcut-id=saveDocument]").click()');
  await pressKey(send, 's', 83, 2 | 1);
  await pressKey(send, 'Escape', 27);
  for (const [mode, id] of editorFocus) {
    await focusEditor(mode, id);
    await expectShortcut(2, ['saveMarkdownAs'], `${id} remaps Ctrl+S to Save As`);
    await expectShortcut(2 | 1, ['saveMarkdown'], `${id} remaps Ctrl+Alt+S to Save`);
    await expectShortcut(2 | 8, [], `${id} no longer saves with Ctrl+Shift+S`);
  }
}

async function verifyNativeShortcuts({ send, evaluate, model, command, focusEditor, expectShortcut, editorFocus }) {
  const waitFor = (expression, message) => waitForBrowser(evaluate, expression, message);
  const enable = () => evaluate('MarkdownStudioUwp.setShellEnabled("true", "true", "true", "true")');
  const latest = () => evaluate('hostShortcuts[hostShortcuts.length - 1]');
  const read = () => evaluate('JSON.parse(MarkdownStudioUwp.getShortcutsState())');
  const close = (restoreFocus = 'true') => evaluate(`MarkdownStudioUwp.closeShortcuts(${JSON.stringify(restoreFocus)})`);
  const change = (id, value) => evaluate(`JSON.parse(MarkdownStudioUwp.changeShortcut(${JSON.stringify(id)}, ${JSON.stringify(value)}))`);
  const shortcut = (shortcuts, id) => shortcuts.groups.flatMap(group => group.commands).find(item => item.id === id).shortcut;
  const sourceFocus = () => evaluate('[document.activeElement.id, markdownInput.selectionStart, markdownInput.selectionEnd, markdownInput.selectionDirection]');
  const enablePrefs = () => evaluate('MarkdownStudioUwp.setShellEnabled("true", "true", "true")');

  assert.equal(await enablePrefs(), 'true');
  assert.equal(await command('command:shortcuts'), 'true');
  assert.equal(await evaluate('shortcutsModal.contains(document.activeElement)'), true, 'An older host keeps the browser shortcut editor');
  assert.equal(await evaluate('hostShortcuts.length'), 0);
  const browserGroups = await evaluate(`Array.from(shortcutsModal.querySelectorAll('.shortcut-group'), group => ({
    label: group.querySelector('.section-title').textContent,
    commands: Array.from(group.querySelectorAll('.shortcut-row'), row => ({
      id: row.querySelector('.shortcut-rebind').getAttribute('data-shortcut-id'),
      label: row.querySelector('.shortcut-label').textContent,
      shortcut: row.querySelector('.shortcut-rebind').textContent.replace(/^—$/, ''),
    })),
  }))`);
  const browserTitle = await evaluate('shortcutsModal.getAttribute("aria-label")');
  await pressKey(send, 'Escape', 27);

  assert.equal(await enable(), 'true');
  assert.equal(await command('mode:source'), 'true');
  await evaluate('markdownInput.focus(); markdownInput.setSelectionRange(6, 10, "backward")');
  const selection = ['markdownInput', 6, 10, 'backward'];
  assert.deepEqual(await sourceFocus(), selection);
  await pressKey(send, 'Unidentified', 191, 2 | 8);
  await waitFor('hostShortcuts.length === 1', 'The EdgeHTML Ctrl+Shift+/ virtual key did not request the native shortcut editor');
  const first = await latest();
  assert.deepEqual(await read(), first);
  assert.equal(first.version, 1);
  assert.equal(first.fromPreferences, false);
  assert.equal(first.title, browserTitle);
  assert.equal(first.language, 'zh-CN');
  assert.equal(first.palette.bg, (await model()).palette.bg);
  assert.equal(first.canReset, true);
  for (const label of ['closeLabel', 'searchLabel', 'noResults', 'resetLabel', 'rebindLabel', 'capturingLabel', 'cancelLabel', 'clearLabel', 'unassignedLabel']) {
    assert.ok(first[label], `Shortcut editor needs localized ${label}`);
  }
  assert.deepEqual(first.groups.map(group => ({
    label: group.label,
    commands: group.commands.map(({ id, label, shortcut }) => ({ id, label, shortcut })),
  })), browserGroups, 'The native editor projects the same localized commands and effective bindings');
  assert.equal(first.groups.flatMap(group => group.commands).find(item => item.id === 'saveDocument').defaultShortcut, 'Ctrl+S');
  assert.equal(await evaluate('shortcutsModal.classList.contains("hidden")'), true);
  assert.equal((await model()).enabled, false);
  assert.equal(await command('command:shortcuts'), 'false', 'The active native editor cannot open twice');
  assert.equal(await command('command:newDocument'), 'false');
  assert.equal(await change('unregistered-command', 'Ctrl+Alt+S'), false);
  assert.equal(await change('saveDocument', 'invalid accelerator'), false);
  assert.deepEqual(await read(), first, 'Rejected native changes leave the model untouched');

  const takeover = await change('saveDocumentAs', 'Ctrl+S');
  assert.equal(shortcut(takeover, 'saveDocumentAs'), 'Ctrl+S');
  assert.equal(shortcut(takeover, 'saveDocument'), '', 'Rebinding takes over the prior command’s default shortcut');
  assert.equal(shortcut(await change('saveDocument', 'Ctrl+Alt+S'), 'saveDocument'), 'Ctrl+Alt+S');
  assert.equal(shortcut(await change('saveDocumentAs', ''), 'saveDocumentAs'), '', 'Clear unassigns a shortcut without restoring its default');
  assert.equal(shortcut(await change('saveDocumentAs', 'Ctrl+S'), 'saveDocument'), 'Ctrl+Alt+S', 'Taking a default preserves a separate custom binding');
  await change('saveDocumentAs', '');
  assert.equal(shortcut(await change('bold', 'Ctrl+Shift+1'), 'bold'), 'Ctrl+Shift+1');
  assert.equal(shortcut(await change('settings', 'Ctrl+Space'), 'settings'), 'Ctrl+Space');
  assert.equal((await model()).menus.flatMap(menu => menu.items).find(item => item.id === 'command:saveDocument').shortcut, 'Ctrl+Alt+S');
  await evaluate('markdownInput.blur(); markdownInput.setSelectionRange(0, 0)');
  assert.equal(await close(), 'true');
  assert.deepEqual(await sourceFocus(), selection, 'Closing the native editor restores the backward Source selection');
  assert.equal(await close(), 'false');
  assert.equal(await read(), false);
  assert.equal(await change('saveDocument', 'Ctrl+S'), false);

  const originalText = await evaluate('markdownInput.value');
  const boldText = originalText.replace('beta', '**beta**');
  for (const [mode, id] of editorFocus) {
    await focusEditor(mode, id);
    await expectShortcut(2 | 1, ['saveMarkdown'], `${id} uses the new native shortcut`);
    await expectShortcut(2, [], `${id} leaves the previously taken-over shortcut unassigned`);
    await expectShortcut(2 | 8, [], `${id} keeps the cleared default unassigned`);

    await evaluate('document.activeElement.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }))');
    await expectShortcut(2 | 1, [], `${id} keeps shortcut commands out of an active composition`);
    await evaluate('document.activeElement.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true }))');
    await evaluate('new Promise(resolve => setTimeout(resolve, 0))');

    await evaluate(mode === 'source' ? 'markdownInput.setSelectionRange(6, 10)' : `(() => {
      const text = preview.querySelector('p').firstChild;
      getSelection().setBaseAndExtent(text, 6, text, 10);
    })()`);
    await pressKey(send, 'b', 66, 2);
    assert.equal(await evaluate('markdownInput.value'), originalText, `${id} suppresses the previous built-in Bold shortcut`);
    // EdgeHTML gives the virtual key without KeyboardEvent.code.
    await pressKey(send, '!', 49, 2 | 8, mode === 'source' ? undefined : 'Digit1');
    await waitFor(`markdownInput.value === ${JSON.stringify(boldText)}`, `${id} does not match the rebound shifted digit`);
    assert.equal(await command('command:undo'), 'true');
    assert.equal(await evaluate('markdownInput.value'), originalText);
  }

  const preferencesCount = await evaluate('hostPreferences.length');
  await pressKey(send, ',', 188, 2, 'Comma');
  assert.equal(await evaluate('hostPreferences.length'), preferencesCount, 'Rebinding suppresses the default Preferences shortcut');
  await pressKey(send, ' ', 32, 2, 'Space');
  await waitFor(`hostPreferences.length === ${preferencesCount + 1}`, 'Ctrl+Space did not open the rebound native Preferences');
  assert.equal(await evaluate('MarkdownStudioUwp.closePreferences()'), 'true');

  await evaluate('window.__beforeShortcutsReload = true');
  await send('Page.reload');
  await waitFor('!window.__beforeShortcutsReload && !!window.__MarkdownStudioTest', 'Shortcut settings did not reload');
  assert.equal(await enable(), 'true');
  assert.equal(await command('command:shortcuts'), 'true');
  await waitFor('hostShortcuts.length === 1', 'The native Help menu did not open the shortcut editor after reload');
  const persisted = await latest();
  const findShortcutCmd = (model, id) => model.groups.flatMap(g => g.commands).find(c => c.id === id);
  assert.ok(persisted.customizedLabel && persisted.customizedLabel.length > 0);
  assert.equal(findShortcutCmd(persisted, 'saveDocument').customized, true);
  assert.equal(findShortcutCmd(persisted, 'find').customized, false);
  assert.equal(shortcut(persisted, 'saveDocument'), 'Ctrl+Alt+S');
  assert.equal(shortcut(persisted, 'saveDocumentAs'), '');
  const defaults = await evaluate('JSON.parse(MarkdownStudioUwp.resetShortcuts())');
  assert.equal(defaults.canReset, false);
  assert.equal(findShortcutCmd(defaults, 'saveDocument').customized, false);
  assert.equal(shortcut(defaults, 'saveDocument'), 'Ctrl+S');
  assert.equal(shortcut(defaults, 'saveDocumentAs'), 'Ctrl+Shift+S');
  assert.equal(shortcut(defaults, 'bold'), 'Ctrl+B');
  assert.equal(shortcut(defaults, 'settings'), 'Ctrl+,');
  await evaluate('document.activeElement.blur()');
  assert.equal(await close('false'), 'true');
  assert.equal(await evaluate('document.activeElement === document.body'), true, 'Closing on a touch device can keep focus out of the web editor');

  // The draft restores shortcut settings on reload. Rebind the simulated file
  // to verify that the reset routes Save and Save As to different host actions.
  assert.equal(await command('command:saveDocument'), 'true');
  await waitFor('hostCalls.some(call => call.action === "bindMarkdownFile")', 'The restored fixture did not bind to the simulated file');
  await evaluate('window.__nativeSaveResult = { canceled: true }');
  await focusEditor('source', 'markdownInput');
  await expectShortcut(2, ['saveMarkdown'], 'Reset restores the default save shortcut');
  await expectShortcut(2 | 8, ['saveMarkdownAs'], 'Reset restores the default Save As shortcut');

  await evaluate('markdownInput.setSelectionRange(6, 10, "backward")');
  await pressKey(send, ',', 188, 2);
  await waitFor('hostPreferences.length === 1', 'The shortcut fixture did not open native Preferences');
  const customize = () => evaluate('MarkdownStudioUwp.changePreference("customShortcutsBtn", "")');
  assert.notEqual(await customize(), 'false');
  await waitFor('hostShortcuts.length === 2', 'Native Preferences did not request the native shortcut editor');
  assert.equal((await latest()).fromPreferences, true);
  assert.equal(await evaluate('shortcutsModal.classList.contains("hidden")'), true);
  assert.deepEqual(await evaluate('preferenceCompanions'), [], 'A native shortcut editor does not open a WebView companion');
  assert.equal(await close(), 'true');
  assert.equal((await model()).enabled, false, 'Closing shortcuts returns to the active Preferences session');
  assert.equal(await evaluate('settingsModal.classList.contains("hidden")'), true);

  await evaluate('window.__nativeShortcutsResult = { shown: false }');
  assert.notEqual(await customize(), 'false');
  await waitFor('hostShortcuts.length === 3 && !shortcutsModal.classList.contains("hidden")', 'A refused native shortcut editor did not open the browser fallback');
  assert.equal(await evaluate('shortcutsModal.contains(document.activeElement)'), true);
  assert.deepEqual(await evaluate('preferenceCompanions'), [true]);
  const target = (await model()).webModalBackTarget;
  assert.ok(target);
  await evaluate(`MarkdownStudioUwp.dismissWebModal(${JSON.stringify(target)})`);
  assert.equal(await evaluate('shortcutsModal.classList.contains("hidden")'), true);
  assert.deepEqual(await evaluate('preferenceCompanions'), [true, false]);
  assert.equal(await evaluate('MarkdownStudioUwp.closePreferences()'), 'true');
  assert.deepEqual(await sourceFocus(), selection, 'Closing Preferences restores the editor after either shortcut path');
  assert.equal(await evaluate('MarkdownStudioUwp.setShellEnabled("false")'), 'false');
}

async function verifyNativeInformation({ send, evaluate, model, command, baseUrl }) {
  const waitFor = (expression, message) => waitForBrowser(evaluate, expression, message);
  await send('Page.navigate', { url: baseUrl + '/index.html?native-information' });
  await waitFor(`location.search === '?native-information' && window.__MarkdownStudioTest && docTitle.value === ${JSON.stringify(informationFixture.title)}`,
    'The recent-files and product-information fixture did not load');
  await send('Emulation.setDeviceMetricsOverride', { width: 1360, height: 800, deviceScaleFactor: 1, mobile: false });
  await waitFor('document.documentElement.getAttribute("data-narrow") !== "true"', 'The inspector fixture did not enter docked layout');
  assert.equal(await evaluate('MarkdownStudioUwp.setShellEnabled("true", "true", "true", "true")'), 'true');
  assert.equal(await command('command:recentFiles'), 'true');
  assert.equal((await model()).inspectorSummary ?? null, null, 'An older host keeps the web inspector');
  const webRecent = await evaluate(`Array.from(document.querySelectorAll('#recentPanel .recent-row'), row => ({
    name: row.querySelector('.recent-name').textContent,
    date: row.querySelector('.recent-time').textContent,
    removeLabel: row.querySelector('.recent-remove').getAttribute('aria-label'),
  }))`);
  const webMetadata = await evaluate(`Array.from(document.querySelectorAll('#metaPanel .meta-row'), row => ({
    key: row.querySelector('.meta-key').textContent,
    value: row.querySelector('.meta-value').textContent,
  }))`);

  assert.equal(await command('command:about'), 'true');
  assert.equal(await evaluate('aboutModal.contains(document.activeElement)'), true, 'An older host keeps the web About dialog');
  const webAbout = await evaluate(`(() => {
    const fields = root => Array.from(root.querySelectorAll('dl > div'), row => ({
      label: row.querySelector('dt').textContent.trim(), value: row.querySelector('dd').textContent.trim(),
    }));
    return {
      title: aboutModal.getAttribute('aria-label'), product: aboutProductName.textContent,
      facts: fields(aboutModal.querySelector('.about-grid').parentElement).slice(0, 4),
      engine: {
        name: aboutModal.querySelector('#aboutEngineName').textContent.trim(),
        description: aboutModal.querySelector('.about-engine p').textContent.trim(),
      },
      diagnostics: fields(aboutDiagnostics),
      sections: Array.from(aboutModal.querySelectorAll('.about-section'), section => ({
        title: section.querySelector('h3').textContent.trim(),
        paragraphs: Array.from(section.querySelectorAll('p'), p => p.textContent.trim()),
      })),
    };
  })()`);
  await pressKey(send, 'Escape', 27);
  assert.equal(await evaluate('hostProductInfo.length'), 0);

  assert.equal(await evaluate('MarkdownStudioUwp.setShellEnabled("true", "true", "true", "true", "true", "true")'), 'true');
  await verifyNativeInspectorSummary({ send, evaluate, model, command, webRecent, webMetadata });
  await verifyNativeProductInfo({ send, evaluate, model, command, webAbout });
  await evaluate('MarkdownStudioUwp.setShellEnabled("true", "true", "true", "true", "true", "true", "true")');
  await evaluate('window.__nativePaletteResult = { shown: true, command: "find" }');
  assert.equal(await command('command:palette'), 'true');
  await waitForBrowser(evaluate, 'hostCalls.some(call => call.action === "focusNativeInspectorDetail")',
    'Selecting Find in the native palette must open the native inspector');
  const palette = await evaluate('hostCalls.find(call => call.action === "showNativeCommandPalette").payload');
  assert.ok(palette.hint && palette.countTemplate && palette.matchesTemplate);
  assert.ok(palette.items.length > 0 && palette.items.every(item => typeof item.icon === 'string' && item.icon.length > 0));
  assert.ok(palette.items.some(item => item.id === 'find' && item.label && item.search.includes('find')));
  assert.equal(await evaluate('commandPalette.classList.contains("hidden")'), true);
  assert.equal((await model()).inspectorDetail.visible, true);
  assert.equal(typeof (await model()).inspectorDetail.matchCount, 'number');
  assert.equal(typeof (await model()).inspectorDetail.hasError, 'boolean');
  assert.equal(await evaluate('MarkdownStudioUwp.executeNativeInspectorDetail("change", "Private", "", "000", "")'), 'true');
  assert.equal((await model()).inspectorDetail.query, 'Private');
  assert.equal(await evaluate('MarkdownStudioUwp.executeNativeInspectorDetail("close", "", "", "000", "")'), 'true');
  assert.equal((await model()).inspectorDetail, null);
  await evaluate('markdownInput.value = "# Top\\n\\nFirst\\n\\n## Sub\\n\\nInside Sub"; markdownInput.dispatchEvent(new Event("input", {bubbles:true})); markdownInput.focus(); markdownInput.setSelectionRange(markdownInput.value.length, markdownInput.value.length); document.dispatchEvent(new Event("selectionchange"));');
  await sleep(40);
  assert.equal(await command('panel:outline'), 'true');
  const trackedOutline = (await model()).outlineSidebar;
  assert.equal(trackedOutline.visible, true);
  const navigation = (await model()).status.navigation;
  assert.deepEqual(navigation.map(item => item.id), ['panel:outline', 'command:openDocument', 'command:recentFiles', 'command:find', 'command:settings']);
  assert.ok(navigation.every(item => item.icon && item.label && item.tooltip));
  assert.equal(navigation[0].checked, true);
  assert.equal(await evaluate('document.getElementById("outlineSidebar").offsetWidth'), 0, 'SplitView owns the entire navigation slot');
  assert.equal(await evaluate('document.querySelectorAll("#outlinePanel button, #blocksPanel button").length'), 0);
  assert.deepEqual(trackedOutline.items.map(item => item.label), ['Top', 'Sub']);
  await evaluate('MarkdownStudioUwp.setHostInteractionMode("mouse", "false", "false", "1280")');
  await send('Emulation.setDeviceMetricsOverride', { width: 780, height: 640, deviceScaleFactor: 1, mobile: false });
  await waitForBrowser(evaluate, 'window.innerWidth === 780', 'WebView viewport did not shrink');
  await evaluate('MarkdownStudioUwp.setHostInteractionMode("mouse", "false", "false", "1280")');
  assert.equal((await model()).outlineSidebar.narrow, false, 'Docking must not trigger overlay mode from the reduced editor width');
  assert.ok(trackedOutline.filterLabel && trackedOutline.filterEmpty);
  assert.equal(trackedOutline.activeLine, '4', 'Outline tracks the current heading containing the caret');
  assert.equal(await evaluate('MarkdownStudioUwp.selectNativeOutlineTab("blocks")'), 'true');
  assert.equal((await model()).outlineSidebar.tab, 'blocks');
  assert.equal(await evaluate('MarkdownStudioUwp.closeNativeOutline()'), 'true');
  assert.equal((await model()).outlineSidebar, null);

  await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 640, deviceScaleFactor: 1, mobile: false });
  await waitForBrowser(evaluate, 'window.innerWidth === 360', 'Viewport width did not update to 360px');
  const touchEnv = JSON.parse(await evaluate('MarkdownStudioUwp.setHostInteractionMode("touch", "false", "true")'));
  assert.deepEqual(touchEnv, {
    interaction: 'touch',
    touch: true,
    continuum: false,
    inputPane: true,
    compact: true,
    narrow: true,
  }, 'Phone touch host mode synchronizes viewport and interaction attributes immediately');
  assert.equal(await command('panel:outline'), 'true');
  const phoneOutline = (await model()).outlineSidebar;
  assert.equal(phoneOutline.narrow, true);
  assert.deepEqual((await model()).status.navigation.map(item => item.id), navigation.map(item => item.id),
    'The pane toggle and footer keep their positions on narrow windows');
  assert.ok(phoneOutline.closeLabel && phoneOutline.closeLabel.length > 0);
  await evaluate('document.activeElement && document.activeElement.blur && document.activeElement.blur()');
  assert.equal(await evaluate('MarkdownStudioUwp.navigateNativeOutline("4", "false")'), 'true');
  assert.equal(await evaluate('document.activeElement === document.body'), true, 'Phone outline navigation avoids forcing focus into the editor SIP');
  assert.equal(await evaluate('getComputedStyle(document.getElementById("editorToolbar")).flexWrap'), 'nowrap', 'Phone toolbar stays a single scrollable row');

  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await waitForBrowser(evaluate, 'window.innerWidth === 1280', 'Viewport width did not update to 1280px');
  const continuumEnv = JSON.parse(await evaluate('MarkdownStudioUwp.setHostInteractionMode("mouse", "true", "false")'));
  assert.deepEqual(continuumEnv, {
    interaction: 'mouse',
    touch: false,
    continuum: true,
    inputPane: false,
    compact: false,
    narrow: false,
  }, 'Continuum dock transition immediately switches back to desktop viewport mode');
  assert.equal((await model()).outlineSidebar.narrow, false, 'Continuum restores the docked desktop outline');
  assert.equal(await evaluate('MarkdownStudioUwp.closeNativeOutline()'), 'true');
  await evaluate('MarkdownStudioUwp.setHostInteractionMode("mouse", "false", "false")');

  // Verify full-canvas right-click coverage, link actions, glyph icons, and native sidebar context labels
  assert.equal((await model()).inspectorSummary === null, true);
  assert.equal(await command('command:recentFiles'), 'true');
  const summaryCtx = (await model()).inspectorSummary;
  assert.ok(summaryCtx.openLabel && summaryCtx.copyNameLabel && summaryCtx.copyValueLabel && summaryCtx.copyFieldLabel, 'Inspector summary exports localized context labels');
  assert.equal(await command('panel:inspector'), 'true');

  assert.equal(await command('panel:outline'), 'true');
  const outlineCtx = (await model()).outlineSidebar;
  assert.ok(outlineCtx.jumpLabel && outlineCtx.copyLabel, 'Outline sidebar exports localized context labels');
  assert.equal(await evaluate('MarkdownStudioUwp.closeNativeOutline()'), 'true');

  await command('command:find');
  const detailCtx = (await model()).inspectorDetail;
  assert.ok(detailCtx.jumpLabel && detailCtx.copyLabel, 'Inspector detail exports localized context labels');
  assert.equal(await evaluate('MarkdownStudioUwp.executeNativeInspectorDetail("close", "", "", "000", "")'), 'true');

  await command('mode:write');
  await evaluate('markdownInput.value = "Visit [Guide](https://example.com/guide) today."; markdownInput.dispatchEvent(new Event("input", { bubbles: true }));');
  await sleep(30);
  await evaluate('window.hostContextMenus.length = 0; window.__hostClipboard = "";');
  await evaluate('document.querySelector(".preview-pane").dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 20, clientY: 20 }))');
  await sleep(20);
  const blankMarginMenu = await evaluate('hostContextMenus[hostContextMenus.length - 1]');
  assert.ok(blankMarginMenu && blankMarginMenu.items.some(i => i.label === 'Paste' && i.icon) && blankMarginMenu.items.some(i => i.label === 'Select all' && i.icon),
    'Blank margin right-click opens native Paste/Select all menu with icons');
  await evaluate(`MarkdownStudioUwp.clearContextMenu(${JSON.stringify(blankMarginMenu.contextId)})`);

  await evaluate('document.querySelector("#preview a[href]").dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 60, clientY: 60 }))');
  await sleep(20);
  const linkMenu = await evaluate('hostContextMenus[hostContextMenus.length - 1]');
  const copyLinkItem = linkMenu && linkMenu.items.find(i => i.label === 'Copy link address');
  assert.ok(linkMenu && linkMenu.items.some(i => i.label === 'Open link' && i.icon) && copyLinkItem && copyLinkItem.icon, 'Link right-click exposes Open link and Copy link address with icons');
  assert.equal(await evaluate(`MarkdownStudioUwp.executeContextMenuItem(${JSON.stringify(linkMenu.contextId)}, ${JSON.stringify(copyLinkItem.id)})`), 'true');
  assert.equal(await evaluate('window.__hostClipboard'), 'https://example.com/guide');

  assert.equal(await evaluate('!document.getElementById("editorToolbar").dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 10, clientY: 10 }))'), true,
    'Document guard blocks native browser menu on editor toolbar');

  await send('Emulation.clearDeviceMetricsOverride');
}

async function verifyNativeInspectorSummary({ send, evaluate, model, command, webRecent, webMetadata }) {
  const waitFor = (expression, message) => waitForBrowser(evaluate, expression, message);
  const snapshot = async () => (await model()).inspectorSummary;
  const action = (id, value = '') => evaluate(`MarkdownStudioUwp.executeInspectorSummaryAction(${JSON.stringify(id)}, ${JSON.stringify(value)})`);
  const savedRecents = () => evaluate('JSON.parse(localStorage.getItem("typora-markdown-studio:v1")).recentDocuments.map(item => item.token)');
  assert.equal(await command('command:recentFiles'), 'true');
  await waitFor('hostCalls.some(call => call.action === "focusNativeInspectorSummary")', 'File > Recent did not activate the native inspector summary');
  const first = await snapshot();
  assert.equal(first.version, 1);
  assert.equal(first.language, 'en');
  assert.equal(first.narrow, false);
  assert.ok(first.width > 0 && Number.isFinite(first.top));
  assert.deepEqual(first.items.map(({ name, date, removeLabel }) => ({ name, date, removeLabel })), webRecent);
  assert.deepEqual(first.fields, webMetadata);
  for (const label of ['recentLabel', 'recentEmpty', 'clearLabel', 'metadataLabel', 'metadataEmpty', 'searchLabel', 'referencesLabel']) {
    assert.ok(first[label], `Native inspector has ${label}`);
  }
  const [review, expired] = first.items;
  assert.ok(review.key && expired.key && review.key !== expired.key);
  assert.equal(await action('unregistered'), 'false');
  assert.equal(await action('remove', 'unregistered'), 'false');

  await send('Emulation.setDeviceMetricsOverride', { width: 400, height: 740, deviceScaleFactor: 1, mobile: false });
  await waitFor('hostCalls.some(call => call.action === "updateNativeShell" && call.payload.inspectorSummary?.narrow)', 'The compact summary did not reach the host');
  assert.ok((await snapshot()).width <= 400);
  assert.equal(await action('search'), 'true');
  await waitFor('document.activeElement === searchInput', 'Search did not hand focus to the existing inspector search field');
  assert.equal(await snapshot(), null, 'Search hands the inspector back to its web controls');
  assert.equal(await command('command:recentFiles'), 'true');
  assert.equal(await action('references'), 'true');
  await waitFor('referencePanel.contains(document.activeElement)', 'References did not focus the existing inspector links');
  assert.equal(await snapshot(), null, 'References hands the inspector back to its web controls');
  assert.equal(await command('command:recentFiles'), 'true');
  await send('Emulation.setDeviceMetricsOverride', { width: 1360, height: 800, deviceScaleFactor: 1, mobile: false });
  await waitFor('document.documentElement.getAttribute("data-narrow") !== "true"', 'The inspector did not return to docked layout');

  const editedDraft = informationFixture.markdown.replace('project: Atlas', 'project: Orion & Atlas');
  await evaluate(`markdownInput.focus(); markdownInput.value = ${JSON.stringify(editedDraft)}; markdownInput.dispatchEvent(new Event('input', { bubbles: true }))`);
  await waitFor(`hostCalls.some(call => call.action === 'updateNativeShell' && call.payload.inspectorSummary?.fields.some(field => field.key === 'project' && field.value === 'Orion & Atlas'))`,
    'The native metadata did not refresh after a Source edit');
  assert.deepEqual((await snapshot()).fields, [{ key: 'project', value: 'Orion & Atlas' }]);

  const [reviewToken, expiredToken] = informationFixture.recentDocuments.map(item => item.token);
  const openedText = '---\nproject: Reopened\n---\n\n# Filesystem read\n';
  await evaluate(`window.__recentFileOffers = ${JSON.stringify({
    [reviewToken]: { payload: { requestId: 'recent-review', fileName: review.name, token: reviewToken } },
    [expiredToken]: { error: 'Fixture authorization expired' },
  })}; window.__recentReadResults = ${JSON.stringify({ 'recent-review': { payload: { markdown: openedText } } })}`);
  const calls = name => evaluate(`hostCalls.filter(call => call.action === ${JSON.stringify(name)}).map(call => call.payload)`);
  const waitForOpenResult = (accepted, count) => waitFor(`hostCalls.filter(call => call.action === 'completeDocumentOpen' && call.payload.requestId === 'recent-review' && call.payload.accepted === ${accepted}).length === ${count}`,
    `Recent file offer did not acknowledge accepted=${accepted}`);

  await evaluate('window.__nextNativeDialogResult = { canceled: true }');
  assert.equal(await action('open', review.key), 'true');
  await waitForOpenResult(false, 1);
  assert.equal((await calls('readDocumentOpen')).length, 0, 'Cancel keeps the recent-file offer unread');
  assert.equal(await evaluate('markdownInput.value'), editedDraft);

  await evaluate('window.__nextNativeDialogResult = { canceled: false, buttonIndex: 0 }; window.__nativeSaveResult = { complete: false }');
  assert.equal(await action('open', review.key), 'true');
  await waitForOpenResult(false, 2);
  assert.equal((await calls('readDocumentOpen')).length, 0, 'An incomplete save blocks the pending open');
  assert.equal(await evaluate('markdownInput.value'), editedDraft);

  assert.equal(await action('open', expired.key), 'true');
  await waitFor('saveState.textContent.includes("Fixture authorization expired")', 'Recent file open failure did not reach save status');
  assert.equal(await evaluate('markdownInput.value'), editedDraft);

  await evaluate('window.__nextNativeDialogResult = { canceled: false, buttonIndex: 1 }');
  assert.equal(await action('open', review.key), 'true');
  await waitForOpenResult(true, 1);
  assert.deepEqual(await calls('openRecentMarkdown'), [{ token: reviewToken }, { token: reviewToken }, { token: expiredToken }, { token: reviewToken }]);
  assert.equal((await calls('readDocumentOpen')).length, 1);
  assert.equal(await evaluate('markdownInput.value'), openedText);
  assert.equal(await evaluate('__MarkdownStudioTest.isDirty()'), false);
  assert.deepEqual((await snapshot()).fields, [{ key: 'project', value: 'Reopened' }]);

  assert.equal(await action('remove', review.key), 'true');
  await waitFor(`hostCalls.some(call => call.action === 'removeRecentMarkdown' && call.payload.token === ${JSON.stringify(reviewToken)})`,
    'Removing the recent row did not release its host token');
  assert.deepEqual((await snapshot()).items.map(item => item.name), [expired.name]);
  assert.equal(await action('open', review.key), 'false', 'A removed recent row cannot be activated');
  assert.deepEqual(await savedRecents(), [expiredToken]);
  assert.equal(await action('clear'), 'true');
  await waitFor('hostCalls.some(call => call.action === "clearRecentMarkdown")', 'Clearing recent rows did not call the native store');
  assert.deepEqual((await snapshot()).items, []);
  assert.deepEqual(await savedRecents(), []);
  assert.equal(await evaluate('markdownInput.value'), openedText, 'Removing recents leaves the current document intact');
}

async function verifyNativeProductInfo({ send, evaluate, model, command, webAbout }) {
  const waitFor = (expression, message) => waitForBrowser(evaluate, expression, message);
  const invoke = (id, value = '') => evaluate(`MarkdownStudioUwp.invokeProductInfoAction(${JSON.stringify(id)}, ${JSON.stringify(value)})`);
  const close = (restoreFocus = 'true') => evaluate(`MarkdownStudioUwp.closeProductInfo(${JSON.stringify(restoreFocus)})`);
  const latest = 'hostProductInfo[hostProductInfo.length - 1]';
  const focus = () => evaluate('[document.activeElement.id, markdownInput.selectionStart, markdownInput.selectionEnd, markdownInput.selectionDirection]');
  const selection = ['markdownInput', 4, 9, 'backward'];
  await evaluate('markdownInput.focus(); markdownInput.setSelectionRange(4, 9, "backward")');
  assert.deepEqual(await focus(), selection);
  assert.equal(await command('command:about'), 'true');
  await waitFor('hostProductInfo.length === 1', 'Help > About did not request native product information');
  const first = await evaluate(`(({ version, session, page, language, dark, palette, closeLabel, about, guide }) =>
    ({ version, session, page, language, dark, palette, closeLabel, about, guide }))(${latest})`);
  assert.equal(first.version, 1);
  assert.ok(first.session);
  assert.equal(first.page, 'about');
  assert.equal(first.language, 'en');
  assert.equal(first.palette.bg, (await model()).palette.bg);
  assert.ok(first.closeLabel && first.about.subtitle && first.about.affiliation && first.about.diagnosticsLabel);
  assert.deepEqual({
    title: first.about.title, product: first.about.product, facts: first.about.facts, sections: first.about.sections.map(({ title, paragraphs }) => ({ title, paragraphs })),
  }, {
    title: webAbout.title, product: webAbout.product, facts: webAbout.facts, sections: webAbout.sections,
  }, 'Native About retains release identity and the full disclosure text');
  assert.deepEqual(first.about.diagnostics.map(field => field.label), webAbout.diagnostics.map(field => field.label));
  assert.deepEqual(first.about.engine, webAbout.engine, 'Native About uses the same branded engine card');
  assert.ok(first.about.diagnostics.some(field => field.value === informationFixture.recentDocuments[0].fileName),
    'Diagnostics can show the current file while the support export omits it');
  assert.deepEqual(first.about.actions.filter(action => ['copyVersion', 'supportReport', 'guide', 'licenses'].includes(action.id)).map(action => action.id).sort(),
    ['copyVersion', 'guide', 'licenses', 'supportReport']);
  const supportUrl = await evaluate('window.ZenMDRelease.supportUrl || ""');
  assert.equal(first.about.actions.some(action => action.id === 'contactSupport'), Boolean(supportUrl),
    'The contact action follows the configured support URL');
  assert.equal(first.about.status, '');
  assert.equal(first.about.diagnosticsExpanded, false);
  assert.equal(await invoke('toggleDiagnostics', 'true'), 'true');
  assert.equal(await evaluate('aboutDiagnosticsBtn.getAttribute("aria-expanded")'), 'true');
  assert.equal(await invoke('toggleDiagnostics', 'false'), 'true');
  assert.equal(await evaluate('aboutDiagnosticsBtn.getAttribute("aria-expanded")'), 'false');
  assert.equal(await evaluate('aboutModal.classList.contains("hidden")'), true);
  assert.equal((await model()).enabled, false);
  assert.equal((await model()).webModalBackTarget, '', 'The native modal owns Back');
  assert.equal(await command('command:newDocument'), 'false');
  assert.equal(await invoke('unregistered'), 'false');

  const waitForStatus = (status, after = 0) => waitFor(`hostCalls.filter(call => call.action === 'updateNativeProductInfo').slice(${after}).some(call =>
    call.payload.session === ${JSON.stringify(first.session)} && call.payload.status === ${JSON.stringify(status)})`,
  `Native About did not receive status: ${status}`);
  assert.equal(await invoke('copyVersion'), 'true');
  await waitForStatus('Version information copied');
  const [copiedIdentity, copiedRuntime, ...copiedDetails] = (await evaluate('window.__hostClipboard')).split('\n');
  assert.ok(copiedIdentity.startsWith(first.about.product + ' ' + await evaluate('window.ZenMDRelease.version') + ' ('));
  assert.equal(copiedRuntime, 'UWP WebView');
  assert.deepEqual(copiedDetails.map(line => line.split(' ')[0]), ['Build', 'Source', 'Resources']);

  for (const [result, error, status] of [
    [{ complete: true }, '', 'Support report saved'],
    [{ canceled: true }, '', 'Support report canceled'],
    [{ complete: false }, '', 'Support report could not be saved completely'],
    [{}, 'Fixture write failed', 'Support report could not be saved: Fixture write failed'],
  ]) {
    const before = await evaluate('hostCalls.filter(call => call.action === "updateNativeProductInfo").length');
    await evaluate(`window.__nativeExportResult = ${JSON.stringify(result)}; window.__nativeExportError = ${JSON.stringify(error)}`);
    assert.equal(await invoke('supportReport'), 'true');
    await waitForStatus(status, before);
  }
  const reportText = await evaluate('hostCalls.find(call => call.action === "saveExport" && call.payload.ext === ".json").payload.text');
  assert.deepEqual(Object.keys(JSON.parse(reportText)).sort(),
    ['documentLanguage', 'generatedAt', 'nativeBridge', 'packageTarget', 'product', 'recovery', 'release', 'runtime']);
  for (const privateValue of [informationFixture.title, 'Private draft text', ...informationFixture.recentDocuments.flatMap(item => [item.fileName, item.token])]) {
    assert.equal(reportText.includes(privateValue), false, 'The support report omits document text, name and access identity');
  }

  await evaluate('markdownInput.blur(); markdownInput.setSelectionRange(0, 0)');
  assert.equal(await close(), 'true');
  assert.deepEqual(await focus(), selection, 'Closing native About restores the backward Source selection');
  assert.equal(await close(), 'false');
  assert.equal(await invoke('copyVersion'), 'false');

  assert.equal(await command('command:licenses'), 'true');
  await waitFor('hostProductInfo.length === 2', 'Help > Open-source licenses did not open the native license reader');
  assert.equal(await evaluate(`${latest}.page`), 'licenses');
  assert.equal(await evaluate('licensesModal.classList.contains("hidden")'), true);
  assert.equal(await evaluate(`(() => {
    const licenses = ${latest}.licenses;
    const bundled = window.ZenMDNotices.components;
    return licenses.components.length === bundled.length + 1 &&
      licenses.selectedComponent === bundled[0].id &&
      licenses.components.some(item => item.id === 'notices' && item.overview?.length) &&
      bundled.every(item => {
        const native = licenses.components.find(component => component.id === item.id);
        return native && native.source === item.source && native.documents.length === item.documents.length &&
          native.documents.every((entry, index) => entry.title === item.documents[index].file && entry.text === item.documents[index].text);
      });
  })()`), true, 'The native license reader receives exact offline legal documents and its notices overview');
  const sourceUrl = await evaluate('window.ZenMDNotices.components[0].source');
  const opensBefore = await evaluate('hostCalls.filter(call => call.action === "openExternalLink").length');
  assert.equal(await invoke('openSource', 'https://example.com/unpackaged'), 'false');
  assert.equal(await evaluate('hostCalls.filter(call => call.action === "openExternalLink").length'), opensBefore);
  assert.equal(await invoke('openSource', sourceUrl), 'true');
  await waitFor(`hostCalls.some(call => call.action === 'openExternalLink' && call.payload.uri === ${JSON.stringify(sourceUrl)})`,
    'A packaged license source did not invoke the host browser action');
  assert.equal(await close(), 'true');

  await pressKey(send, 'F1', 112);
  await waitFor('hostProductInfo.length === 3', 'F1 did not open the native user guide');
  assert.equal(await evaluate(`${latest}.page`), 'guide');
  assert.equal(await evaluate('userGuideModal.classList.contains("hidden")'), true);
  const webGuide = await evaluate(`Array.from(userGuideModal.querySelectorAll('.user-guide-content h3'), heading => {
    const paragraphs = [];
    for (let next = heading.nextElementSibling; next?.tagName === 'P'; next = next.nextElementSibling) {
      paragraphs.push(next.textContent.trim());
    }
    return { title: heading.textContent.trim(), paragraphs };
  })`);
  const guide = await evaluate(`${latest}.guide`);
  assert.equal(guide.title, await evaluate('userGuideTitle.textContent.trim()'));
  assert.deepEqual(guide.sections.map(({ title, paragraphs }) => ({ title, paragraphs })), webGuide, 'The native guide keeps every heading and paragraph in order');
  assert.equal(await close(), 'true');

  await evaluate('window.__nativeProductInfoResult = { shown: false }; markdownInput.focus(); markdownInput.setSelectionRange(4, 9, "backward")');
  assert.equal(await command('command:about'), 'true');
  await waitFor('hostProductInfo.length === 4 && aboutModal.contains(document.activeElement)', 'A refused native About did not open the web dialog');
  const aboutTarget = (await model()).webModalBackTarget;
  assert.ok(aboutTarget);
  await evaluate('aboutLicensesBtn.focus(); aboutLicensesBtn.click()');
  await waitFor('licensesModal.contains(document.activeElement)', 'The fallback About could not open its license reader');
  const licenseTarget = (await model()).webModalBackTarget;
  assert.ok(licenseTarget && licenseTarget !== aboutTarget);
  const dismiss = target => evaluate(`MarkdownStudioUwp.dismissWebModal(${JSON.stringify(target)})`);
  assert.equal(await dismiss(aboutTarget), licenseTarget, 'A stale Back target leaves the fallback child open');
  assert.equal(await dismiss(licenseTarget), aboutTarget);
  assert.equal(await evaluate('document.activeElement.id'), 'aboutLicensesBtn');
  assert.equal(await dismiss(aboutTarget), '');
  assert.deepEqual(await focus(), selection, 'Closing fallback About restores the editor selection');
}
