import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { withBrowser, sleep } from './lib/browser-session.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const product = JSON.parse(fs.readFileSync(path.join(root, 'product.json'), 'utf8'));
// Browser plugin not available. Use the repository's existing Chromium/CDP
// runner without adding browser dependencies. Screenshots stay outside source.
const evidence = process.env.PRODUCT_QA_OUTPUT || fs.mkdtempSync(path.join(os.tmpdir(), 'zenmd-qa-'));
fs.mkdirSync(evidence, { recursive: true });
await withBrowser(root, async ({ send, evaluate: cdpEvaluate, logs, baseUrl }) => {
  async function evaluate(expression) {
    try { return await cdpEvaluate(expression); }
    catch (error) { error.message += ' while evaluating ' + expression.slice(0, 120); throw error; }
  }
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: baseUrl + '/index.html?product-qa=' + Date.now() });
  for (let n = 0; n < 100 && !await evaluate('!!window.__MarkdownStudioTest'); n++) await sleep(50);
  assert.equal(await evaluate('location.pathname'), '/index.html');
  assert.ok((await evaluate('document.title')).endsWith(' - ' + product.name));
  assert.equal(await evaluate('document.documentElement.lang'), 'en');
  assert.equal(await evaluate('document.querySelector("#menuBar .menu-btn").textContent'), 'File');
  assert.equal(await evaluate('document.querySelector(".mode-switch button.segmented.active").textContent'), 'Write');
  const localeLabels = () => evaluate(`[
    settingsReadingWpm.getAttribute('aria-label'),
    settingsFontAuto.closest('[role=radiogroup]').getAttribute('aria-label'),
    document.querySelector('.statusbar .mode-switch').getAttribute('aria-label'),
    document.querySelector('#visualBlockToolbar button').title,
    document.querySelector('.search-options').getAttribute('aria-label')
  ]`);
  const englishLabels = ['Reading speed (words per minute)', 'Font size mode', 'View mode', 'Convert to paragraph', 'Search options'];
  assert.deepEqual(await localeLabels(), englishLabels);
  async function key(key, code, modifiers = 0) {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key, windowsVirtualKeyCode: code, modifiers, ...(key === 'Enter' ? {text:'\r'} : {}) });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key, windowsVirtualKeyCode: code, modifiers });
  }
  async function command(id) {
    await key('k', 75, 2);
    assert.equal(await evaluate('document.activeElement.id'), 'commandSearch');
    await evaluate(`document.querySelector('#commandList [data-id="${id}"]').click()`);
  }
  async function screenshot(name) {
    const image = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(evidence, name + '.png'), Buffer.from(image.data, 'base64'));
  }

  await evaluate(`document.querySelector('[data-mode="source"]').click(); markdownInput.focus(); markdownInput.setSelectionRange(3, 17, 'backward')`);
  await key(',', 188, 2);
  assert.equal(await evaluate('document.activeElement.id'), 'prefsSearch');
  assert.equal(await evaluate('document.querySelector(".app-shell").getAttribute("aria-hidden")'), 'true');
  for (let n = 0; n < 55; n++) {
    await key('Tab', 9, n % 2 ? 1 : 0);
    assert.equal(await evaluate('settingsModal.contains(document.activeElement)'), true, 'Tab remains in Settings');
  }
  await evaluate('markdownInput.focus()');
  assert.equal(await evaluate('settingsModal.contains(document.activeElement)'), true, 'Background cannot take focus');
  await screenshot('settings-desktop');
  await key('Escape', 27);
  assert.deepEqual(await evaluate('[document.activeElement.id,markdownInput.selectionStart,markdownInput.selectionEnd,markdownInput.selectionDirection]'), ['markdownInput', 3, 17, 'backward']);
  assert.equal(await evaluate('document.querySelector(".app-shell").hasAttribute("aria-hidden")'), false);

  await key('F1', 112);
  assert.equal(await evaluate('document.activeElement.id'), 'userGuideCloseBtn');
  assert.equal(await evaluate('userGuideModal.textContent.includes("Recover your work")'), true);
  await screenshot('guide-desktop');
  await send('Emulation.setDeviceMetricsOverride', { width: 800, height: 640, deviceScaleFactor: 1, mobile: false });
  assert.equal(await evaluate('(() => { const r=document.querySelector(".user-guide-panel").getBoundingClientRect(); return r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight; })()'), true, 'Help fits smaller Windows viewport');
  await screenshot('guide-small-window');
  await key('Escape', 27);

  await command('about');
  assert.equal(await evaluate('document.activeElement.id'), 'aboutCloseBtn', 'Command dispatch keeps dialog focus');
  assert.equal(await evaluate('aboutVersion.textContent === ZenMDRelease.version'), true);
  assert.equal(await evaluate('aboutDiagnostics.classList.contains("hidden")'), true);
  await evaluate('aboutDiagnosticsBtn.click(); aboutGuideBtn.click()');
  assert.equal(await evaluate('aboutModal.getAttribute("aria-hidden")'), 'true');
  await key('Escape', 27);
  assert.equal(await evaluate('document.activeElement.id'), 'aboutCloseBtn');
  assert.equal(await evaluate('aboutModal.getAttribute("aria-hidden")'), 'false');
  await key('Escape', 27);

  await key(',', 188, 2);
  await evaluate(`settingsSpellLang.value='auto'; settingsSpellLang.dispatchEvent(new Event('change',{bubbles:true}))`);
  assert.equal(await evaluate('markdownInput.lang === (navigator.languages[0] || navigator.language) && preview.lang === markdownInput.lang'), true);
  await evaluate(`settingsSpellLang.value='en'; settingsSpellLang.dispatchEvent(new Event('change',{bubbles:true}))`);
  assert.deepEqual(await evaluate('[markdownInput.lang,preview.lang]'), ['en', 'en']);
  assert.match(await evaluate('__MarkdownStudioTest.buildHtmlExport()'), /<html lang="en">/);
  await key('Escape', 27);

  await command('exportWord');
  assert.match(await evaluate('dialogMessage.textContent'), /HTML in a .doc file/);
  await key('Tab', 9);
  assert.equal(await evaluate('document.activeElement.textContent'), 'Cancel');
  await key('Enter', 13);
  assert.equal(await evaluate('dialogModal.classList.contains("hidden")'), true, 'Enter activates focused Cancel');

  // Legacy backup schema and storage keys remain compatible after branding.
  const backup = await evaluate('__MarkdownStudioTest.buildWorkspaceBackup()');
  assert.equal(JSON.parse(backup).type, 'typora-markdown-studio-backup');
  await evaluate(`__MarkdownStudioTest.applyWorkspaceBackup(${JSON.stringify(backup)}, 'recovery.json', {skipConfirm:true})`);
  assert.equal(await evaluate('__MarkdownStudioTest.isDirty()'), true, 'Restored backup needs a file save');
  await evaluate('window.__beforeReload = true');
  await send('Page.reload');
  // A restored draft is intentionally dirty; accept the real beforeunload
  // prompt when testing restart recovery, just as the user choosing Leave.
  for (let n = 0; n < 50; n++) {
    const handled = await send('Page.handleJavaScriptDialog', { accept: true }).then(() => true, () => false);
    if (handled) break;
    await sleep(40);
  }
  for (let n = 0; n < 100 && !await evaluate('!window.__beforeReload && !!window.__MarkdownStudioTest'); n++) await sleep(50);
  assert.equal(await evaluate('__MarkdownStudioTest.isDirty()'), true, 'Recovery save requirement survives restart');
  await evaluate('void __MarkdownStudioTest.newDocument()');
  assert.equal(await evaluate('dialogModal.classList.contains("hidden")'), false, 'Leaving recovery offers save/discard/cancel');
  await key('Escape', 27);

  await evaluate(`window.supportCalls=[]; window.exportComplete=true; window.MarkdownStudioNativeHost={notify:function(raw){var request=JSON.parse(raw);supportCalls.push(request);queueMicrotask(function(){MarkdownStudioUwp.receive({id:request.id,ok:true,payload:{complete:exportComplete,ready:true}});});}}`);
  await command('supportReport');
  const report = await evaluate('JSON.parse(supportCalls.find(r=>r.action==="saveExport").payload.text)');
  assert.equal(report.product, product.name);
  assert.equal(report.release.version, product.version);
  assert.equal('document' in report || 'currentFile' in report || 'recentDocuments' in report, false, 'Support report excludes document data and access tokens');
  await evaluate('exportComplete=false');
  await command('exportHtmlBare');
  await sleep(50);
  assert.equal(await evaluate('saveState.textContent'), 'Export incomplete', 'Incomplete native export cannot claim success');

  // Native export settings parity (exportDirMode + exportReveal) for saveHtml & savePlainText
  await evaluate(`exportComplete=true; supportCalls=[]; settingsExportDirMode.value='docs'; settingsExportDirMode.dispatchEvent(new Event('change',{bubbles:true})); settingsExportReveal.checked=true; settingsExportReveal.dispatchEvent(new Event('change',{bubbles:true}));`);
  await command('exportHtml');
  await sleep(80);
  assert.equal(await evaluate('supportCalls.some(r => r.action === "saveHtml" && r.payload && r.payload.inDocs === true)'), true, 'saveHtml forwards inDocs setting');
  assert.equal(await evaluate('supportCalls.some(r => r.action === "revealLastExport")'), true, 'saveHtml reveals export when exportReveal is enabled');
  await evaluate('supportCalls=[]');
  await command('exportPlainText');
  await sleep(80);
  assert.equal(await evaluate('supportCalls.some(r => r.action === "savePlainText" && r.payload && r.payload.inDocs === true)'), true, 'savePlainText forwards inDocs setting');
  assert.equal(await evaluate('supportCalls.some(r => r.action === "revealLastExport")'), true, 'savePlainText reveals export when exportReveal is enabled');

  // Restore viewport to 1280x800 and verify Preferences full-viewport, cross-tab bilingual search, language switch, and font auto reset
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await key(',', 188, 2);
  assert.equal(await evaluate('(() => { const r = document.querySelector(".prefs-panel").getBoundingClientRect(); return r.width >= innerWidth - 2 && r.height >= innerHeight - 2; })()'), true, 'Preferences panel fills viewport');
  await evaluate(`document.querySelector('.prefs-nav-item[data-prefs="markdown"]').click(); prefsSearch.value='zoom'; prefsSearch.dispatchEvent(new Event('input',{bubbles:true}));`);
  assert.equal(await evaluate('!settingsZoom.closest(".prefs-page").classList.contains("hidden") && !settingsZoom.closest(".settings-row").classList.contains("search-hide")'), true, 'Cross-tab search reveals Zoom row from Markdown tab');
  await evaluate(`prefsSearch.value='zzzz-nonexistent'; prefsSearch.dispatchEvent(new Event('input',{bubbles:true}));`);
  assert.equal(await evaluate('!prefsSearchEmpty.classList.contains("hidden")'), true, 'Empty search state shows message');
  await evaluate(`prefsSearch.value=''; prefsSearch.dispatchEvent(new Event('input',{bubbles:true}));`);
  assert.equal(await evaluate('prefsSearchEmpty.classList.contains("hidden") && !document.querySelector(".prefs-page[data-prefs-page=markdown]").classList.contains("hidden")'), true, 'Clearing search restores active tab');

  // Language switch en <-> zh-CN
  await evaluate(`settingsUiLang.value='zh-CN'; settingsUiLang.dispatchEvent(new Event('change',{bubbles:true}));`);
  assert.equal(await evaluate('document.documentElement.lang'), 'zh-CN');
  assert.equal(await evaluate('document.querySelector(".prefs-title").textContent'), '偏好设置');
  assert.equal(await evaluate('document.querySelector("#menuBar .menu-btn").textContent'), '文件');
  assert.equal(await evaluate('document.querySelector(".mode-switch button[data-mode=write]").textContent'), '编辑');
  assert.deepEqual(await localeLabels(), ['阅读速度（词/分钟）', '字体大小模式', '视图模式', '转换为段落', '搜索选项']);
  assert.equal(await evaluate('prefsSearch.placeholder'), '查找设置…');
  assert.match(await evaluate('saveState.textContent'), /草稿/);
  await evaluate(`settingsUiLang.value='en'; settingsUiLang.dispatchEvent(new Event('change',{bubbles:true}));`);
  assert.equal(await evaluate('document.documentElement.lang'), 'en');
  assert.equal(await evaluate('document.querySelector("#menuBar .menu-btn").textContent'), 'File');
  assert.deepEqual(await localeLabels(), englishLabels);

  // Auto follows the first supported interface locale, independently of the spelling locale.
  await evaluate(`
    Object.defineProperty(navigator, 'languages', { configurable: true, value: ['fr-FR', 'zh-Hans', 'en-US'] });
    settingsUiLang.value = 'auto';
    settingsUiLang.dispatchEvent(new Event('change', { bubbles: true }));
  `);
  assert.equal(await evaluate('document.documentElement.lang'), 'zh-CN');
  await evaluate(`
    Object.defineProperty(navigator, 'languages', { configurable: true, value: ['en-GB', 'zh-CN'] });
    window.dispatchEvent(new Event('languagechange'));
  `);
  assert.equal(await evaluate('document.documentElement.lang'), 'en');
  assert.deepEqual(await localeLabels(), englishLabels);
  assert.match(await evaluate('saveState.textContent'), /^(Local draft up to date|Draft stored locally; file not saved)$/);
  await evaluate(`
    Object.defineProperty(navigator, 'languages', { configurable: true, value: ['zh-CN', 'en-GB'] });
    document.dispatchEvent(new Event('visibilitychange'));
  `);
  assert.equal(await evaluate('document.documentElement.lang'), 'zh-CN');
  await evaluate(`
    settingsUiLang.value = 'en';
    settingsUiLang.dispatchEvent(new Event('change', { bubbles: true }));
    window.dispatchEvent(new Event('languagechange'));
    delete navigator.languages;
  `);
  assert.equal(await evaluate('document.documentElement.lang'), 'en');

  // Obsidian Night skin, fontAuto reset, and codeLineNumbers toggle
  await evaluate(`settingsFontSize.disabled = false; settingsFontSize.value='20'; settingsFontSize.dispatchEvent(new Event('input',{bubbles:true}));`);
  assert.equal(await evaluate('settingsFontSize.value'), '20');
  await evaluate('settingsFontAuto.click()');
  assert.equal(await evaluate('settingsFontSize.disabled === true && getComputedStyle(preview).fontSize === "17px" && getComputedStyle(markdownInput).fontSize === "15px"'), true, 'Font Auto restores 17px default');
  await evaluate('settingsUiObsidian.click(); settingsThemeDark.click();');
  assert.equal(await evaluate('getComputedStyle(document.querySelector(".app-shell")).getPropertyValue("--bg").trim().toLowerCase()'), '#1e1e1e', 'Obsidian Night skin sets dark background variable');
  await key('Escape', 27);

  // Code block line numbers toggle
  await evaluate(`document.querySelector('[data-mode="source"]').click(); markdownInput.value = "\`\`\`js\\nconst a = 1;\\n\`\`\`"; markdownInput.dispatchEvent(new Event("input", {bubbles:true}));`);
  await sleep(60);
  await evaluate('settingsCodeLineNumbers.checked = false; settingsCodeLineNumbers.dispatchEvent(new Event("change", {bubbles:true}));');
  assert.equal(await evaluate('getComputedStyle(document.querySelector("#preview .code-line-no")).display'), 'none', 'Disabling code line numbers hides .code-line-no');
  await evaluate('settingsCodeLineNumbers.checked = true; settingsCodeLineNumbers.dispatchEvent(new Event("change", {bubbles:true}));');

  // Menubar keyboard navigation (ArrowDown -> ArrowRight -> Escape focus return)
  await evaluate('document.querySelector("#menuBar .menu-btn").focus()');
  await key('ArrowDown', 40);
  assert.equal(await evaluate('document.activeElement.classList.contains("menu-item") && !document.querySelector("#menuBar [data-menu=file] .menu-panel").classList.contains("hidden")'), true, 'ArrowDown opens File menu and focuses item');
  await key('ArrowRight', 39);
  assert.equal(await evaluate('document.activeElement.classList.contains("menu-item") && !document.querySelector("#menuBar [data-menu=edit] .menu-panel").classList.contains("hidden")'), true, 'ArrowRight moves to Edit menu');
  await key('Escape', 27);
  assert.equal(await evaluate('document.activeElement.classList.contains("menu-btn") && document.querySelector("#menuBar [data-menu=edit] .menu-panel").classList.contains("hidden")'), true, 'Escape closes menu and restores focus to menu button');

  // Write mode selection cursor status & #editorToolbar inline/table commands
  await evaluate(`document.querySelector('[data-mode="write"]').click(); markdownInput.value = "hello world item super"; markdownInput.dispatchEvent(new Event("input", {bubbles:true}));`);
  await sleep(60);
  await evaluate(`(() => { const p = document.querySelector("#preview p"); const t = p.firstChild; const r = document.createRange(); r.setStart(t, 0); r.setEnd(t, 5); const s = getSelection(); s.removeAllRanges(); s.addRange(r); document.dispatchEvent(new Event("selectionchange")); })()`);
  await sleep(50);
  assert.match(await evaluate('cursorState.textContent'), /^Sel 1 words/, 'Write mode selection updates cursorState');
  await evaluate('document.querySelector("#editorToolbar button[data-cmd=code]").click()');
  assert.equal(await evaluate('Boolean(preview.querySelector("p code")) && !preview.querySelector("pre") && markdownInput.value.includes("`hello`")'), true, 'Write mode toolbar code wraps inline code, not pre');
  await evaluate(`(() => { const p = document.querySelector("#preview p"); const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT); let n; while ((n = walker.nextNode())) { const i = n.nodeValue.indexOf("world"); if (i !== -1) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 5); const s = getSelection(); s.removeAllRanges(); s.addRange(r); break; } } })()`);
  await evaluate('document.querySelector("#editorToolbar button[data-cmd=underline]").click()');
  assert.equal(await evaluate('Boolean(preview.querySelector("u")) && markdownInput.value.includes("<u>world</u>")'), true, 'Write mode toolbar underline inserts u tag');
  await evaluate(`(() => { const p = document.querySelector("#preview p"); const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT); let n; while ((n = walker.nextNode())) { const i = n.nodeValue.indexOf("super"); if (i !== -1) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 5); const s = getSelection(); s.removeAllRanges(); s.addRange(r); break; } } })()`);
  await evaluate('document.querySelector("#editorToolbar button[data-cmd=superscript]").click()');
  assert.equal(await evaluate('Boolean(preview.querySelector("sup")) && markdownInput.value.includes("<sup>super</sup>")'), true, 'Write mode toolbar superscript inserts sup');
  await evaluate('document.querySelector("#editorToolbar button[data-cmd=table]").click()');
  assert.equal(await evaluate('Boolean(preview.querySelector("table")) && markdownInput.value.includes("| Column 1")'), true, 'Write mode toolbar table inserts table block');

  // Shortcuts dialog rebind & reset (with Ctrl+Shift+/ outside conflict)
  await command('shortcuts');
  assert.equal(await evaluate('document.querySelectorAll("#shortcutsList button.shortcut-rebind").length > 0'), true, 'Shortcut items render as button.shortcut-rebind');
  assert.equal(await evaluate('shortcutsResetBtn.disabled'), true, 'Reset defaults disabled before custom bindings');
  await evaluate('document.querySelector("#shortcutsList button.shortcut-rebind[data-shortcut-id=find]").click()');
  await key('K', 75, 2 | 1); // Ctrl+Alt+K? wait: modifiers 2=Ctrl, 1=Alt, 8=Shift in CDP!
  assert.equal(await evaluate('shortcutsResetBtn.disabled === false && document.querySelector("#shortcutsList button.shortcut-rebind[data-shortcut-id=find]").textContent === "Ctrl+Alt+K"'), true, 'Rebinding updates shortcut and enables reset');
  await evaluate('shortcutsResetBtn.click()');
  assert.equal(await evaluate('shortcutsResetBtn.disabled === true && document.querySelector("#shortcutsList button.shortcut-rebind[data-shortcut-id=find]").textContent === "Ctrl+F"'), true, 'Reset restores default shortcuts');
  await key('Escape', 27);

  const errors = logs.filter(log => log.type === 'exception' || (log.type === 'console' && log.level === 'error'));
  assert.deepEqual(errors, []);
  console.log('PASS productization: identity, nonblank UI, console, modal keyboard/focus/selection, nested help, responsive guide, language parity, truthful Word export, legacy backup recovery');
  console.log('Browser plugin not available; existing Chromium/CDP runner. Evidence: ' + evidence);
});
