import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { withBrowser, sleep } from './lib/browser-session.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const evidence = fs.mkdtempSync(path.join(os.tmpdir(), 'zenmd-ui-layout-'));
// Browser plugin not available. Reuse the project's Chromium/CDP runner.
await withBrowser(root, async ({ send, evaluate, logs, baseUrl }) => {
  await send('Page.navigate', { url: baseUrl + '/index.html?ui-layout=' + Date.now() });
  for (let i = 0; i < 100 && !await evaluate('!!window.__MarkdownStudioTest'); i++) await sleep(50);
  assert.match(await evaluate('document.title'), /ZenMD UWP/);
  async function key(key, code, modifiers = 0) {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key, windowsVirtualKeyCode: code, modifiers });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key, windowsVirtualKeyCode: code, modifiers });
  }
  async function viewport(width, height) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await sleep(200); // The host resize handler settles after 120 ms.
  }
  async function screenshot(name) {
    const result = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(evidence, name + '.png'), Buffer.from(result.data, 'base64'));
  }
  async function fits(selector) {
    const rect = await evaluate(`(() => {const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
      return {left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:innerWidth,height:innerHeight};})()`);
    assert.ok(rect.left >= -1 && rect.top >= -1 && rect.right <= rect.width + 1 && rect.bottom <= rect.height + 1, selector + ' within window ' + JSON.stringify(rect));
  }
  for (const [width, height] of [[1280,800],[800,640],[640,480],[400,600]]) {
    await viewport(width,height);
    await fits('.menubar'); await fits('.statusbar'); await fits('#docTitle'); await fits('.menubar-actions');
    await fits('#saveState'); await fits('.statusbar .mode-switch');
    assert.equal(await evaluate(`(() => {
      const title=docTitle.getBoundingClientRect();
      return Array.from(document.querySelectorAll('#menuBar .menu-btn')).every(button=>{
        const r=button.getBoundingClientRect();return r.right<=title.left || r.left>=title.right || r.bottom<=title.top || r.top>=title.bottom;
      });
    })()`),true,'Title does not overlap menus');
    await screenshot('editor-'+width);
    for (const menu of ['file','help']) {
      await evaluate(`document.querySelector('#menuBar [data-menu="${menu}"] .menu-btn').focus()`);
      await key('ArrowDown',40); await key('End',35); await sleep(80);
      const selector = '#menuBar [data-menu="'+menu+'"] .menu-panel';
      await fits(selector);
      assert.equal(await evaluate(`(() => {const p=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(),r=document.activeElement.getBoundingClientRect();
        return r.top>=p.top && r.bottom<=p.bottom;})()`),true,'Last menu command stays reachable');
      if(menu==='file' && width===640) await screenshot('file-menu-scrolled');
      await key('Escape',27);
    }
    await key('k',75,2);
    for (let i=0;i<22;i++) await key('ArrowDown',40);
    await fits('.command-panel');
    assert.equal(await evaluate(`(() => {const p=commandList.getBoundingClientRect(),active=commandList.querySelector('.active'),r=active.getBoundingClientRect();
      return r.top>=p.top && r.bottom<=p.bottom+1 && commandSearch.getAttribute('aria-activedescendant')===active.id;})()`),true,'Command selection follows keyboard scrolling');
    await evaluate(`commandSearch.value='missing-command-zzzz';commandSearch.dispatchEvent(new Event('input'))`);
    await key('ArrowDown',40);
    assert.equal(await evaluate('commandEmpty.classList.contains("hidden")'),false);
    assert.equal(await evaluate('commandSearch.hasAttribute("aria-activedescendant")'),false);
    await evaluate(`commandSearch.value='About';commandSearch.dispatchEvent(new Event('input'))`);
    assert.equal(await evaluate('commandList.querySelector(".active").getAttribute("data-id")'),'about','Search resets empty-result navigation');
    await key('Enter',13);
    assert.equal(await evaluate('document.activeElement.id'),'aboutCloseBtn');
    await key('Escape',27);

    await key(',',188,2);
    for (const page of ['file','editor','images','markdown','export','appearance','general']) {
      await evaluate(`document.querySelector('.prefs-nav-item[data-prefs="${page}"]').click()`);
      const clipped = await evaluate(`Array.from(document.querySelectorAll('.prefs-page:not(.hidden) select,.prefs-page:not(.hidden) input,.prefs-page:not(.hidden) button')).filter(e=>{
        if(!e.getClientRects().length)return false;const r=e.getBoundingClientRect(),p=document.querySelector('.prefs-content').getBoundingClientRect();return r.left<p.left-1||r.right>p.right+1;
      }).map(e=>e.id||e.textContent)`);
      assert.deepEqual(clipped,[],'Preference controls fit '+page+' at '+width);
    }
    await evaluate(`document.querySelector('.prefs-nav-item[data-prefs="markdown"]').click()`);
    if(width===400 || width===1280) await screenshot('settings-'+width);
    await key('Escape',27);
    if(width===400) {
      await evaluate('ribbonFilesBtn.click()');
      assert.equal(await evaluate('getComputedStyle(document.querySelector(".left-panel")).display'),'flex','Outline opens in a narrow window');
      await fits('.left-panel'); await screenshot('outline-narrow');
      await evaluate('ribbonFilesBtn.click()');
    }
  }
  await evaluate(`settingsUiLang.value='zh-CN';settingsUiLang.dispatchEvent(new Event('change'));settingsThemeDark.click()`);
  await viewport(800,640);
  await key('k',75,2); await screenshot('palette-chinese-dark');
  await evaluate(`commandSearch.value='zzzz';commandSearch.dispatchEvent(new Event('input'))`);
  assert.equal(await evaluate('commandEmpty.textContent'),'没有匹配的命令');
  await evaluate('commandCloseBtn.click()');
  assert.equal(await evaluate('commandPalette.classList.contains("hidden")'),true);
  for(const mode of ['source','read','write']) {
    await evaluate(`document.querySelector('.statusbar [data-mode="${mode}"]').click()`);
    assert.equal(await evaluate('document.querySelector(".statusbar [aria-pressed=true]").getAttribute("data-mode")'),mode);
  }
  await viewport(400,600);
  await key(',',188,2); await screenshot('settings-chinese-dark'); await key('Escape',27);
  await viewport(1000,700);
  for (const zoom of [75,125,150,200]) {
    await evaluate(`settingsZoom.value='${zoom}';settingsZoom.dispatchEvent(new Event('change'))`);
    await fits('.app-shell'); await fits('.statusbar'); await fits('.menubar-actions');
    await fits('#saveState');
    assert.ok(await evaluate('saveState.clientWidth > 40'),'Zoom preserves room for save feedback');
    await evaluate(`document.querySelector('#menuBar [data-menu="file"] .menu-btn').click()`);
    await fits('#menuBar [data-menu="file"] .menu-panel'); await key('Escape',27);
    await key('k',75,2); await fits('.command-panel');
    for (let i=0;i<22;i++) await key('ArrowDown',40);
    assert.equal(await evaluate(`(() => {const p=commandList.getBoundingClientRect(),r=commandList.querySelector('.active').getBoundingClientRect();
      return r.top>=p.top-1 && r.bottom<=p.bottom+1;})()`),true,'Zoomed command selection remains visible');
    if (zoom===150) await screenshot('palette-150-percent');
    await key('Escape',27);
    await key(',',188,2); await fits('.prefs-panel'); await key('Escape',27);
    await key('k',75,2);
    await evaluate(`document.querySelector('#commandList [data-id="about"]').click()`);
    await fits('.about-panel');
    await evaluate('aboutLicensesBtn.click()'); await fits('.licenses-panel');
    await key('Escape',27); await key('Escape',27);
  }
  await evaluate(`settingsZoom.value='100';settingsZoom.dispatchEvent(new Event('change'))`);
  await viewport(400, 600);
  const longValue = 'UnbrokenTableValue'.repeat(12);
  const markdown = '# Preview layout\n\n| Name | Value |\n| --- | --- |\n| ID | ' + longValue + '\n\n```text\n' + longValue + '\n```';
  const rendered = await evaluate(`(() => {
    const source = document.getElementById('markdownInput');
    source.value = ${JSON.stringify(markdown)};
    source.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('.statusbar [data-mode="read"]').click();
    const preview = document.getElementById('preview');
    const cell = preview.querySelector('tbody td:last-child');
    const code = preview.querySelector('pre');
    const label = document.createRange();
    label.selectNodeContents(preview.querySelector('thead th'));
    return { cellText: cell.textContent, tableFits: preview.scrollWidth <= preview.clientWidth + 1,
      labelFits: label.getClientRects().length === 1, codeScrolls: code.scrollWidth > code.clientWidth };
  })()`);
  assert.deepEqual(rendered, { cellText: longValue, tableFits: true, labelFits: true, codeScrolls: true });
  await screenshot('markdown-narrow');
  assert.deepEqual(logs.filter(log=>log.type==='exception'||log.level==='error'),[]);
  console.log('PASS responsive shell, reachable menus, palette keyboard/empty results, all preference pages, narrow outline, bilingual dark UI and narrow Markdown layout');
  console.log('Evidence '+evidence);
});
