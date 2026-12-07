import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { withBrowser, sleep } from './lib/browser-session.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const product = JSON.parse(fs.readFileSync(path.join(root, 'product.json'), 'utf8'));
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const evidence = fs.mkdtempSync(path.join(os.tmpdir(), 'zenmd-about-licenses-'));
// Browser plugin not available. Use the existing Chromium/CDP runner.
await withBrowser(root, async ({ send, evaluate, logs, baseUrl }) => {
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: baseUrl + '/index.html?about-licenses=' + Date.now() });
  for (let i = 0; i < 100 && !await evaluate('!!window.__MarkdownStudioTest'); i++) await sleep(50);
  assert.ok((await evaluate('document.title')).endsWith(' - ' + product.name));
  assert.ok(await evaluate('preview.textContent.length > 0'));
  async function key(key, code, modifiers = 0) {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key, windowsVirtualKeyCode: code, modifiers });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key, windowsVirtualKeyCode: code, modifiers });
  }
  async function command(id) {
    await key('k', 75, 2);
    await evaluate(`document.querySelector('#commandList [data-id="${id}"]').click()`);
  }
  async function screenshot(name) {
    const result = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(evidence, name + '.png'), Buffer.from(result.data, 'base64'));
  }
  async function fits(selector) {
    assert.equal(await evaluate(`(() => {
      const panel=document.querySelector(${JSON.stringify(selector)}), r=panel.getBoundingClientRect();
      return r.left>=0 && r.top>=0 && r.right<=innerWidth && r.bottom<=innerHeight && panel.scrollWidth<=panel.clientWidth+1;
    })()`), true, selector + ' fits viewport without horizontal clipping');
  }
  await evaluate(`document.querySelector('[data-mode="source"]').click(); markdownInput.focus(); markdownInput.setSelectionRange(3,17,'backward')`);
  const sourceSelection = await evaluate('[markdownInput.selectionStart,markdownInput.selectionEnd,markdownInput.selectionDirection]');
  await command('about');
  assert.equal(await evaluate('aboutProductName.textContent'), product.name);
  assert.equal(await evaluate('aboutEngineName.textContent'), 'Plume');
  assert.deepEqual(await evaluate(`Promise.all(Array.from(aboutModal.querySelectorAll('.about-mark'), image =>
    image.decode().then(() => image.naturalWidth)))`), [192, 192], 'Both marks decode from the installed asset paths');
  assert.equal(await evaluate('aboutPublisher.textContent'), product.publisherDisplayName);
  assert.equal(await evaluate('aboutPlatform.textContent'), product.supportedWindows);
  assert.equal(await evaluate('aboutVersion.textContent'), product.version);
  await fits('.about-panel');
  await screenshot('about-desktop');

  // Exercise the legacy copy path with the modal focus trap active.
  await evaluate(`window.savedClipboard=Object.getOwnPropertyDescriptor(navigator,'clipboard');
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:undefined});
    window.originalExecCommand=document.execCommand;
    document.execCommand=function(command){ if(command!=='copy') return false; const field=document.activeElement;
      window.copyProof={inside:aboutModal.contains(field),text:field.value,start:field.selectionStart,end:field.selectionEnd}; return true; };
    aboutCopyBtn.focus(); aboutCopyBtn.click()`);
  const copied = await evaluate('copyProof');
  assert.equal(copied.inside, true, 'Clipboard fallback stays inside the active modal');
  assert.equal(copied.start, 0);
  assert.equal(copied.end, copied.text.length);
  assert.ok(copied.text.includes(product.name + ' ' + product.version));
  assert.equal(await evaluate('document.activeElement.id'), 'aboutCopyBtn');
  assert.equal(await evaluate('aboutStatus.textContent'), 'Version information copied');
  await evaluate(`document.execCommand=function(){return false;};aboutCopyBtn.click()`);
  assert.equal(await evaluate('aboutStatus.textContent'), 'Clipboard unavailable');
  await evaluate(`document.execCommand=originalExecCommand; if(savedClipboard) Object.defineProperty(navigator,'clipboard',savedClipboard); else delete navigator.clipboard`);

  await evaluate('aboutLicensesBtn.focus(); aboutLicensesBtn.click()');
  assert.equal(await evaluate('aboutModal.getAttribute("aria-hidden")'), 'true');
  assert.equal(await evaluate('document.activeElement.id'), 'licensesCloseBtn');
  for (let i = 0; i < 16; i++) {
    await key('Tab', 9, i % 2 ? 8 : 0);
    assert.ok(await evaluate('licensesModal.contains(document.activeElement)'), 'Tab stays in license reader');
  }
  for (const id of ['highlight', 'katex', 'mermaid']) {
    await evaluate(`document.querySelector('#licenseList [data-license-id="${id}"]').click()`);
    const manifest = JSON.parse(read('vendor/' + id + '/manifest.json'));
    assert.match(await evaluate('licenseMeta.textContent'), new RegExp(manifest.version.replaceAll('.', '\\.')));
    assert.equal(await evaluate('document.querySelectorAll("#licenseList [aria-pressed=true]").length'), 1);
    const documents = await evaluate('Array.from(licenseDocument.options).map(o=>o.textContent)');
    for (let i = 0; i < documents.length; i++) {
      await evaluate(`licenseDocument.value='${i}'; licenseDocument.dispatchEvent(new Event('change'))`);
      assert.equal(await evaluate('licenseText.textContent'), read(documents[i]), documents[i] + ' exact bundled text');
    }
  }
  await evaluate('licenseText.focus()');
  await key('End', 35, 2);
  await sleep(100);
  assert.ok(await evaluate('licenseText.scrollTop > 0'), 'Long license can be scrolled by keyboard');
  await evaluate(`licenseDocument.focus(); licenseDocument.value='0'; licenseDocument.dispatchEvent(new Event('change'))`);
  await sleep(250);
  assert.equal(await evaluate('licenseText.scrollTop'), 0);
  await screenshot('licenses-desktop');

  await evaluate(`document.querySelector('#licenseList [data-license-id="notices"]').click()`);
  assert.ok(await evaluate('licenseOverview.textContent.includes("DOMPurify") && !!licenseOverview.querySelector("table")'));
  await fits('.licenses-panel');
  await key('Escape', 27);
  assert.equal(await evaluate('document.activeElement.id'), 'aboutLicensesBtn', 'Nested dialog restores its initiating control');
  assert.equal(await evaluate('aboutModal.getAttribute("aria-hidden")'), 'false');

  // Native export feedback remains visible inside About for every completion.
  await evaluate(`window.requests=[]; window.exportResult={complete:true}; window.exportOk=true;
    window.MarkdownStudioNativeHost={notify(raw){const request=JSON.parse(raw);requests.push(request);
      queueMicrotask(()=>MarkdownStudioUwp.receive({id:request.id,ok:exportOk,payload:exportResult,error:'Write failed'}));}}`);
  for (const [result, message] of [[{complete:true}, 'Support report saved'], [{canceled:true}, 'Support report canceled'], [{complete:false}, 'Support report could not be saved completely']]) {
    await evaluate(`exportResult=${JSON.stringify(result)};aboutSupportBtn.click()`);
    assert.equal(await evaluate('aboutStatus.textContent'), message);
  }
  const report = JSON.parse(await evaluate('requests.find(r=>r.action==="saveExport").payload.text'));
  assert.ok(!('document' in report || 'currentFile' in report || 'recentDocuments' in report));
  await evaluate('exportOk=false;aboutSupportBtn.click()');
  assert.equal(await evaluate('aboutStatus.textContent'), 'Support report could not be saved: Write failed');
  await evaluate('exportOk=true;aboutLicensesBtn.click();licenseSource.click()');
  assert.equal(await evaluate('requests.find(r=>r.action==="openExternalLink").payload.uri'), JSON.parse(read('vendor/highlight/manifest.json')).url);
  await key('Escape',27);
  await evaluate('delete window.MarkdownStudioNativeHost');
  await key('Escape', 27);
  assert.deepEqual(await evaluate('[markdownInput.selectionStart,markdownInput.selectionEnd,markdownInput.selectionDirection]'), sourceSelection);

  await evaluate(`settingsUiLang.value='zh-CN';settingsUiLang.dispatchEvent(new Event('change'));settingsThemeDark.click()`);
  await command('about');
  assert.equal(await evaluate('aboutChannel.textContent'), '预览版');
  assert.equal(await evaluate('aboutLicensesBtn.textContent'), '开源许可证');
  assert.equal(await evaluate('document.querySelector(".about-engine p").textContent'), product.name + ' 使用的 Markdown 编辑引擎。');
  await send('Emulation.setDeviceMetricsOverride', { width: 400, height: 650, deviceScaleFactor: 1, mobile: false });
  await fits('.about-panel');
  await screenshot('about-chinese-narrow');
  await evaluate('aboutDiagnosticsBtn.click()');
  await send('Emulation.setDeviceMetricsOverride', { width: 800, height: 640, deviceScaleFactor: 1, mobile: false });
  await fits('.about-panel');
  await screenshot('about-chinese-small');
  await evaluate('aboutLicensesBtn.click()');
  assert.equal(await evaluate('licensesTitle.textContent'), '开源许可证');
  for (const [width,height] of [[800,640],[400,600]]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await fits('.licenses-panel');
    assert.ok(await evaluate('licenseText.clientHeight >= 100'), 'License body has room to read');
    await sleep(100);
    assert.equal(await evaluate('licenseText.scrollTop'), 0, 'Freshly selected license starts at its first line');
    await screenshot('licenses-chinese-' + width);
  }
  await key('Escape',27); await key('Escape',27);
  await command('licenses');
  assert.equal(await evaluate('licensesModal.classList.contains("hidden")'), false, 'Help command opens licenses directly');
  await key('Escape',27);

  // File-origin startup and offline use need no XHR/fetch for license text.
  await send('Page.navigate', { url: pathToFileURL(path.join(root,'index.html')).href });
  await send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {});
  for (let i=0;i<100 && !await evaluate('location.protocol==="file:" && !!window.__MarkdownStudioTest');i++) await sleep(50);
  await send('Network.enable');
  await send('Network.setBlockedURLs', { urls:['http://*','https://*'] });
  await command('licenses');
  assert.equal(await evaluate('licenseText.textContent'), read('vendor/highlight/LICENSE'));
  await key('Escape',27);
  await evaluate('window.ZenMDNotices=undefined');
  await command('licenses');
  assert.match(await evaluate('licenseOverview.textContent'), /unavailable/);
  await key('Escape',27);
  assert.deepEqual(logs.filter(log=>log.type==='exception'||log.level==='error'), []);
  console.log('PASS About and licenses: configured identity, copy fallback, export results, exact license text, nested focus, bilingual dark/small layouts and offline file-origin use');
  console.log('Evidence ' + evidence);
});
