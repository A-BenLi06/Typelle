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
  assert.match(await evaluate('document.title'), /ZenMD UWP/);
  assert.equal(await evaluate('document.querySelectorAll("#menuBar button").length > 0'), true);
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
  assert.equal(await evaluate('document.activeElement.textContent'), '取消');
  await key('Enter', 13);
  assert.equal(await evaluate('dialogModal.classList.contains("hidden")'), true, 'Enter activates focused Cancel');

  // Legacy backup schema and storage keys remain compatible after branding.
  const backup = await evaluate('__MarkdownStudioTest.buildWorkspaceBackup()');
  assert.equal(JSON.parse(backup).type, 'typora-markdown-studio-backup');
  await evaluate(`__MarkdownStudioTest.applyWorkspaceBackup(${JSON.stringify(backup)}, 'recovery.json', {skipConfirm:true})`);
  assert.equal(await evaluate('__MarkdownStudioTest.isDirty()'), true, 'Restored backup needs a file save');
  await send('Page.reload');
  // A restored draft is intentionally dirty; accept the real beforeunload
  // prompt when testing restart recovery, just as the user choosing Leave.
  await send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {});
  await sleep(300);
  assert.equal(await evaluate('__MarkdownStudioTest.isDirty()'), true, 'Recovery save requirement survives restart');
  await evaluate('void __MarkdownStudioTest.newDocument()');
  assert.equal(await evaluate('dialogModal.classList.contains("hidden")'), false, 'Leaving recovery offers save/discard/cancel');
  await key('Escape', 27);

  await evaluate(`window.supportCalls=[]; window.exportComplete=true; window.MarkdownStudioNativeHost={notify:function(raw){var request=JSON.parse(raw);supportCalls.push(request);queueMicrotask(function(){MarkdownStudioUwp.receive({id:request.id,ok:true,payload:{complete:exportComplete,ready:true}});});}}`);
  await command('supportReport');
  const report = await evaluate('JSON.parse(supportCalls.find(r=>r.action==="saveExport").payload.text)');
  assert.equal(report.product, 'ZenMD UWP');
  assert.equal(report.release.version, product.version);
  assert.equal('document' in report || 'currentFile' in report || 'recentDocuments' in report, false, 'Support report excludes document data and access tokens');
  await evaluate('exportComplete=false');
  await command('exportHtmlBare');
  await sleep(50);
  assert.equal(await evaluate('saveState.textContent'), 'Export incomplete', 'Incomplete native export cannot claim success');

  const errors = logs.filter(log => log.type === 'exception' || (log.type === 'console' && log.level === 'error'));
  assert.deepEqual(errors, []);
  console.log('PASS productization: identity, nonblank UI, console, modal keyboard/focus/selection, nested help, responsive guide, language parity, truthful Word export, legacy backup recovery');
  console.log('Browser plugin not available; existing Chromium/CDP runner. Evidence: ' + evidence);
});
