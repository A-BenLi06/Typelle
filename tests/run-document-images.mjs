import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { withBrowser, sleep } from './lib/browser-session.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=';

await withBrowser(root, async ({ send, evaluate, logs, baseUrl }) => {
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.hostCalls = []; window.imageBytes = ${JSON.stringify(png)};
    window.hostResources = {'token-A':{'photo.png':imageBytes, 'Docs.assets/paste.png':imageBytes}};
    window.needFolderAccess = false; window.authorizeCanceled = false;
    window.MarkdownStudioNativeHost = { notify(raw) {
      const request = JSON.parse(raw); hostCalls.push(request);
      if (/^saveMarkdown/.test(request.action) || request.action === 'pickDocumentImage') return;
      if (request.action === 'storeDocumentImage' && window.deferImageStore) return;
      let payload = {ready:true};
      if (request.action === 'showNativeDialog') payload = {buttonIndex:0};
      if (request.action === 'resolveDocumentImages') {
        payload = {resources:{},errors:{},needsFolderAccess:needFolderAccess};
        for (const src of request.payload.sources) {
          if (!needFolderAccess && hostResources[request.payload.token]?.[src]) payload.resources[src] = hostResources[request.payload.token][src];
          else payload.errors[src] = 'Image unavailable';
        }
      }
      if (request.action === 'authorizeDocumentImages') {
        payload = authorizeCanceled ? {canceled:true} : {authorized:true};
        if (!authorizeCanceled) needFolderAccess = false;
      }
      if (request.action === 'storeDocumentImage') payload = needFolderAccess ? {needsFolderAccess:true} : {complete:true,source:'Docs.assets/'+request.payload.fileName};
      if (/^save(?:Backup|Html|Export)$/.test(request.action)) payload = {complete:true};
      queueMicrotask(() => MarkdownStudioUwp.receive({id:request.id,ok:true,payload}));
    }};
    window.replyImagePick = payload => {
      const request = hostCalls.findLast(r => r.action === 'pickDocumentImage');
      MarkdownStudioUwp.receive({id:request.id,ok:true,payload});
    };
    window.replySave = (payload, ok = true) => {
      const request = hostCalls.filter(r => /^saveMarkdown/.test(r.action)).pop();
      MarkdownStudioUwp.receive({id:request.id,ok,payload,error:'Write failed'});
    };
  ` });
  await send('Page.navigate', { url: baseUrl + '/index.html?document-images=' + Date.now() });
  async function waitFor(expression, label = expression) {
    for (let n = 0; n < 150; n++) { if (await evaluate(expression)) return; await sleep(20); }
    assert.fail('Timed out: ' + label);
  }
  await waitFor('!!window.__MarkdownStudioTest');
  const content = () => evaluate(`document.getElementById('markdownInput').value`);
  async function type(text) {
    await evaluate(`(() => { const input = document.getElementById('markdownInput'); input.value = ${JSON.stringify(text)}; input.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  }
  async function open(markdown, token = 'token-A') {
    await evaluate(`void (window.opening = MarkdownStudioUwp.openFromNative('Docs.md', ${JSON.stringify(markdown)}, ${JSON.stringify(token)}))`);
    if (await evaluate(`!document.getElementById('dialogModal').classList.contains('hidden')`)) await evaluate(`document.querySelectorAll('#dialogActions button')[1].click()`);
    await evaluate('opening');
  }
  async function insertImage() {
    await evaluate(`__MarkdownStudioTest.insertImageFile(new File([Uint8Array.from(atob(imageBytes.split(',')[1]),c=>c.charCodeAt(0))], 'paste.png', {type:'image/png'}))`);
  }

  const firstDraft = '# First save\n\n![A picture](./photo.png "caption")\n\n![Another][local]\n\n[local]: assets/other.png\n';
  await type(firstDraft);
  await evaluate(`hostCalls=[]; document.getElementById('saveBtn').click()`);
  await waitFor(`hostCalls.some(r=>r.action==='saveMarkdownAs')`, 'First Save reaches the native picker with relative images');
  assert.equal(await evaluate(`hostCalls.find(r=>r.action==='saveMarkdownAs').payload.markdown`), firstDraft);
  await evaluate(`replySave({canceled:true})`);
  assert.equal(await content(), firstDraft, 'Cancel keeps the draft intact');
  assert.equal(await evaluate('__MarkdownStudioTest.isDirty()'), true, 'Cancel leaves the first save pending');

  await evaluate(`hostCalls=[]; document.getElementById('saveBtn').click()`);
  await waitFor(`hostCalls.some(r=>r.action==='saveMarkdownAs')`);
  await evaluate(`hostResources['first-draft']={'./photo.png':imageBytes,'assets/other.png':imageBytes};
    replySave({complete:true,fileName:'First draft.md',token:'first-draft'})`);
  await waitFor(`Array.from(document.querySelectorAll('#preview img')).filter(img=>img.getAttribute('src').startsWith('data:image/')).length===2`);
  const firstSaveActions = await evaluate(`hostCalls.filter(r=>r.payload.token==='first-draft').map(r=>r.action)`);
  assert.deepEqual(firstSaveActions, ['bindMarkdownFile', 'resolveDocumentImages'], 'The destination is bound before image resolution');
  assert.equal(await content(), firstDraft, 'Resolving images in the selected folder preserves relative Markdown');
  assert.equal(await evaluate('__MarkdownStudioTest.isDirty()'), false);

  // Open hydrates only presentation URLs; an unchanged source retains its spelling.
  const source = '# Existing image\n\n![A picture](photo.png "caption")\n';
  await open(source);
  await waitFor(`document.querySelector('#preview img')?.getAttribute('src').startsWith('data:image/')`);
  await evaluate('__MarkdownStudioTest.syncPreview()');
  assert.equal(await content(), source, 'Hydration preserves exact Markdown source');
  const html = await evaluate('__MarkdownStudioTest.preparePortableHtmlExport()');
  assert.ok(html.includes(png), 'HTML contains local image bytes');
  assert.ok(!html.includes('data-md-image-source'), 'HTML has no editor-only image source metadata');
  assert.equal(await evaluate(`JSON.parse(localStorage.getItem('typora-markdown-studio:v1')).imageResources['photo.png']`), png, 'Recovery autosave includes local image bytes');

  const rich = '# Portable\n\n![inline](photo.png "caption")\n\n![reference][pic]\n\n[pic]: photo.png "title"\n\n![[photo.png|wiki]]\n\n`![sample](photo.png)`\n\n```md\n![example](photo.png)\n```\n';
  const portable = await evaluate(`__MarkdownStudioTest.preparePortableMarkdown(${JSON.stringify(rich)})`);
  assert.equal((portable.match(/data:image\/png;base64,/g) || []).length, 3, 'Inline, reference and wiki image destinations embed');
  assert.ok(portable.includes('`![sample](photo.png)`'), 'Inline code remains literal');
  assert.ok(portable.includes('```md\n![example](photo.png)\n```'), 'Fenced code remains literal');
  assert.ok(portable.includes('![reference][pic]'), 'Reference image label remains a reference');

  await evaluate('__MarkdownStudioTest.exportWorkspaceBackup()');
  const backup = await evaluate(`JSON.parse(hostCalls.findLast(r=>r.action==='saveBackup').payload.backup)`);
  assert.ok(backup.document.markdown.includes(png), 'Document backup embeds image bytes independently of folder');
  await evaluate(`hostCalls=[]; document.getElementById('exportMdBtn').click()`);
  await waitFor(`hostCalls.some(r=>r.action==='saveMarkdownAs')`);
  assert.ok(await evaluate(`hostCalls.find(r=>r.action==='saveMarkdownAs').payload.markdown.includes(imageBytes)`), 'Save As writes a portable document');
  await evaluate(`replySave({complete:true,fileName:'Portable.md',token:'portable-token'})`);
  await waitFor(`document.getElementById('markdownInput').value.includes('data:image/')`);
  assert.equal(await evaluate('__MarkdownStudioTest.isDirty()'), false, 'Successful portable Save As adopts the acknowledged bytes');
  assert.equal(await evaluate(`document.getElementById('undoBtn').disabled`), true, 'Portable Save As starts history at the new resource base');
  assert.ok(await evaluate(`document.getElementById('saveState').textContent.includes('undo history starts in this copy')`), 'Portable copy states its history boundary explicitly');

  // Relative insertion writes the image first, and asks for exact folder access.
  await open('Document with images');
  await evaluate(`document.getElementById('settingsImageRefs').checked=true; document.getElementById('settingsImageRefs').dispatchEvent(new Event('change')); hostCalls=[]; needFolderAccess=true`);
  await insertImage();
  await waitFor(`hostCalls.filter(r=>r.action==='storeDocumentImage').length===2`);
  await waitFor(`document.getElementById('markdownInput').value.includes('Docs.assets/paste.png')`);
  const actions = await evaluate(`hostCalls.filter(r=>['storeDocumentImage','authorizeDocumentImages'].includes(r.action)).map(r=>r.action)`);
  assert.deepEqual(actions, ['storeDocumentImage', 'authorizeDocumentImages', 'storeDocumentImage']);
  assert.ok(!await evaluate(`document.getElementById('markdownInput').value.includes('](paste.png)')`), 'Insertion never creates an unbacked basename reference');

  // Canceled authorization falls back to embedded bytes, so the inserted image travels.
  await open('Cancel folder authorization');
  await evaluate('needFolderAccess=true; authorizeCanceled=true; hostCalls=[]');
  await insertImage();
  await waitFor(`document.getElementById('markdownInput').value.includes('data:image/')`);
  assert.ok((await content()).includes(png));

  // A file binding changed by Save As cannot discard or retarget a pending image.
  await open('Image read during Save As');
  await evaluate('needFolderAccess=false; authorizeCanceled=false; deferImageStore=true; hostCalls=[]');
  await insertImage();
  await waitFor(`hostCalls.some(r=>r.action==='storeDocumentImage')`);
  await evaluate(`document.getElementById('exportMdBtn').click()`);
  await waitFor(`hostCalls.some(r=>r.action==='saveMarkdownAs')`);
  await evaluate(`replySave({complete:true,fileName:'New base.md',token:'new-image-base'});`);
  await waitFor(`hostCalls.some(r=>r.action==='bindMarkdownFile' && r.payload.token==='new-image-base')`);
  await evaluate(`const imageRequest=hostCalls.find(r=>r.action==='storeDocumentImage'); MarkdownStudioUwp.receive({id:imageRequest.id,ok:true,payload:{complete:true,source:'Old.assets/paste.png'}}); deferImageStore=false`);
  await waitFor(`document.getElementById('markdownInput').value.includes('data:image/')`);
  assert.ok(!(await content()).includes('Old.assets/'), 'Pending image embeds when Save As changes its base folder');

  // Missing images block portable export and backup rather than silently losing assets.
  await open('![missing](missing.png)');
  assert.equal(await evaluate(`__MarkdownStudioTest.preparePortableHtmlExport().then(()=>false, e=>e.message.includes('unavailable local image'))`), true);
  assert.equal(await evaluate(`__MarkdownStudioTest.preparePortableMarkdown(document.getElementById('markdownInput').value).then(()=>false,e=>e.message.includes('unavailable'))`), true);
  await evaluate('hostCalls=[]');
  assert.equal(await evaluate('__MarkdownStudioTest.exportWorkspaceBackup()'), false);
  assert.equal(await evaluate(`hostCalls.some(r=>r.action==='saveBackup')`), false, 'No incomplete backup is offered');
  await evaluate(`document.getElementById('exportMdBtn').click()`);
  await waitFor(`document.getElementById('saveState').textContent.includes('Cannot create a portable copy')`);
  assert.equal(await evaluate(`hostCalls.some(r=>r.action==='saveMarkdownAs')`), false, 'Relocating a bound file still checks image portability');
  await evaluate(`needFolderAccess=false; hostResources['token-A']['missing.png']=imageBytes`);
  assert.ok((await evaluate(`__MarkdownStudioTest.preparePortableMarkdown(document.getElementById('markdownInput').value)`)).includes(png), 'Retry rereads an image that was unavailable earlier');

  // A changed source during portable Save As remains bound to its original file.
  await evaluate('needFolderAccess=false; authorizeCanceled=false');
  await open('![image](photo.png)');
  await waitFor(`document.querySelector('#preview img')?.getAttribute('src').startsWith('data:image/')`);
  await evaluate(`hostCalls=[]; document.getElementById('exportMdBtn').click()`);
  await waitFor(`hostCalls.some(r=>r.action==='saveMarkdownAs')`);
  await type('![image](photo.png)\n\nTyped while picker was open');
  await evaluate(`replySave({complete:true,fileName:'Copy.md',token:'copy-token'})`);
  await waitFor(`document.getElementById('saveState').textContent.includes('newer edits remain')`);
  assert.ok((await content()).includes('Typed while picker was open'));
  assert.equal(await evaluate(`hostCalls.some(r=>r.action==='bindMarkdownFile' && r.payload.token==='copy-token')`), false);
  assert.equal(await evaluate('__MarkdownStudioTest.isDirty()'), true);

  // The native completion can arrive inside the visual serialization delay.
  await open('![image](photo.png)\n\nOriginal');
  await waitFor(`document.querySelector('#preview img')?.getAttribute('src').startsWith('data:image/')`);
  await evaluate(`hostCalls=[]; document.getElementById('exportMdBtn').click()`);
  await waitFor(`hostCalls.some(r=>r.action==='saveMarkdownAs')`);
  await evaluate(`(() => {
    const preview = document.getElementById('preview');
    const paragraph = preview.querySelectorAll('p')[1];
    paragraph.textContent = 'Edit just before native completion';
    preview.dispatchEvent(new Event('input',{bubbles:true}));
    replySave({complete:true,fileName:'Fast copy.md',token:'fast-copy-token'});
  })()`);
  await waitFor(`document.getElementById('saveState').textContent.includes('newer edits remain')`);
  assert.equal(await content(), '![image](photo.png)\n\nEdit just before native completion', 'Portable save cannot replace pending visual edits');
  assert.equal(await evaluate(`hostCalls.some(r=>r.action==='bindMarkdownFile' && r.payload.token==='fast-copy-token')`), false);
  assert.equal(await evaluate('__MarkdownStudioTest.isDirty()'), true);
  async function toolbarImageChoice(index) {
    await evaluate('hostCalls.length = 0; document.querySelector("#editorToolbar [data-cmd=image]").click()');
    await waitFor('!dialogModal.classList.contains("hidden")');
    assert.equal(await evaluate('dialogActions.querySelectorAll("button").length'), 3, 'The toolbar offers local file, image address, and Cancel');
    assert.equal(await evaluate('dialogInputWrap.classList.contains("hidden")'), true);
    await evaluate(`dialogActions.querySelectorAll('button')[${index}].click()`);
  }
  async function waitForImagePick() {
    await waitFor(`hostCalls.some(r=>r.action==='pickDocumentImage')`, 'Image file picker was requested');
  }
  async function finishImagePick(result) {
    await evaluate(`new Promise(resolve => {
      replyImagePick(${JSON.stringify(result)});
      setTimeout(resolve, 0);
    })`);
  }

  // The normal toolbar inserts a file in the original Source selection.
  const picked = { fileName: 'picked.png', dataUrl: png };
  await open('Before\nReplace me\nAfter');
  await evaluate(`document.querySelector('.statusbar [data-mode=source]').click();
    settingsShowToolbar.checked = true; settingsShowToolbar.dispatchEvent(new Event('change'));
    settingsImageRefs.checked = true; settingsImageRefs.dispatchEvent(new Event('change'));
    markdownInput.focus(); markdownInput.setSelectionRange(7, 17, 'backward')`);
  assert.equal(await evaluate('getComputedStyle(editorToolbar).display === "none"'), false);
  await toolbarImageChoice(0);
  await waitForImagePick();
  await evaluate('markdownInput.blur(); markdownInput.setSelectionRange(0,0)');
  await finishImagePick(picked);
  await waitFor(`markdownInput.value.includes('Docs.assets/picked.png')`);
  assert.match(await content(), /^Before\n!\[[^\]]+\]\(Docs\.assets\/picked\.png\)\nAfter$/);
  assert.deepEqual(await evaluate(`hostCalls.find(r=>r.action==='storeDocumentImage').payload`),
    { token: 'token-A', ...picked }, 'The selected file uses the existing relative asset path');

  // The native menu command inserts after the selected Write block.
  await open('Before\n\nAnchor text\n\nAfter');
  await evaluate(`document.querySelector('.statusbar [data-mode=write]').click();
    settingsImageRefs.checked = false; settingsImageRefs.dispatchEvent(new Event('change'));
    preview.focus(); const selected = preview.querySelectorAll('p')[1].firstChild;
    getSelection().setBaseAndExtent(selected, 10, selected, 0);
    hostCalls.length = 0; MarkdownStudioUwp.setShellEnabled('true')`);
  assert.equal(await evaluate(`MarkdownStudioUwp.executeMenuItem('command:image')`), 'true');
  await waitForImagePick();
  const nativeChoice = await evaluate(`hostCalls.find(r=>r.action==='showNativeDialog').payload`);
  assert.deepEqual(nativeChoice.buttons.map(button => button.index), [0, 1, 2]);
  await evaluate('preview.blur(); getSelection().removeAllRanges()');
  await finishImagePick(picked);
  await waitFor(`markdownInput.value.includes(imageBytes) && !!preview.querySelector('img')`);
  assert.match((await content()).replace(png, 'IMAGE_BYTES'), /^Before\s+Anchor text\s+!\[[^\]]+\]\(IMAGE_BYTES\)\s+After\s*$/);
  assert.equal(await evaluate('preview.querySelector("img").getAttribute("src")'), png);
  assert.equal(await evaluate(`hostCalls.some(r=>r.action==='storeDocumentImage')`), false, 'Embedded insertion does not write an asset');
  await evaluate(`MarkdownStudioUwp.setShellEnabled('false'); document.querySelector('.statusbar [data-mode=source]').click()`);

  await open('Keep this document');
  await evaluate("settingsImageRefs.checked = true; settingsImageRefs.dispatchEvent(new Event('change'))");
  await toolbarImageChoice(2);
  assert.equal(await content(), 'Keep this document');
  assert.equal(await evaluate(`hostCalls.some(r=>r.action==='pickDocumentImage')`), false, 'Cancel does not open the picker');
  await toolbarImageChoice(0);
  await waitForImagePick();
  await finishImagePick({ canceled: true });
  assert.equal(await content(), 'Keep this document');
  assert.equal(await evaluate('__MarkdownStudioTest.isDirty()'), false, 'Canceling the file picker preserves the clean document');

  await toolbarImageChoice(0);
  await waitForImagePick();
  await open('Replacement document', 'token-B');
  await finishImagePick(picked);
  assert.equal(await content(), 'Replacement document', 'A late picker result cannot edit another document');
  assert.equal(await evaluate("hostCalls.some(r => r.action === 'storeDocumentImage')"), false, 'A stale result cannot save an asset for another document');

  await toolbarImageChoice(0);
  await waitForImagePick();
  await type('Newer edit while choosing a file');
  await finishImagePick(picked);
  assert.equal(await content(), 'Newer edit while choosing a file', 'A late picker result preserves newer edits');
  assert.equal(await evaluate("hostCalls.some(r => r.action === 'storeDocumentImage')"), false, 'A stale result cannot save an asset after a newer edit');

  // Selecting address keeps the existing image text and address prompts.
  await open('URL image slot');
  await evaluate('markdownInput.focus(); markdownInput.select()');
  await toolbarImageChoice(1);
  await waitFor('!dialogInputWrap.classList.contains("hidden") && dialogInput.value === "image"');
  await evaluate('dialogInput.value = "Logo"; dialogActions.firstElementChild.click()');
  await waitFor('!dialogInputWrap.classList.contains("hidden") && dialogInput.value === "https://"');
  const imageAddress = baseUrl + '/uwp/MarkdownStudio.Uwp/Assets/Square44x44Logo.png';
  await evaluate(`dialogInput.value = ${JSON.stringify(imageAddress)}; dialogActions.firstElementChild.click()`);
  await waitFor('markdownInput.value.includes("![Logo](")');
  assert.equal(await content(), `![Logo](${imageAddress})`);
  assert.equal(await evaluate(`hostCalls.some(r=>r.action==='pickDocumentImage')`), false);

  // One encoded image fits Web Storage, but duplicating it as the saved baseline does not.
  const largeFileName = 'Large image.md';
  const draft = `JSON.parse(localStorage.getItem('typora-markdown-studio:v1'))`;
  const currentDigest = () => evaluate(`(async () => {
    const bytes = new TextEncoder().encode(markdownInput.value);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    return Array.from(digest).join(',');
  })()`);
  await open('Before image\n\nSaved ending', '');
  const largePngBytes = await evaluate(`(() => {
    settingsImageRefs.checked = false;
    settingsImageRefs.dispatchEvent(new Event('change'));
    markdownInput.focus();
    markdownInput.setSelectionRange(14, 14);
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 896;
    const context = canvas.getContext('2d', { alpha: false });
    const image = context.createImageData(canvas.width, canvas.height);
    let random = 1;
    for (let i = 0; i < image.data.length; i += 4) {
      random ^= random << 13;
      random ^= random >>> 17;
      random ^= random << 5;
      image.data[i] = random & 255;
      image.data[i + 1] = (random >>> 8) & 255;
      image.data[i + 2] = (random >>> 16) & 255;
      image.data[i + 3] = 255;
    }
    context.putImageData(image, 0, 0);
    window.largePng = canvas.toDataURL('image/png');
    return atob(largePng.split(',')[1]).length;
  })()`);
  assert.ok(largePngBytes > 2_500_000 && largePngBytes < 3_850_000, `Use a 3 MB valid PNG in the browser quota regression, got ${largePngBytes} bytes`);
  await toolbarImageChoice(0);
  await waitForImagePick();
  await evaluate('replyImagePick({ fileName: "large.png", dataUrl: largePng })');
  await waitFor(`markdownInput.value.includes(largePng) && ${draft}?.markdown === markdownInput.value`,
    'A single large PNG is saved to local draft storage');
  const savedDigest = await currentDigest();
  await evaluate('hostCalls.length = 0; saveBtn.click()');
  await waitFor("hostCalls.some(r => r.action === 'saveMarkdownAs')");
  assert.equal(await evaluate("hostCalls.find(r => r.action === 'saveMarkdownAs').payload.markdown === markdownInput.value"), true);
  await evaluate(`replySave({complete:true,fileName:${JSON.stringify(largeFileName)},token:'large-image-file'})`);
  await waitFor('!__MarkdownStudioTest.isDirty() && saveState.textContent === "Saved to file"');
  assert.equal(await evaluate(`${draft}.fileName`), largeFileName, 'A successful disk save persists the large draft and file binding within quota');
  assert.equal(await evaluate('docTitle.value'), 'Large image');
  assert.equal(await evaluate(`${draft}.markdown === markdownInput.value`), true);

  // Edits on both sides of the image must share its unchanged bytes with the disk baseline.
  await evaluate(`markdownInput.value = markdownInput.value
      .replace('Before image', 'Edited opening').replace('Saved ending', 'Edited ending');
    markdownInput.dispatchEvent(new Event('input', { bubbles: true }));
    docTitle.value = 'Retitled draft'; docTitle.dispatchEvent(new Event('input', { bubbles: true }))`);
  await waitFor(`__MarkdownStudioTest.isDirty() && ${draft}.markdown === markdownInput.value && ${draft}.title === docTitle.value`,
    'Edits before and after the image plus a title change still fit the local draft');
  const dirtyDigest = await currentDigest();
  assert.notEqual(dirtyDigest, savedDigest);
  await evaluate('window.beforeLargeImageReload = true');
  await send('Page.reload');
  await waitFor('!window.beforeLargeImageReload && !!window.__MarkdownStudioTest');
  assert.equal(await currentDigest(), dirtyDigest, 'Reload preserves the exact edited Markdown and image bytes');
  assert.equal(await evaluate('__MarkdownStudioTest.isDirty()'), true, 'Reload retains the true dirty state against the saved file');
  assert.equal(await evaluate('docTitle.value'), 'Retitled draft');
  assert.equal(await evaluate(`${draft}.fileName`), largeFileName);
  assert.equal(await evaluate(`${draft}.reloadFileToken`), 'large-image-file');
  await evaluate(`markdownInput.value = markdownInput.value
      .replace('Edited opening', 'Before image').replace('Edited ending', 'Saved ending');
    markdownInput.dispatchEvent(new Event('input', { bubbles: true }))`);
  assert.equal(await currentDigest(), savedDigest);
  assert.equal(await evaluate('__MarkdownStudioTest.isDirty()'), true, 'Restoring only the disk body leaves the changed title dirty');
  await evaluate("docTitle.value = 'Large image'; docTitle.dispatchEvent(new Event('input', { bubbles: true }))");
  await waitFor('!__MarkdownStudioTest.isDirty()', 'Returning to the exact disk baseline marks the reopened draft clean');
  assert.equal(await currentDigest(), savedDigest, 'The earlier file baseline still matches exact disk bytes');

  // Exercise the actual browser input and FileReader without a native bridge.
  await open('Browser image slot', '');
  await evaluate(`delete window.MarkdownStudioNativeHost;
    markdownInput.focus(); markdownInput.select();
    const clickImageInput = imageInput.click.bind(imageInput);
    imageInput.click = function() {
      window.browserImageChooserRequested = true;
      clickImageInput();
    }`);
  await send('Page.setInterceptFileChooserDialog', { enabled: true });
  const fixtureDir = await fs.mkdtemp(path.join(os.tmpdir(), 'zenmd-image-picker-'));
  const fixturePath = path.join(fixtureDir, 'browser.png');
  try {
    await fs.writeFile(fixturePath, Buffer.from(png.split(',')[1], 'base64'));
    await toolbarImageChoice(0);
    await waitFor('window.browserImageChooserRequested', 'The toolbar opens its browser image input');
    const { result: { objectId } } = await send('Runtime.evaluate', { expression: 'document.getElementById("imageInput")' });
    await send('DOM.setFileInputFiles', { objectId, files: [fixturePath] });
    await waitFor('markdownInput.value.includes(imageBytes)');
    assert.match((await content()).replace(png, 'IMAGE_BYTES'), /^!\[[^\]]+\]\(IMAGE_BYTES\)$/);
  } finally {
    await fs.rm(fixturePath, { force: true });
    await fs.rmdir(fixtureDir);
  }

  assert.ok(!logs.some(log => log.type === 'exception' || log.type === 'console' && log.level === 'error'), JSON.stringify(logs));
  console.log('PASS document images: toolbar picker, address, cancellation, stale callbacks, native and browser insertion, relative links, managed assets, large draft recovery, portable exports and concurrent edits');
});
