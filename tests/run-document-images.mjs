import assert from 'node:assert/strict';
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
      if (/^saveMarkdown/.test(request.action)) return;
      if (request.action === 'storeDocumentImage' && window.deferImageStore) return;
      let payload = {ready:true};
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
      if (request.action === 'storeDocumentImage') payload = needFolderAccess ? {needsFolderAccess:true} : {complete:true,source:'Docs.assets/paste.png'};
      if (/^save(?:Backup|Html|Export)$/.test(request.action)) payload = {complete:true};
      queueMicrotask(() => MarkdownStudioUwp.receive({id:request.id,ok:true,payload}));
    }};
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
  assert.ok(!logs.some(log => log.type === 'exception' || log.type === 'console' && log.level === 'error'), JSON.stringify(logs));
  console.log('PASS document images: first save with relative links, managed insertion, authorization/fallback, source-preserving hydration, recovery bytes, portable Save As/HTML/backup, unavailable assets, concurrent edits');
});
